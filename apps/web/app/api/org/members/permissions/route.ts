import { getMemberPermissionState, setMemberPermission, writeAudit } from "@vis/db";
import {
  errorResponse,
  jsonError,
  memberPermissionSchema,
  readJson,
  requireAuth,
  validationError,
} from "../../../../../lib/http";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const auth = await requireAuth(request, "manage_members");
  if (!auth.ok) return auth.response;
  const userId = new URL(request.url).searchParams.get("userId");
  if (!userId) return errorResponse("invalid_input", "userId is required", 400);
  try {
    return Response.json({
      permissions: getMemberPermissionState(auth.context.orgId as string, userId),
    });
  } catch (error) {
    return jsonError(error);
  }
}

export async function PATCH(request: Request) {
  const auth = await requireAuth(request, "manage_members");
  if (!auth.ok) return auth.response;
  const parsed = memberPermissionSchema.safeParse(await readJson(request));
  if (!parsed.success) return validationError(parsed.error);
  try {
    const permissions = setMemberPermission(
      auth.context.orgId as string,
      parsed.data.userId,
      parsed.data.permission,
      parsed.data.state,
    );
    writeAudit({
      orgId: auth.context.orgId,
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
