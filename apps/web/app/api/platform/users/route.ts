import {
  AppError,
  addMember,
  getUserById,
  isPlatformAdmin,
  listUserMemberships,
  listUsers,
  listUsersPage,
  type PlatformUser,
  paginationMeta,
  setPlatformAdmin,
} from "@vis/db";
import {
  errorResponse,
  jsonError,
  parsePageQuery,
  platformUserCreateSchema,
  platformUserPatchSchema,
  readJson,
  requirePlatformAdmin,
  validationError,
} from "../../../../lib/http";
import { audit } from "../../../../lib/supabase/audit";
import {
  createConfirmedAuthUser,
  deleteAuthUser,
  updateAuthUser,
} from "../../../../lib/supabase/auth-users";
import {
  insertProfile,
  type ProfilePatch,
  restoreProfile,
  updateProfile,
} from "../../../../lib/supabase/profile";

export const dynamic = "force-dynamic";

async function userSummary(user: PlatformUser) {
  return {
    ...user,
    memberships: await listUserMemberships(user.id),
    platformAdmin: await isPlatformAdmin(user.id),
  };
}

async function reloadUser(userId: string) {
  const user = await getUserById(userId);
  if (!user) throw new AppError("not_found", "User not found", 404);
  return userSummary(user);
}

export async function GET(request: Request) {
  const auth = await requirePlatformAdmin(request);
  if (!auth.ok) return auth.response;
  try {
    const params = new URL(request.url).searchParams;
    // The attach-existing picker needs the complete directory; the rendered
    // users list is always paginated.
    if (params.get("all") === "1") {
      return Response.json({ users: await listUsers() });
    }
    const pageQuery = parsePageQuery(params);
    const result = await listUsersPage(pageQuery);
    return Response.json({
      users: result.items,
      pagination: paginationMeta(result.total, result.page, result.pageSize),
    });
  } catch (error) {
    return jsonError(error);
  }
}

export async function POST(request: Request) {
  const auth = await requirePlatformAdmin(request);
  if (!auth.ok) return auth.response;
  const parsed = platformUserCreateSchema.safeParse(await readJson(request));
  if (!parsed.success) return validationError(parsed.error);

  const { email, password, name, username, orgId, role, platformAdmin } = parsed.data;
  let authUserId: string | null = null;
  try {
    const account = await createConfirmedAuthUser({ email, password, name, username });
    authUserId = account.id;
    await insertProfile({ id: account.id, username, name, email });
    if (platformAdmin) await setPlatformAdmin(account.id, true);
    if (orgId && role) await addMember(orgId, account.id, role);

    await audit({
      orgId: orgId ?? null,
      actorId: auth.context.userId,
      actor: auth.context.userName,
      action: "platform.user.create",
      entity: "user",
      entityId: account.id,
      detail: {
        username: username.trim().toLowerCase(),
        platformAdmin: platformAdmin ?? false,
        orgId: orgId ?? null,
        role: role ?? null,
      },
    });
  } catch (error) {
    if (authUserId) await deleteAuthUser(authUserId);
    return jsonError(error);
  }

  if (!authUserId) {
    return errorResponse("server_error", "The new account could not be loaded", 500);
  }
  try {
    return Response.json({ user: await reloadUser(authUserId) }, { status: 201 });
  } catch (error) {
    return jsonError(error);
  }
}

export async function PATCH(request: Request) {
  const auth = await requirePlatformAdmin(request);
  if (!auth.ok) return auth.response;
  const parsed = platformUserPatchSchema.safeParse(await readJson(request));
  if (!parsed.success) return validationError(parsed.error);
  const { id, platformAdmin, password, ...patch } = parsed.data;

  if (patch.email === null) {
    return errorResponse("invalid_input", "A sign-in email is required", 400);
  }
  const nextEmail = patch.email ?? undefined;
  if (id === auth.context.userId) {
    if (patch.isActive === false) {
      return errorResponse("conflict", "You cannot disable your own account", 409);
    }
    if (platformAdmin === false) {
      return errorResponse("conflict", "You cannot remove your own platform access", 409);
    }
  }

  try {
    const current = await getUserById(id);
    if (!current) return errorResponse("not_found", "User not found", 404);

    const profilePatch: ProfilePatch = {};
    if (patch.name !== undefined) profilePatch.name = patch.name;
    if (nextEmail !== undefined) profilePatch.email = nextEmail;
    if (patch.isActive !== undefined) profilePatch.isActive = patch.isActive;
    const changesProfile = Object.keys(profilePatch).length > 0;
    const changesAuth =
      nextEmail !== undefined ||
      password !== undefined ||
      patch.isActive !== undefined ||
      patch.name !== undefined;

    if (changesProfile) await updateProfile(id, profilePatch);
    if (changesAuth) {
      try {
        await updateAuthUser(id, {
          email: nextEmail,
          password,
          isActive: patch.isActive,
          name: patch.name,
        });
      } catch (error) {
        // Keep the profile row consistent with Supabase Auth when the Admin API
        // rejects an update.
        if (changesProfile) await restoreProfile(id, current);
        throw error;
      }
    }

    if (platformAdmin !== undefined) await setPlatformAdmin(id, platformAdmin);

    await audit({
      orgId: null,
      actorId: auth.context.userId,
      actor: auth.context.userName,
      action: "platform.user.update",
      entity: "user",
      entityId: id,
      detail: {
        ...patch,
        password: password ? "changed" : null,
        platformAdmin: platformAdmin ?? null,
      },
    });
    return Response.json({ user: await reloadUser(id), platformAdmin: platformAdmin ?? null });
  } catch (error) {
    return jsonError(error);
  }
}
