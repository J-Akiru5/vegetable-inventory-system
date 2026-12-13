import { getSessionContext, listUserMemberships } from "@vis/db";
import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { ACTIVE_ORG_COOKIE } from "../../../../lib/auth";
import {
  errorResponse,
  jsonError,
  orgSwitchSchema,
  readJson,
  requireAuth,
  sessionSummary,
  toAuthContext,
  validationError,
} from "../../../../lib/http";
import { audit } from "../../../../lib/supabase/audit";
import { activeOrgCookieOptions } from "../../../../lib/supabase/server";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const auth = await requireAuth(request);
  if (!auth.ok) return auth.response;

  const parsed = orgSwitchSchema.safeParse(await readJson(request));
  if (!parsed.success) return validationError(parsed.error);

  try {
    const membership = (await listUserMemberships(auth.context.userId)).find(
      (entry) => entry.orgId === parsed.data.orgId && entry.orgStatus === "active",
    );
    if (!membership) {
      return errorResponse("forbidden", "You are not a member of that organization", 403);
    }
    const context = await getSessionContext(auth.context.userId, membership.orgId);
    if (!context?.org) {
      return errorResponse("forbidden", "That organization is not available", 403);
    }

    const cookieStore = await cookies();
    cookieStore.set(ACTIVE_ORG_COOKIE, membership.orgId, activeOrgCookieOptions());

    await audit({
      orgId: membership.orgId,
      actorId: auth.context.userId,
      actor: auth.context.userName,
      action: "auth.switch_org",
      entity: "organization",
      entityId: membership.orgId,
    });

    return NextResponse.json({
      ok: true,
      session: await sessionSummary(toAuthContext(context, auth.context.authEmail)),
    });
  } catch (error) {
    return jsonError(error);
  }
}
