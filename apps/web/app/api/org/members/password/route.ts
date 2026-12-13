import { getMember } from "@vis/db";
import {
  errorResponse,
  jsonError,
  memberPasswordResetSchema,
  readJson,
  requireAuth,
  validationError,
} from "../../../../../lib/http";
import { audit } from "../../../../../lib/supabase/audit";
import { updateAuthUser } from "../../../../../lib/supabase/auth-users";

export const dynamic = "force-dynamic";

/**
 * Owner/admin password reset through the server-only Supabase Admin API. The
 * target must be an active member of the caller's organization before the
 * service-role client is used.
 */
export async function POST(request: Request) {
  const auth = await requireAuth(request, "manage_members");
  if (!auth.ok) return auth.response;
  const orgId = auth.context.orgId;
  if (!orgId) return errorResponse("forbidden", "Choose an organization first", 403);

  const parsed = memberPasswordResetSchema.safeParse(await readJson(request));
  if (!parsed.success) return validationError(parsed.error);

  try {
    const member = await getMember(orgId, parsed.data.userId);
    if (!member) {
      return errorResponse("not_found", "Member not found", 404);
    }
    await updateAuthUser(parsed.data.userId, { password: parsed.data.password });
    await audit({
      orgId,
      actorId: auth.context.userId,
      actor: auth.context.userName,
      action: "member.password_reset",
      entity: "user",
      entityId: parsed.data.userId,
    });
    return Response.json({ ok: true });
  } catch (error) {
    return jsonError(error);
  }
}
