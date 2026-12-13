import {
  type DocumentStatus,
  type DocumentType,
  issueDocument,
  listDocumentsPage,
  paginationMeta,
  writeAudit,
} from "@vis/db";
import {
  documentStatusFilterSchema,
  documentTypeSchema,
  issueDocumentSchema,
} from "../../../lib/documents/schemas";
import {
  errorResponse,
  jsonError,
  parsePageQuery,
  readJson,
  requireAuth,
  validationError,
} from "../../../lib/http";

export const dynamic = "force-dynamic";

function optionalParam(value: string | null): string | undefined {
  const trimmed = value?.trim();
  return trimmed ? trimmed : undefined;
}

export async function GET(request: Request) {
  const auth = await requireAuth(request, "view_movements");
  if (!auth.ok) return auth.response;

  try {
    const url = new URL(request.url);
    const rawType = optionalParam(url.searchParams.get("type"));
    let type: DocumentType | undefined;
    if (rawType && rawType !== "all") {
      const parsed = documentTypeSchema.safeParse(rawType);
      if (!parsed.success) {
        return errorResponse(
          "invalid_input",
          "type must be grn, issue, waste, adjust or return",
          400,
        );
      }
      type = parsed.data;
    }

    const rawStatus = optionalParam(url.searchParams.get("status"));
    const statusParsed = rawStatus ? documentStatusFilterSchema.safeParse(rawStatus) : null;
    if (statusParsed && !statusParsed.success) {
      return errorResponse("invalid_input", "status must be issued, void or all", 400);
    }
    const status: DocumentStatus | "all" = statusParsed?.data ?? "all";

    const pageQuery = parsePageQuery(url.searchParams);
    const result = await listDocumentsPage(
      auth.context.orgId as string,
      {
        movementId: optionalParam(url.searchParams.get("movementId")),
        type,
        status,
      },
      pageQuery,
    );

    return Response.json({
      documents: result.items,
      pagination: paginationMeta(result.total, result.page, result.pageSize),
    });
  } catch (error) {
    return jsonError(error);
  }
}

export async function POST(request: Request) {
  const auth = await requireAuth(request, "record_movements");
  if (!auth.ok) return auth.response;

  const parsed = issueDocumentSchema.safeParse(await readJson(request));
  if (!parsed.success) return validationError(parsed.error);

  try {
    const result = await issueDocument(auth.context.orgId as string, {
      movementId: parsed.data.movementId,
      createdBy: auth.context.userName,
      createdById: auth.context.userId,
    });
    await writeAudit({
      orgId: auth.context.orgId,
      actorId: auth.context.userId,
      actor: auth.context.userName,
      action: "document.issued",
      entity: "document",
      entityId: result.document.id,
      detail: {
        type: result.document.type,
        number: result.document.number,
        movementId: result.document.movementId,
        duplicate: result.duplicate,
      },
    });
    return Response.json(
      { document: result.document, ...(result.duplicate ? { duplicate: true } : {}) },
      { status: result.duplicate ? 200 : 201 },
    );
  } catch (error) {
    return jsonError(error);
  }
}
