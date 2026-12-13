import type { ExportDataset } from "@vis/db";
import { describe, expect, it } from "vitest";
import {
  CsvParseError,
  datasetToCsv,
  denutralizeFormula,
  encodeCsvCell,
  parseCsv,
  toCsv,
} from "../lib/data-transfer/csv";

describe("CSV parsing", () => {
  it("strips a UTF-8 BOM and accepts CRLF records", () => {
    const records = parseCsv("\uFEFFschema_version,sku\r\n1,VEG-001\r\n1,VEG-002\r\n");
    expect(records).toHaveLength(3);
    expect(records[0]).toEqual({ rowNumber: 1, values: ["schema_version", "sku"] });
    expect(records[1]).toEqual({ rowNumber: 2, values: ["1", "VEG-001"] });
    expect(records[2]).toEqual({ rowNumber: 3, values: ["1", "VEG-002"] });
  });

  it("reads quoted commas, doubled quotes and embedded newlines", () => {
    const records = parseCsv(
      'name,note\n"Pechay, large","He said ""fresh"""\n"Tomatoes","line one\nline two"\n',
    );
    expect(records[1]?.values).toEqual(["Pechay, large", 'He said "fresh"']);
    expect(records[2]?.values).toEqual(["Tomatoes", "line one\nline two"]);
    // The embedded newline does not create an extra record.
    expect(records).toHaveLength(3);
  });

  it("accepts LF and keeps the logical row number after blank lines", () => {
    const records = parseCsv("a,b\n\n1,2\n3,4\n");
    expect(records.map((record) => record.rowNumber)).toEqual([1, 3, 4]);
    expect(records[1]?.values).toEqual(["1", "2"]);
  });

  it("rejects an unterminated quoted field and a NUL byte", () => {
    expect(() => parseCsv('a,b\n"unclosed,2\n')).toThrow(CsvParseError);
    expect(() => parseCsv("a,b\n1,\u00002\n")).toThrow(/NUL/);
  });
});

describe("CSV formula neutralisation", () => {
  it("prefixes formula-looking text with a tab inside quotes", () => {
    expect(encodeCsvCell("=SUM(A1)")).toBe('"\t=SUM(A1)"');
    expect(encodeCsvCell("+1+1")).toBe('"\t+1+1"');
    expect(encodeCsvCell("-1+1")).toBe('"\t-1+1"');
    expect(encodeCsvCell("@cmd")).toBe('"\t@cmd"');
  });

  it("keeps numeric cells numeric, including negative quantities", () => {
    expect(encodeCsvCell(-500)).toBe("-500");
    expect(encodeCsvCell(2500)).toBe("2500");
    expect(encodeCsvCell(null)).toBe("");
  });

  it("quotes values containing commas, quotes, CRLF or edge spaces", () => {
    expect(encodeCsvCell("a,b")).toBe('"a,b"');
    expect(encodeCsvCell('a"b')).toBe('"a""b"');
    expect(encodeCsvCell(" padded ")).toBe('" padded "');
  });

  it("round-trips the neutralised text through the parser and cleaner", () => {
    const csv = toCsv(["name"], [['=HYPERLINK("http://x")']]);
    const records = parseCsv(csv);
    expect(records[1]?.values[0]?.startsWith("\t=")).toBe(true);
    expect(denutralizeFormula(records[1]?.values[0] ?? "")).toBe('=HYPERLINK("http://x")');
  });
});

describe("CSV export", () => {
  it("writes a BOM, CRLF, a header and exact integer values", () => {
    const csv = toCsv(["schema_version", "quantity_milli"], [[1, -2500]]);
    expect(csv.startsWith("\uFEFF")).toBe(true);
    expect(csv).toContain("schema_version,quantity_milli\r\n1,-2500\r\n");
  });

  it("preserves accents and formats a dataset by its declared columns", () => {
    const dataset: ExportDataset = {
      entity: "products",
      title: "Products",
      org: { id: "org-1", name: "Jaro", slug: "jaro" },
      generatedAt: "2026-12-13T00:00:00.000Z",
      schemaVersion: 1,
      columns: [
        { key: "name", header: "name", type: "text" },
        { key: "default_cost_centavos", header: "default_cost_centavos", type: "money" },
      ],
      rows: [
        { name: "Pechay — bugkos ñ", default_cost_centavos: 4500 },
        { name: "=Bad()", default_cost_centavos: 0 },
      ],
      rowCount: 2,
    };
    const csv = datasetToCsv(dataset);
    expect(csv).toContain("Pechay — bugkos ñ");
    expect(csv).toContain('"\t=Bad()",0');
  });
});
