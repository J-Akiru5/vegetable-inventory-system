import { createHash } from "node:crypto";
import type { ExportCell, ExportDataset } from "@vis/db";
import ExcelJS from "exceljs";

/**
 * Server-side XLSX export. Numeric cells stay numeric (integer centavos and
 * milli-units), the header row is frozen, columns are sized, and a `_meta`
 * sheet carries the schema, organization and row count. ExcelJS writes all
 * strings as UTF-8, so Hiligaynon/Tagalog accents survive.
 *
 * This module is server-only; exceljs is listed in `serverExternalPackages`.
 */

function cellValue(value: ExportCell): string | number | null {
  return value;
}

export function datasetChecksum(dataset: ExportDataset): string {
  const canonical = JSON.stringify({
    entity: dataset.entity,
    schemaVersion: dataset.schemaVersion,
    generatedAt: dataset.generatedAt,
    columns: dataset.columns.map((column) => column.key),
    rows: dataset.rows.map((row) => dataset.columns.map((column) => row[column.key] ?? null)),
  });
  return createHash("sha256").update(canonical).digest("hex");
}

export async function buildXlsx(dataset: ExportDataset): Promise<Uint8Array> {
  const workbook = new ExcelJS.Workbook();
  workbook.creator = "Vegetable Inventory";
  workbook.created = new Date(dataset.generatedAt);
  workbook.modified = new Date(dataset.generatedAt);

  const sheet = workbook.addWorksheet(dataset.title.slice(0, 31) || "Export", {
    views: [{ state: "frozen", ySplit: 1 }],
  });
  sheet.columns = dataset.columns.map((column) => ({
    header: column.header,
    key: column.key,
    width: column.width ?? 18,
  }));
  sheet.getRow(1).font = { bold: true };
  sheet.getRow(1).fill = {
    type: "pattern",
    pattern: "solid",
    fgColor: { argb: "FFF4F1E6" },
  };
  sheet.getRow(1).alignment = { vertical: "middle" };
  sheet.getRow(1).height = 22;
  sheet.autoFilter = {
    from: { row: 1, column: 1 },
    to: { row: 1, column: dataset.columns.length },
  };
  for (const column of dataset.columns) {
    if (column.type === "integer" || column.type === "money") {
      sheet.getColumn(column.key).numFmt = "#,##0";
      sheet.getColumn(column.key).alignment = { horizontal: "right" };
    }
  }
  for (const row of dataset.rows) {
    const added = sheet.addRow(dataset.columns.map((column) => cellValue(row[column.key] ?? null)));
    added.height = 18;
  }

  const meta = workbook.addWorksheet("_meta", {
    views: [{ state: "frozen", ySplit: 1 }],
  });
  meta.columns = [
    { header: "Field", key: "field", width: 26 },
    { header: "Value", key: "value", width: 64 },
  ];
  meta.getRow(1).font = { bold: true };
  meta.addRows([
    { field: "schema_version", value: dataset.schemaVersion },
    { field: "app_version", value: "0.2.0" },
    { field: "entity", value: dataset.entity },
    { field: "org_id", value: dataset.org.id },
    { field: "org_name", value: dataset.org.name },
    { field: "org_slug", value: dataset.org.slug },
    { field: "generated_at", value: dataset.generatedAt },
    { field: "row_count", value: dataset.rowCount },
    { field: "checksum_sha256", value: datasetChecksum(dataset) },
    {
      field: "notes",
      value:
        "Money is integer centavos and quantities are integer thousandths. Values are exact; no decimal rounding was applied.",
    },
  ]);

  const buffer = await workbook.xlsx.writeBuffer();
  return new Uint8Array(buffer);
}
