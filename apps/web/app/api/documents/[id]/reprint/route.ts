import { reprintDocument, writeAudit } from "@vis/db";
import { jsonError, requireAuth } from "../../../../../lib/http";

export const dynamic = "force-dynamic";

type RouteContext = { params: Promise<{ id: string }> };

export async function POST(request: Request, context: RouteContext) {
  const auth = await requireAuth(request, "record_movements");
  if (!auth.ok) return auth.response;

  const { id } = await context.params;
  try {
    const result = await reprintDocument(auth.context.orgId as string, id, auth.context.userName);
    await writeAudit({
      orgId: auth.context.orgId,
      actorId: auth.context.userId,
      actor: auth.context.userName,
      action: "document.reprinted",
      entity: "document",
      entityId: result.document.id,
      detail: { number: result.document.number, copyNumber: result.copyNumber },
    });
    return Response.json(result);
  } catch (error) {
    return jsonError(error);
  }
}
