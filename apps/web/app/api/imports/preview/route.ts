import { previewImport } from "@vis/db";
import { CsvParseError } from "../../../../lib/data-transfer/csv";
import { importPreviewSchema } from "../../../../lib/data-transfer/schemas";
import { buildImportSource, previewPayload } from "../../../../lib/data-transfer/service";
import {
  errorResponse,
  jsonError,
  readJson,
  requireAuth,
  validationError,
} from "../../../../lib/http";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/**
 * POST /api/imports/preview
 * { kind, csv, mapping? } -> job id, counts and row-level issues. No writes.
 */
export async function POST(request: Request) {
  const auth = await requireAuth(request, "manage_catalog");
  if (!auth.ok) return auth.response;

  const parsed = importPreviewSchema.safeParse(await readJson(request));
  if (!parsed.success) return validationError(parsed.error);

  try {
    const source = buildImportSource(parsed.data);
    const job = await previewImport(auth.context.orgId as string, {
      ...source,
      createdBy: auth.context.userName,
    });
    return Response.json(previewPayload(job), {
      headers: { "cache-control": "no-store" },
    });
  } catch (error) {
    if (error instanceof CsvParseError) {
      return errorResponse("invalid_input", error.message, 400, { row: error.row });
    }
    return jsonError(error);
  }
}
