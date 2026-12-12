import { addMember, revokeMember } from "@vis/db";
import {
  errorResponse,
  jsonError,
  platformMembershipSchema,
  readJson,
  requirePlatformAdmin,
  validationError,
} from "../../../../lib/http";
import { audit } from "../../../../lib/supabase/audit";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const auth = await requirePlatformAdmin(request);
  if (!auth.ok) return auth.response;
  const parsed = platformMembershipSchema.safeParse(await readJson(request));
  if (!parsed.success) return validationError(parsed.error);
  try {
    const member = await addMember(parsed.data.orgId, parsed.data.userId, parsed.data.role);
    await audit({
      orgId: parsed.data.orgId,
      actorId: auth.context.userId,
      actor: auth.context.userName,
      action: "platform.membership.attach",
      entity: "membership",
      entityId: member.membershipId,
      detail: { userId: parsed.data.userId, role: parsed.data.role },
    });
    return Response.json({ member }, { status: 201 });
  } catch (error) {
    return jsonError(error);
  }
}

export async function DELETE(request: Request) {
  const auth = await requirePlatformAdmin(request);
  if (!auth.ok) return auth.response;
  const params = new URL(request.url).searchParams;
  const userId = params.get("userId")?.trim();
  const orgId = params.get("orgId")?.trim();
  if (!userId || !orgId)
    return errorResponse("invalid_input", "userId and orgId are required", 400);
  if (userId === auth.context.userId && orgId === auth.context.orgId) {
    return errorResponse("conflict", "You cannot remove your own active membership", 409);
  }
  try {
    await revokeMember(orgId, userId);
    await audit({
      orgId,
      actorId: auth.context.userId,
      actor: auth.context.userName,
      action: "platform.membership.detach",
      entity: "membership",
      detail: { userId },
    });
    return Response.json({ ok: true });
  } catch (error) {
    return jsonError(error);
  }
}
