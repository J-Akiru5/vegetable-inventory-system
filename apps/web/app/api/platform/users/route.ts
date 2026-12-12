import {
  addMember,
  createUser,
  listUsers,
  listUsersPage,
  paginationMeta,
  setPlatformAdmin,
  updateUser,
  writeAudit,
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

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const auth = await requirePlatformAdmin(request);
  if (!auth.ok) return auth.response;
  try {
    const params = new URL(request.url).searchParams;
    // The attach-existing picker needs the complete directory; the rendered
    // users list is always paginated.
    if (params.get("all") === "1") {
      return Response.json({ users: listUsers() });
    }
    const pageQuery = parsePageQuery(params);
    const result = listUsersPage(pageQuery);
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
  try {
    const user = createUser({
      username: parsed.data.username,
      name: parsed.data.name,
      email: parsed.data.email,
      pin: parsed.data.pin,
    });
    if (parsed.data.platformAdmin) setPlatformAdmin(user.id, true);
    if (parsed.data.orgId && parsed.data.role) {
      addMember(parsed.data.orgId, user.id, parsed.data.role);
    }
    writeAudit({
      orgId: parsed.data.orgId ?? null,
      actorId: auth.context.userId,
      actor: auth.context.userName,
      action: "platform.user.create",
      entity: "user",
      entityId: user.id,
      detail: {
        username: user.username,
        platformAdmin: parsed.data.platformAdmin ?? false,
        orgId: parsed.data.orgId ?? null,
        role: parsed.data.role ?? null,
      },
    });
    return Response.json({ user }, { status: 201 });
  } catch (error) {
    return jsonError(error);
  }
}

export async function PATCH(request: Request) {
  const auth = await requirePlatformAdmin(request);
  if (!auth.ok) return auth.response;
  const parsed = platformUserPatchSchema.safeParse(await readJson(request));
  if (!parsed.success) return validationError(parsed.error);
  const { id, platformAdmin, ...patch } = parsed.data;
  if (id === auth.context.userId) {
    if (patch.isActive === false) {
      return errorResponse("conflict", "You cannot disable your own account", 409);
    }
    if (platformAdmin === false) {
      return errorResponse("conflict", "You cannot remove your own platform access", 409);
    }
  }
  try {
    const user = updateUser(id, patch);
    if (platformAdmin !== undefined) setPlatformAdmin(id, platformAdmin);
    writeAudit({
      orgId: null,
      actorId: auth.context.userId,
      actor: auth.context.userName,
      action: "platform.user.update",
      entity: "user",
      entityId: id,
      detail: { ...patch, platformAdmin: platformAdmin ?? null },
    });
    return Response.json({ user, platformAdmin: platformAdmin ?? null });
  } catch (error) {
    return jsonError(error);
  }
}
