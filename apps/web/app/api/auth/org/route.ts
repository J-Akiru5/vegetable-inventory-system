import { getSessionContext, listUserMemberships, writeAudit } from "@vis/db";
import { NextResponse } from "next/server";
import { createSessionToken, SESSION_COOKIE, SESSION_MAX_AGE_SECONDS } from "../../../../lib/auth";
import {
  errorResponse,
  jsonError,
  orgSwitchSchema,
  readJson,
  requireAuth,
  sessionSummary,
  validationError,
} from "../../../../lib/http";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const auth = await requireAuth(request);
  if (!auth.ok) return auth.response;

  const parsed = orgSwitchSchema.safeParse(await readJson(request));
  if (!parsed.success) return validationError(parsed.error);

  try {
    const membership = listUserMemberships(auth.context.userId).find(
      (entry) => entry.orgId === parsed.data.orgId && entry.orgStatus === "active",
    );
    if (!membership) {
      return errorResponse("forbidden", "You are not a member of that organization", 403);
    }
    const context = getSessionContext(auth.context.userId, membership.orgId);
    if (!context?.org) {
      return errorResponse("forbidden", "That organization is not available", 403);
    }
    const token = await createSessionToken({
      userId: auth.context.userId,
      orgId: membership.orgId,
      sessionVersion: context.sessionVersion,
      platformAdmin: auth.context.platformAdmin,
    });
    writeAudit({
      orgId: membership.orgId,
      actorId: auth.context.userId,
      actor: auth.context.userName,
      action: "auth.switch_org",
      entity: "organization",
      entityId: membership.orgId,
    });
    const response = NextResponse.json({
      ok: true,
      session: sessionSummary({
        userId: context.user.id,
        userName: context.user.name,
        username: context.user.username,
        email: context.user.email,
        orgId: context.org.id,
        orgName: context.org.name,
        orgSlug: context.org.slug,
        org: context.org,
        role: context.membership?.role ?? membership.role,
        membershipId: context.membership?.id ?? membership.id,
        permissions: context.permissions,
        platformAdmin: context.platformAdmin,
      }),
    });
    response.cookies.set(SESSION_COOKIE, token, {
      httpOnly: true,
      sameSite: "lax",
      maxAge: SESSION_MAX_AGE_SECONDS,
      path: "/",
    });
    return response;
  } catch (error) {
    return jsonError(error);
  }
}
