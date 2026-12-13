import { getMemberPermissionState, setMemberPermission } from "@vis/db";
import {
  errorResponse,
  jsonError,
  memberPermissionSchema,
  readJson,
  requireAuth,
  validationError,
} from "../../../../../lib/http";
import { audit } from "../../../../../lib/supabase/audit";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const auth = await requireAuth(request, "manage_members");
  if (!auth.ok) return auth.response;
  const orgId = auth.context.orgId;
  if (!orgId) return errorResponse("forbidden", "Choose an organization first", 403);
  const userId = new URL(request.url).searchParams.get("userId");
  if (!userId) return errorResponse("invalid_input", "userId is required", 400);
  try {
    return Response.json({
      permissions: await getMemberPermissionState(orgId, userId),
    });
  } catch (error) {
    return jsonError(error);
  }
}

export async function PATCH(request: Request) {
  const auth = await requireAuth(request, "manage_members");
  if (!auth.ok) return auth.response;
  const orgId = auth.context.orgId;
  if (!orgId) return errorResponse("forbidden", "Choose an organization first", 403);
  const parsed = memberPermissionSchema.safeParse(await readJson(request));
  if (!parsed.success) return validationError(parsed.error);
  try {
    const permissions = await setMemberPermission(
      orgId,
      parsed.data.userId,
      parsed.data.permission,
      parsed.data.state,
    );
    await audit({
      orgId,
      actorId: auth.context.userId,
      actor: auth.context.userName,
      action: "member.permission",
      entity: "membership",
      entityId: permissions.membershipId,
      detail: {
        userId: permissions.userId,
        permission: parsed.data.permission,
        state: parsed.data.state,
      },
    });
    return Response.json({ permissions });
  } catch (error) {
    return jsonError(error);
  }
}
