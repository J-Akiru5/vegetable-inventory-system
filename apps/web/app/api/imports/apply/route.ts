import { applyImport } from "@vis/db";
import { CsvParseError } from "../../../../lib/data-transfer/csv";
import { importApplySchema } from "../../../../lib/data-transfer/schemas";
import {
  applyPayload,
  buildImportSource,
  previewPayload,
} from "../../../../lib/data-transfer/service";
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
 * POST /api/imports/apply
 * { kind, csv, idempotencyKey } -> transactional result. A stored job with the
 * same key returns its original result instead of writing a second time.
 */
export async function POST(request: Request) {
  const auth = await requireAuth(request, "manage_catalog");
  if (!auth.ok) return auth.response;

  const parsed = importApplySchema.safeParse(await readJson(request));
  if (!parsed.success) return validationError(parsed.error);

  try {
    const source = buildImportSource(parsed.data);
    const result = await applyImport(auth.context.orgId as string, {
      ...source,
      idempotencyKey: parsed.data.idempotencyKey,
      createdBy: auth.context.userName,
    });
    if (result.job.status !== "applied") {
      const payload = previewPayload(result.job);
      return errorResponse(
        "import_invalid",
        "No rows were written. Fix the errors and try again with a new idempotency key.",
        422,
        payload,
      );
    }
    return Response.json(applyPayload(result.job, result.replayed), {
      headers: { "cache-control": "no-store" },
    });
  } catch (error) {
    if (error instanceof CsvParseError) {
      return errorResponse("invalid_input", error.message, 400, { row: error.row });
    }
    return jsonError(error);
  }
}
