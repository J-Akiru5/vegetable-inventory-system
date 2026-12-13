import {
  type CsvRecord,
  type ExportCell,
  type ExportColumn,
  type ExportDataset,
  MAX_IMPORT_BYTES,
  MAX_IMPORT_ROWS,
} from "@vis/db";
import Papa from "papaparse";

/**
 * CSV transport for imports and exports.
 *
 * Parsing is RFC 4180 through Papa Parse: quoted fields, doubled quotes,
 * embedded newlines and CRLF/LF are handled. The parser is bounded: a 10 MB
 * file and 20,000 data rows for the synchronous preview/apply path. Anything
 * larger is refused before a database job is created.
 *
 * Export writes a UTF-8 BOM (Excel needs it to detect UTF-8), CRLF records, and
 * neutralises formula-looking text cells by prefixing a tab inside a quoted
 * field. Numeric cells stay numeric so money and quantities remain exact.
 */

export class CsvParseError extends Error {
  readonly row: number | null;

  constructor(message: string, row: number | null = null) {
    super(message);
    this.name = "CsvParseError";
    this.row = row;
  }
}

function byteLength(value: string): number {
  return new TextEncoder().encode(value).length;
}

export function parseCsv(text: string): CsvRecord[] {
  if (text.includes("\0")) {
    throw new CsvParseError("The file contains a NUL byte. Save it as UTF-8 text and try again.");
  }
  const size = byteLength(text);
  if (size > MAX_IMPORT_BYTES) {
    throw new CsvParseError(
      `The file is ${(size / (1024 * 1024)).toFixed(1)} MB. The limit is ${Math.floor(MAX_IMPORT_BYTES / (1024 * 1024))} MB; split it into smaller files.`,
    );
  }
  const withoutBom = text.startsWith("\uFEFF") ? text.slice(1) : text;
  const result = Papa.parse<string[]>(withoutBom, {
    header: false,
    delimiter: ",",
    quoteChar: '"',
    escapeChar: '"',
    dynamicTyping: false,
    skipEmptyLines: false,
    comments: false,
    preview: MAX_IMPORT_ROWS + 2,
  });

  if (result.errors.length > 0) {
    const first = result.errors[0];
    const row = typeof first.row === "number" ? first.row + 1 : null;
    throw new CsvParseError(
      row ? `CSV row ${row}: ${first.message}` : `The CSV could not be read: ${first.message}`,
      row,
    );
  }
  if (result.meta.truncated) {
    throw new CsvParseError(
      `The file has more than ${MAX_IMPORT_ROWS.toLocaleString("en-US")} data rows. Split it into smaller files.`,
    );
  }

  const records: CsvRecord[] = [];
  result.data.forEach((values, index) => {
    if (values.every((cell) => (cell ?? "").trim() === "")) return;
    records.push({ rowNumber: index + 1, values });
  });
  if (records.length - 1 > MAX_IMPORT_ROWS) {
    throw new CsvParseError(
      `The file has ${(records.length - 1).toLocaleString("en-US")} data rows. The limit is ${MAX_IMPORT_ROWS.toLocaleString("en-US")}.`,
    );
  }
  return records;
}

const FORMULA_PREFIX = /^[=+\-@\t\r\n]/;

/** Prefix a formula-looking text cell with a tab, inside the quoted field. */
export function neutralizeFormula(value: string): string {
  return FORMULA_PREFIX.test(value) ? `\t${value}` : value;
}

/** Strip the export-side guard when the same file is imported again. */
export function denutralizeFormula(value: string): string {
  return value.startsWith("\t") && FORMULA_PREFIX.test(value.slice(1)) ? value.slice(1) : value;
}

export function encodeCsvCell(value: ExportCell): string {
  if (value === null) return "";
  if (typeof value === "number") {
    if (!Number.isFinite(value)) return "";
    return String(value);
  }
  const guarded = neutralizeFormula(value);
  const needsQuotes =
    guarded !== value || /[",\r\n]/.test(value) || value.startsWith(" ") || value.endsWith(" ");
  if (!needsQuotes) return value;
  return `"${guarded.replace(/"/g, '""')}"`;
}

/** RFC 4180 CSV with a UTF-8 BOM and CRLF records. */
export function toCsv(headers: string[], rows: ExportCell[][]): string {
  const lines = [headers.map((header) => encodeCsvCell(header)).join(",")];
  for (const row of rows) lines.push(row.map((cell) => encodeCsvCell(cell)).join(","));
  return `\uFEFF${lines.join("\r\n")}\r\n`;
}

export function datasetToCsv(dataset: ExportDataset): string {
  return toCsv(
    dataset.columns.map((column: ExportColumn) => column.header),
    dataset.rows.map((row) => dataset.columns.map((column) => row[column.key] ?? null)),
  );
}

/**
 * The row-level error report shape. It keeps the original source row number so
 * the user can fix the file rather than guess.
 */
export const ERROR_REPORT_HEADERS = [
  "row_number",
  "column",
  "code",
  "severity",
  "message",
  "raw_value",
  "suggestion",
] as const;
