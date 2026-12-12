import { updateUser, writeAudit } from "@vis/db";
import {
  jsonError,
  memberPinResetSchema,
  readJson,
  requireAuth,
  validationError,
} from "../../../../../lib/http";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const auth = await requireAuth(request, "manage_members");
  if (!auth.ok) return auth.response;
  const parsed = memberPinResetSchema.safeParse(await readJson(request));
  if (!parsed.success) return validationError(parsed.error);
  try {
    updateUser(parsed.data.userId, { pin: parsed.data.pin });
    writeAudit({
      orgId: auth.context.orgId,
      actorId: auth.context.userId,
      actor: auth.context.userName,
      action: "member.pin_reset",
      entity: "user",
      entityId: parsed.data.userId,
    });
    return Response.json({ ok: true });
  } catch (error) {
    return jsonError(error);
  }
}
