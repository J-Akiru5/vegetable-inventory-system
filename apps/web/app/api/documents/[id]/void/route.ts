import { voidDocument, writeAudit } from "@vis/db";
import { voidDocumentSchema } from "../../../../../lib/documents/schemas";
import {
  errorResponse,
  jsonError,
  readJson,
  requireAuth,
  validationError,
} from "../../../../../lib/http";

export const dynamic = "force-dynamic";

type RouteContext = { params: Promise<{ id: string }> };

export async function POST(request: Request, context: RouteContext) {
  const auth = await requireAuth(request, "record_movements");
  if (!auth.ok) return auth.response;

  const role = auth.context.role;
  if (role !== "owner" && role !== "admin" && role !== "manager") {
    return errorResponse("forbidden", "Only an owner, admin or manager can void a document", 403);
  }

  const parsed = voidDocumentSchema.safeParse(await readJson(request));
  if (!parsed.success) return validationError(parsed.error);

  const { id } = await context.params;
  try {
    const document = await voidDocument(
      auth.context.orgId as string,
      id,
      parsed.data.reason,
      auth.context.userName,
    );
    await writeAudit({
      orgId: auth.context.orgId,
      actorId: auth.context.userId,
      actor: auth.context.userName,
      action: "document.voided",
      entity: "document",
      entityId: document.id,
      detail: { number: document.number, reason: parsed.data.reason },
    });
    return Response.json({ document });
  } catch (error) {
    return jsonError(error);
  }
}
