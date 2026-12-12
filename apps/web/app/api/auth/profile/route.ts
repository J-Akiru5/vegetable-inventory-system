import { getSessionContext, updateUser, verifyUserPin, writeAudit } from "@vis/db";
import { NextResponse } from "next/server";
import { createSessionToken, SESSION_COOKIE, SESSION_MAX_AGE_SECONDS } from "../../../../lib/auth";
import {
  jsonError,
  profileSchema,
  readJson,
  requireAuth,
  sessionSummary,
  unauthorizedError,
  validationError,
} from "../../../../lib/http";

export const dynamic = "force-dynamic";

export async function PATCH(request: Request) {
  const auth = await requireAuth(request);
  if (!auth.ok) return auth.response;

  const parsed = profileSchema.safeParse(await readJson(request));
  if (!parsed.success) return validationError(parsed.error);
  if (parsed.data.currentPin === parsed.data.newPin) {
    return Response.json(
      { error: { code: "invalid_input", message: "Choose a PIN different from the current one" } },
      { status: 400 },
    );
  }

  try {
    if (!verifyUserPin(auth.context.userId, parsed.data.currentPin)) {
      writeAudit({
        orgId: auth.context.orgId,
        actorId: auth.context.userId,
        actor: auth.context.userName,
        action: "auth.pin_change_failed",
        entity: "user",
        entityId: auth.context.userId,
      });
      return unauthorizedError("Current PIN is incorrect");
    }
    updateUser(auth.context.userId, { pin: parsed.data.newPin });
    writeAudit({
      orgId: auth.context.orgId,
      actorId: auth.context.userId,
      actor: auth.context.userName,
      action: "auth.pin_change",
      entity: "user",
      entityId: auth.context.userId,
    });
    const context = getSessionContext(auth.context.userId, auth.context.orgId);
    if (!context) return unauthorizedError("The account could not be reloaded");
    const token = await createSessionToken({
      userId: context.user.id,
      orgId: context.org?.id ?? "",
      sessionVersion: context.sessionVersion,
      platformAdmin: context.platformAdmin,
    });
    const response = NextResponse.json({
      ok: true,
      session: sessionSummary({
        userId: context.user.id,
        userName: context.user.name,
        username: context.user.username,
        email: context.user.email,
        orgId: context.org?.id ?? null,
        orgName: context.org?.name ?? null,
        orgSlug: context.org?.slug ?? null,
        org: context.org,
        role: context.membership?.role ?? null,
        membershipId: context.membership?.id ?? null,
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
