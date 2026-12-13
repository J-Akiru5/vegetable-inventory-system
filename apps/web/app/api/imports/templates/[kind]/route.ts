import {
  IMPORT_SCHEMA_VERSION,
  importHeaders,
  importTemplateFilename,
  isImportKind,
} from "@vis/db";
import { toCsv } from "../../../../../lib/data-transfer/csv";
import { errorResponse, requireAuth } from "../../../../../lib/http";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/**
 * GET /api/imports/templates/[kind]
 * A header-only, UTF-8 BOM, CRLF template. The header carries the versioned
 * `schema_version` column; every data row must set it to 1.
 */
export async function GET(_request: Request, { params }: { params: Promise<{ kind: string }> }) {
  const auth = await requireAuth(_request, "manage_catalog");
  if (!auth.ok) return auth.response;

  const { kind } = await params;
  if (!isImportKind(kind)) {
    return errorResponse("not_found", "Unknown import kind", 404);
  }
  const csv = toCsv(importHeaders(kind), []);
  return new Response(csv, {
    headers: {
      "content-type": "text/csv; charset=utf-8",
      "content-disposition": `attachment; filename="${importTemplateFilename(kind)}"`,
      "x-import-schema-version": String(IMPORT_SCHEMA_VERSION),
      "cache-control": "no-store",
    },
  });
}
