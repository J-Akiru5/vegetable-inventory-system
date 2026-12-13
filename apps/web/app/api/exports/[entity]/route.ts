import { createHash } from "node:crypto";
import { exportFilename, getExportDataset, isExportEntity } from "@vis/db";
import { datasetToCsv } from "../../../../lib/data-transfer/csv";
import { buildXlsx, datasetChecksum } from "../../../../lib/data-transfer/xlsx";
import { errorResponse, jsonError, requireAuth } from "../../../../lib/http";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/**
 * GET /api/exports/[entity]?format=csv|xlsx
 * Operational exports require view_reports. The CSV carries a UTF-8 BOM and
 * RFC 4180 quoting; the XLSX keeps numeric cells numeric. Both are org-scoped.
 */
export async function GET(request: Request, { params }: { params: Promise<{ entity: string }> }) {
  const auth = await requireAuth(request, "view_reports");
  if (!auth.ok) return auth.response;

  const { entity } = await params;
  if (!isExportEntity(entity)) {
    return errorResponse("not_found", "Unknown export entity", 404);
  }
  const format = new URL(request.url).searchParams.get("format") ?? "csv";
  if (format !== "csv" && format !== "xlsx") {
    return errorResponse("invalid_input", 'format must be "csv" or "xlsx"', 400);
  }

  try {
    const dataset = await getExportDataset(auth.context.orgId as string, entity);
    const date = dataset.generatedAt.slice(0, 10);
    const filename = exportFilename(dataset.org.slug, dataset.entity, date, format);
    const common = {
      "content-disposition": `attachment; filename="${filename}"`,
      "cache-control": "no-store",
      "x-export-entity": dataset.entity,
      "x-export-row-count": String(dataset.rowCount),
      "x-export-schema-version": String(dataset.schemaVersion),
      "x-export-generated-at": dataset.generatedAt,
      "x-dataset-checksum-sha256": datasetChecksum(dataset),
    };

    if (format === "xlsx") {
      const bytes = await buildXlsx(dataset);
      const checksum = createHash("sha256").update(bytes).digest("hex");
      const body = bytes.buffer.slice(
        bytes.byteOffset,
        bytes.byteOffset + bytes.byteLength,
      ) as ArrayBuffer;
      return new Response(body, {
        headers: {
          ...common,
          "content-type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
          "x-checksum-sha256": checksum,
        },
      });
    }

    const csv = datasetToCsv(dataset);
    const checksum = createHash("sha256").update(csv, "utf8").digest("hex");
    return new Response(csv, {
      headers: {
        ...common,
        "content-type": "text/csv; charset=utf-8",
        "x-checksum-sha256": checksum,
      },
    });
  } catch (error) {
    return jsonError(error);
  }
}
