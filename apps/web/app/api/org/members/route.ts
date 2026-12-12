import { createMember, listMembers, revokeMember, updateMemberRole, writeAudit } from "@vis/db";
import {
  errorResponse,
  jsonError,
  memberCreateSchema,
  memberRoleSchema,
  readJson,
  requireAuth,
  validationError,
} from "../../../../lib/http";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const auth = await requireAuth(request, "manage_members");
  if (!auth.ok) return auth.response;
  try {
    return Response.json({ members: listMembers(auth.context.orgId as string) });
  } catch (error) {
    return jsonError(error);
  }
}

export async function POST(request: Request) {
  const auth = await requireAuth(request, "manage_members");
  if (!auth.ok) return auth.response;
  const parsed = memberCreateSchema.safeParse(await readJson(request));
  if (!parsed.success) return validationError(parsed.error);
  try {
    const member = createMember(auth.context.orgId as string, parsed.data);
    writeAudit({
      orgId: auth.context.orgId,
      actorId: auth.context.userId,
      actor: auth.context.userName,
      action: "member.create",
      entity: "membership",
      entityId: member.membershipId,
      detail: { userId: member.userId, role: member.role },
    });
    return Response.json({ member }, { status: 201 });
  } catch (error) {
    return jsonError(error);
  }
}

export async function PATCH(request: Request) {
  const auth = await requireAuth(request, "manage_members");
  if (!auth.ok) return auth.response;
  const parsed = memberRoleSchema.safeParse(await readJson(request));
  if (!parsed.success) return validationError(parsed.error);
  if (parsed.data.userId === auth.context.userId) {
    return errorResponse("conflict", "You cannot change your own role", 409);
  }
  try {
    const member = updateMemberRole(
      auth.context.orgId as string,
      parsed.data.userId,
      parsed.data.role,
    );
    writeAudit({
      orgId: auth.context.orgId,
      actorId: auth.context.userId,
      actor: auth.context.userName,
      action: "member.role",
      entity: "membership",
      entityId: member.membershipId,
      detail: { userId: member.userId, role: member.role },
    });
    return Response.json({ member });
  } catch (error) {
    return jsonError(error);
  }
}

export async function DELETE(request: Request) {
  const auth = await requireAuth(request, "manage_members");
  if (!auth.ok) return auth.response;
  const userId = new URL(request.url).searchParams.get("userId");
  if (!userId) {
    return errorResponse("invalid_input", "userId is required", 400);
  }
  if (userId === auth.context.userId) {
    return errorResponse("conflict", "You cannot remove your own membership", 409);
  }
  try {
    revokeMember(auth.context.orgId as string, userId);
    writeAudit({
      orgId: auth.context.orgId,
      actorId: auth.context.userId,
      actor: auth.context.userName,
      action: "member.revoke",
      entity: "membership",
      entityId: userId,
    });
    return Response.json({ ok: true });
  } catch (error) {
    return jsonError(error);
  }
}
