import { addMember, listMembers, revokeMember, updateMemberRole } from "@vis/db";
import {
  errorResponse,
  jsonError,
  memberCreateSchema,
  memberRoleSchema,
  readJson,
  requireAuth,
  validationError,
} from "../../../../lib/http";
import { audit } from "../../../../lib/supabase/audit";
import { createConfirmedAuthUser, deleteAuthUser } from "../../../../lib/supabase/auth-users";
import { insertProfile } from "../../../../lib/supabase/profile";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const auth = await requireAuth(request, "manage_members");
  if (!auth.ok) return auth.response;
  const orgId = auth.context.orgId;
  if (!orgId) return errorResponse("forbidden", "Choose an organization first", 403);
  try {
    return Response.json({ members: await listMembers(orgId) });
  } catch (error) {
    return jsonError(error);
  }
}

export async function POST(request: Request) {
  const auth = await requireAuth(request, "manage_members");
  if (!auth.ok) return auth.response;
  const orgId = auth.context.orgId;
  if (!orgId) return errorResponse("forbidden", "Choose an organization first", 403);
  const parsed = memberCreateSchema.safeParse(await readJson(request));
  if (!parsed.success) return validationError(parsed.error);

  const { email, password, name, username, role } = parsed.data;
  let authUserId: string | null = null;
  try {
    // 1. Supabase Auth owns the credential. Creating it confirmed means no
    //    invitation email is needed; the owner hands over the password.
    const account = await createConfirmedAuthUser({ email, password, name, username });
    authUserId = account.id;
    // 2. The profile UUID must equal the Supabase Auth user id.
    await insertProfile({ id: account.id, username, name, email });
    // 3. Attach the tenant membership through the async repository.
    const member = await addMember(orgId, account.id, role);
    await audit({
      orgId,
      actorId: auth.context.userId,
      actor: auth.context.userName,
      action: "member.create",
      entity: "membership",
      entityId: member.membershipId,
      detail: { userId: member.userId, role: member.role },
    });
    return Response.json({ member }, { status: 201 });
  } catch (error) {
    // rollback: deleting the auth user cascades the profile row.
    if (authUserId) await deleteAuthUser(authUserId);
    return jsonError(error);
  }
}

export async function PATCH(request: Request) {
  const auth = await requireAuth(request, "manage_members");
  if (!auth.ok) return auth.response;
  const orgId = auth.context.orgId;
  if (!orgId) return errorResponse("forbidden", "Choose an organization first", 403);
  const parsed = memberRoleSchema.safeParse(await readJson(request));
  if (!parsed.success) return validationError(parsed.error);
  if (parsed.data.userId === auth.context.userId) {
    return errorResponse("conflict", "You cannot change your own role", 409);
  }
  try {
    const member = await updateMemberRole(orgId, parsed.data.userId, parsed.data.role);
    await audit({
      orgId,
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
  const orgId = auth.context.orgId;
  if (!orgId) return errorResponse("forbidden", "Choose an organization first", 403);
  const userId = new URL(request.url).searchParams.get("userId");
  if (!userId) {
    return errorResponse("invalid_input", "userId is required", 400);
  }
  if (userId === auth.context.userId) {
    return errorResponse("conflict", "You cannot remove your own membership", 409);
  }
  try {
    await revokeMember(orgId, userId);
    await audit({
      orgId,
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
