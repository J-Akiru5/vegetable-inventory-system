import type { ExportDataset } from "@vis/db";
import ExcelJS from "exceljs";
import { describe, expect, it } from "vitest";
import { buildXlsx, datasetChecksum } from "../lib/data-transfer/xlsx";

function dataset(): ExportDataset {
  return {
    entity: "inventory",
    title: "Inventory snapshot",
    org: { id: "org-1", name: "Jaro Green Stall", slug: "jaro-green-stall" },
    generatedAt: "2026-12-13T09:15:00.000Z",
    schemaVersion: 1,
    columns: [
      { key: "product_sku", header: "product_sku", type: "text", width: 16 },
      { key: "product_name", header: "product_name", type: "text", width: 28 },
      { key: "stock_milli", header: "stock_milli", type: "integer", width: 13 },
      { key: "value_centavos", header: "value_centavos", type: "money", width: 16 },
    ],
    rows: [
      {
        product_sku: "VEG-001",
        product_name: "Pechay — bugkos ñ",
        stock_milli: 2500,
        value_centavos: 11250,
      },
    ],
    rowCount: 1,
  };
}

describe("XLSX export", () => {
  it("writes numeric cells, a frozen header, widths, accents and a meta sheet", async () => {
    const bytes = await buildXlsx(dataset());
    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.load(
      bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer,
    );

    const sheet = workbook.getWorksheet("Inventory snapshot");
    expect(sheet).toBeTruthy();
    expect(sheet?.views[0]).toMatchObject({ state: "frozen", ySplit: 1 });
    expect(sheet?.getCell("A1").value).toBe("product_sku");
    expect(sheet?.getCell("A1").font?.bold).toBe(true);
    expect(sheet?.getCell("B2").value).toBe("Pechay — bugkos ñ");
    expect(sheet?.getCell("C2").value).toBe(2500);
    expect(sheet?.getCell("D2").value).toBe(11250);
    expect(typeof sheet?.getCell("C2").value).toBe("number");
    expect(sheet?.getColumn("B").width).toBe(28);
    expect(sheet?.autoFilter).toBeTruthy();

    const meta = workbook.getWorksheet("_meta");
    expect(meta).toBeTruthy();
    const fields = new Map<string, unknown>();
    meta?.eachRow((row) => {
      fields.set(String(row.getCell(1).value), row.getCell(2).value);
    });
    expect(fields.get("schema_version")).toBe(1);
    expect(fields.get("org_slug")).toBe("jaro-green-stall");
    expect(fields.get("row_count")).toBe(1);
    expect(fields.get("checksum_sha256")).toBe(datasetChecksum(dataset()));
  });
});
