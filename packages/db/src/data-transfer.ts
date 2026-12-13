import { createHash, randomUUID } from "node:crypto";
import { int, nowIso, stableStringify, text } from "./core";
import { paramList, query, type SqlExecutor, withTransaction } from "./pg";
import { AppError } from "./types";

/**
 * Import and export.
 *
 * Import is deliberately split into three stages:
 *   1. align  - header/version/shape checks against a versioned CSV contract.
 *   2. plan   - validate every row against the live ledger and simulate the
 *               opening stock / movement sequence without writing anything.
 *   3. apply  - one transaction. Any error row aborts the entity writes; the
 *               job row and its issues stay as the audit trail.
 *
 * Money is integer centavos, quantities are integer thousandths. Nothing in
 * this module converts either to a float.
 */

export const IMPORT_KINDS = ["products", "suppliers", "opening_stock", "movements"] as const;
export type ImportKind = (typeof IMPORT_KINDS)[number];

export const IMPORT_SCHEMA_VERSION = 1;
export const MAX_IMPORT_ROWS = 20_000;
// Vercel Functions cap request bodies at 4.5 MB. Keep the synchronous import
// inside that limit so the UI never offers a file the hosted route rejects.
export const MAX_IMPORT_BYTES = 4 * 1024 * 1024;
export const MAX_STORED_ISSUES = 500;
export const MAX_PREVIEW_ROWS = 50;

export const EXPORT_ENTITIES = ["products", "suppliers", "movements", "inventory"] as const;
export type ExportEntity = (typeof EXPORT_ENTITIES)[number];

const UNITS = ["kg", "g", "piece", "crate", "bunch"] as const;
type Unit = (typeof UNITS)[number];
const MOVEMENT_TYPES = ["receive", "issue", "waste", "adjust", "return"] as const;
type MovementType = (typeof MOVEMENT_TYPES)[number];

export function isImportKind(value: string): value is ImportKind {
  return (IMPORT_KINDS as readonly string[]).includes(value);
}

export function isExportEntity(value: string): value is ExportEntity {
  return (EXPORT_ENTITIES as readonly string[]).includes(value);
}

/* -------------------------------------------------------------------------- */
/* CSV contract                                                               */
/* -------------------------------------------------------------------------- */

export interface ImportColumn {
  name: string;
  required: boolean;
  kind: "text" | "integer" | "decimal" | "date" | "boolean" | "enum";
}

export interface ImportSpec {
  kind: ImportKind;
  label: string;
  description: string;
  mode: "create_only" | "upsert";
  columns: ImportColumn[];
}

const schemaVersionColumn: ImportColumn = {
  name: "schema_version",
  required: true,
  kind: "integer",
};

export const IMPORT_SPECS: Record<ImportKind, ImportSpec> = {
  products: {
    kind: "products",
    label: "Products",
    description:
      "Catalog rows. An existing SKU updates the product instead of creating a duplicate.",
    mode: "upsert",
    columns: [
      schemaVersionColumn,
      { name: "sku", required: true, kind: "text" },
      { name: "barcode", required: false, kind: "text" },
      { name: "name", required: true, kind: "text" },
      { name: "category", required: true, kind: "text" },
      { name: "unit", required: true, kind: "enum" },
      { name: "reorder_point_milli", required: false, kind: "decimal" },
      { name: "shelf_life_days", required: false, kind: "integer" },
      { name: "default_cost_centavos", required: false, kind: "decimal" },
      { name: "is_active", required: false, kind: "boolean" },
    ],
  },
  suppliers: {
    kind: "suppliers",
    label: "Suppliers",
    description: "Supplier rows. A name match updates the supplier in place.",
    mode: "upsert",
    columns: [
      schemaVersionColumn,
      { name: "name", required: true, kind: "text" },
      { name: "contact_name", required: false, kind: "text" },
      { name: "phone", required: false, kind: "text" },
      { name: "notes", required: false, kind: "text" },
      { name: "is_active", required: false, kind: "boolean" },
    ],
  },
  opening_stock: {
    kind: "opening_stock",
    label: "Opening stock",
    description:
      "Lots and their opening quantity. Each row becomes a receive movement with reason 'Opening balance'.",
    mode: "create_only",
    columns: [
      schemaVersionColumn,
      { name: "product_sku", required: true, kind: "text" },
      { name: "lot_code", required: true, kind: "text" },
      { name: "received_at", required: true, kind: "date" },
      { name: "expires_at", required: false, kind: "date" },
      { name: "quantity_milli", required: true, kind: "decimal" },
      { name: "unit_cost_centavos", required: true, kind: "decimal" },
      { name: "supplier_name", required: false, kind: "text" },
      { name: "note", required: false, kind: "text" },
    ],
  },
  movements: {
    kind: "movements",
    label: "Movements",
    description:
      "Ledger rows against existing lots. Signed quantities: receive/return positive, issue/waste negative.",
    mode: "create_only",
    columns: [
      schemaVersionColumn,
      { name: "occurred_at", required: true, kind: "date" },
      { name: "type", required: true, kind: "enum" },
      { name: "product_sku", required: true, kind: "text" },
      { name: "lot_code", required: true, kind: "text" },
      { name: "quantity_milli", required: true, kind: "decimal" },
      { name: "unit_cost_centavos", required: false, kind: "decimal" },
      { name: "reason", required: false, kind: "text" },
      { name: "note", required: false, kind: "text" },
      { name: "reference", required: false, kind: "text" },
      { name: "idempotency_key", required: false, kind: "text" },
    ],
  },
};

export function importHeaders(kind: ImportKind): string[] {
  return IMPORT_SPECS[kind].columns.map((column) => column.name);
}

export interface CsvRecord {
  /** 1-based record number. The header is row 1, the first data row is 2. */
  rowNumber: number;
  values: string[];
}

export interface ImportIssue {
  row: number;
  column: string | null;
  code: string;
  severity: "error" | "warning";
  message: string;
  rawValue: string | null;
  suggestion: string | null;
}

export interface AlignedRow {
  rowNumber: number;
  values: Record<string, string>;
}

export interface AlignedImport {
  kind: ImportKind;
  schemaVersion: number | null;
  header: string[];
  rows: AlignedRow[];
  headerIssues: ImportIssue[];
  rowIssues: Map<number, ImportIssue[]>;
}

function issue(
  row: number,
  column: string | null,
  code: string,
  severity: "error" | "warning",
  message: string,
  rawValue: string | null = null,
  suggestion: string | null = null,
): ImportIssue {
  return { row, column, code, severity, message, rawValue, suggestion };
}

function normalizeHeader(value: string): string {
  return value
    .replace(/^\uFEFF/, "")
    .trim()
    .toLowerCase()
    .replace(/\s+/g, "_");
}

/**
 * Match a parsed CSV against a versioned import contract. Mapping is
 * canonical-column -> source-header, so a translated or reordered workbook can
 * be used without renaming its columns. Unknown columns are warnings, never
 * silently dropped.
 */
export function alignImport(
  kind: ImportKind,
  records: CsvRecord[],
  mapping: Record<string, string> | null | undefined = null,
): AlignedImport {
  const spec = IMPORT_SPECS[kind];
  const header = records[0]?.values ?? [];
  const headerIssues: ImportIssue[] = [];
  const rowIssues = new Map<number, ImportIssue[]>();
  const columnIndex = new Map<string, number>();
  const sourceNames = new Map<string, string>();

  if (!header.some((cell) => cell.trim() !== "")) {
    headerIssues.push(
      issue(1, null, "missing_header", "error", "The file has no header row.", null, null),
    );
    return { kind, schemaVersion: null, header: [], rows: [], headerIssues, rowIssues };
  }

  const known = new Set(spec.columns.map((column) => column.name));
  if (mapping) {
    for (const key of Object.keys(mapping)) {
      if (!known.has(key)) {
        throw new AppError("invalid_input", `Unknown mapping column: ${key}`);
      }
      if (!mapping[key]?.trim()) {
        throw new AppError("invalid_input", `Mapping for ${key} is empty`);
      }
    }
  }

  const normalizedHeader = header.map(normalizeHeader);
  const duplicateHeaders = new Set<string>();
  normalizedHeader.forEach((name, index) => {
    if (!name) return;
    if (columnIndex.has(name)) {
      duplicateHeaders.add(name);
      return;
    }
    columnIndex.set(name, index);
  });
  for (const name of duplicateHeaders) {
    headerIssues.push(
      issue(
        1,
        name,
        "duplicate_header",
        "error",
        `The column "${name}" appears more than once.`,
        name,
        "Keep one column per field.",
      ),
    );
  }

  const usedIndexes = new Map<number, string>();
  for (const column of spec.columns) {
    const source = normalizeHeader(mapping?.[column.name] ?? column.name);
    sourceNames.set(column.name, source);
    const index = columnIndex.get(source);
    if (index === undefined) {
      if (column.required) {
        headerIssues.push(
          issue(
            1,
            column.name,
            "missing_column",
            "error",
            `The required column "${column.name}" is missing.`,
            null,
            `Add a "${column.name}" column. Download the template to see the exact headers.`,
          ),
        );
      }
      continue;
    }
    const previous = usedIndexes.get(index);
    if (previous) {
      headerIssues.push(
        issue(
          1,
          column.name,
          "duplicate_mapping",
          "error",
          `Columns "${previous}" and "${column.name}" both map to "${source}".`,
          source,
          null,
        ),
      );
      continue;
    }
    usedIndexes.set(index, column.name);
  }

  const expected = new Set(sourceNames.values());
  normalizedHeader.forEach((name, index) => {
    if (!name || index >= header.length) return;
    if (!expected.has(name)) {
      headerIssues.push(
        issue(
          1,
          name,
          "unknown_column",
          "warning",
          `The column "${header[index]}" is not part of the ${spec.label.toLowerCase()} import and will be ignored.`,
          header[index] ?? null,
          null,
        ),
      );
    }
  });

  const hasVersionColumn = headerIssues.every(
    (headerIssue) =>
      !(headerIssue.column === "schema_version" && headerIssue.code === "missing_column"),
  );
  const rows: AlignedRow[] = [];
  let schemaVersion: number | null = null;

  for (const record of records.slice(1)) {
    if (record.values.every((cell) => cell.trim() === "")) continue;
    const values: Record<string, string> = {};
    for (const column of spec.columns) {
      const source = sourceNames.get(column.name) ?? column.name;
      const index = columnIndex.get(source);
      values[column.name] = index === undefined ? "" : (record.values[index] ?? "");
    }
    if (record.values.length > header.length) {
      rowIssues.set(record.rowNumber, [
        issue(
          record.rowNumber,
          null,
          "too_many_columns",
          "error",
          `This row has ${record.values.length} columns but the header has ${header.length}.`,
          String(record.values.length),
          "Check for an unquoted comma.",
        ),
      ]);
    }
    if (schemaVersion === null) {
      const rawVersion = values.schema_version ?? "";
      const parsedVersion = /^\d+$/.test(rawVersion.trim()) ? Number(rawVersion.trim()) : null;
      if (parsedVersion !== null) schemaVersion = parsedVersion;
    }
    if (hasVersionColumn) {
      const rawVersion = (values.schema_version ?? "").trim();
      const list = rowIssues.get(record.rowNumber) ?? [];
      if (!/^\d+$/.test(rawVersion)) {
        list.push(
          issue(
            record.rowNumber,
            "schema_version",
            "invalid_schema_version",
            "error",
            "schema_version must be a whole number.",
            rawVersion || null,
            `Every row needs schema_version ${IMPORT_SCHEMA_VERSION}.`,
          ),
        );
      } else if (Number(rawVersion) !== IMPORT_SCHEMA_VERSION) {
        list.push(
          issue(
            record.rowNumber,
            "schema_version",
            "unsupported_schema_version",
            "error",
            `schema_version ${rawVersion} is not supported. This app reads version ${IMPORT_SCHEMA_VERSION}.`,
            rawVersion,
            "Re-export the file from this version of the app, or update the version.",
          ),
        );
      }
      if (list.length > 0) rowIssues.set(record.rowNumber, list);
    }
    rows.push({ rowNumber: record.rowNumber, values });
  }

  if (rows.length === 0 && !headerIssues.some((headerIssue) => headerIssue.severity === "error")) {
    headerIssues.push(
      issue(
        1,
        null,
        "empty_file",
        "error",
        "The file has a header but no data rows.",
        null,
        "Add at least one row, or use the template as a starting point.",
      ),
    );
  }

  return { kind, schemaVersion, header, rows, headerIssues, rowIssues };
}

/* -------------------------------------------------------------------------- */
/* Value coercion                                                             */
/* -------------------------------------------------------------------------- */

/** Remove the export-side formula guard from a text cell. */
function cleanText(value: string | undefined | null): string {
  const raw = (value ?? "").replace(/\r\n?/g, "\n");
  return (raw.startsWith("\t") && /^[=+\-@\t\r\n]/.test(raw.slice(1)) ? raw.slice(1) : raw).trim();
}

/**
 * Parse a decimal string into an integer scaled by `scale` (3 for milli, 2 for
 * centavos). String math only; scientific notation, separators and currency
 * symbols are rejected instead of guessed.
 */
export function parseScaled(
  value: string,
  scale: 2 | 3,
  options: { allowNegative?: boolean; max?: number } = {},
): number | null {
  const raw = value.trim();
  if (!raw) return null;
  if (!/^-?\d+(?:\.\d+)?$/.test(raw)) return null;
  const negative = raw.startsWith("-");
  if (negative && !options.allowNegative) return null;
  const unsigned = raw.replace(/^-/, "");
  let magnitude: number;
  if (unsigned.includes(".")) {
    // A decimal is read in whole units: "2.5" kg -> 2500 milli.
    const [wholePart, fractionPart = ""] = unsigned.split(".");
    if (fractionPart.length > scale) return null;
    const digits = `${wholePart}${fractionPart.padEnd(scale, "0")}`.replace(/^0+(?=\d)/, "");
    magnitude = Number(digits);
  } else {
    // A plain integer is already in the storage unit: "2500" milli, "4500" centavos.
    magnitude = Number(unsigned);
  }
  if (!Number.isSafeInteger(magnitude)) return null;
  const result = negative ? -magnitude : magnitude;
  if (options.max !== undefined && Math.abs(result) > options.max) return null;
  return result;
}

function parseWhole(value: string): number | null {
  const raw = value.trim();
  if (!/^\d+$/.test(raw)) return null;
  const parsed = Number(raw);
  return Number.isSafeInteger(parsed) ? parsed : null;
}

function parseBoolean(value: string): boolean | null {
  const raw = value.trim().toLowerCase();
  if (["1", "true", "yes", "y"].includes(raw)) return true;
  if (["0", "false", "no", "n"].includes(raw)) return false;
  return null;
}

function parseDateValue(value: string): string | null {
  const raw = value.trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(raw)) {
    const parsed = Date.parse(`${raw}T00:00:00.000Z`);
    return Number.isNaN(parsed) ? null : new Date(parsed).toISOString();
  }
  if (!raw.includes("T")) return null;
  const parsed = Date.parse(raw);
  return Number.isNaN(parsed) ? null : new Date(parsed).toISOString();
}

export function formatMilli(milli: number): string {
  const negative = milli < 0;
  const abs = Math.abs(milli);
  const whole = Math.trunc(abs / 1000);
  const fraction = abs % 1000;
  const body =
    fraction === 0
      ? String(whole)
      : `${whole}.${String(fraction).padStart(3, "0").replace(/0+$/, "")}`;
  return `${negative ? "-" : ""}${body}`;
}

/* -------------------------------------------------------------------------- */
/* Ledger context and planning                                                */
/* -------------------------------------------------------------------------- */

export interface ImportProductRef {
  id: string;
  sku: string;
  name: string;
  unit: Unit;
  defaultCostCentavos: number;
  barcode: string | null;
}

export interface ImportSupplierRef {
  id: string;
  name: string;
}

export interface ImportLotRef {
  id: string;
  productId: string;
  productSku: string;
  productName: string;
  unit: Unit;
  lotCode: string;
  stockMilli: number;
  unitCostCentavos: number;
}

export interface ImportContext {
  productsBySku: Map<string, ImportProductRef>;
  productsByBarcode: Map<string, ImportProductRef>;
  suppliersByName: Map<string, ImportSupplierRef>;
  lotsByKey: Map<string, ImportLotRef>;
  lotsById: Map<string, ImportLotRef>;
  movementKeys: Set<string>;
  movementSignatures: Set<string>;
}

export interface ImportCounts {
  rows: number;
  valid: number;
  warnings: number;
  errors: number;
}

export interface ImportActions {
  create: number;
  update: number;
  skip: number;
}

export interface PlannedProduct {
  productId: string | null;
  sku: string;
  barcode: string | null;
  name: string;
  category: string;
  unit: Unit;
  reorderPointMilli: number;
  shelfLifeDays: number;
  defaultCostCentavos: number;
  isActive: boolean;
}

export interface PlannedSupplier {
  supplierId: string | null;
  name: string;
  contactName: string | null;
  phone: string | null;
  notes: string | null;
  isActive: boolean;
}

export interface PlannedOpeningStock {
  productId: string;
  productSku: string;
  productName: string;
  unit: Unit;
  lotId: string;
  lotCode: string;
  receivedAt: string;
  expiresAt: string | null;
  quantityMilli: number;
  unitCostCentavos: number;
  supplierId: string | null;
  supplierName: string | null;
  note: string | null;
}

export interface PlannedMovement {
  type: MovementType;
  productId: string;
  productSku: string;
  productName: string;
  unit: Unit;
  lotId: string;
  lotCode: string;
  occurredAt: string;
  quantityMilli: number;
  unitCostCentavos: number | null;
  reason: string | null;
  note: string | null;
  reference: string | null;
  idempotencyKey: string;
}

export interface ImportPlanRow {
  rowNumber: number;
  action: "create" | "update" | "skip" | "error";
  summary: string;
  issues: ImportIssue[];
  data: PlannedProduct | PlannedSupplier | PlannedOpeningStock | PlannedMovement | null;
}

export interface ImportPreviewRow {
  row: number;
  action: ImportPlanRow["action"];
  summary: string;
}

export interface ImportPlanResult {
  kind: ImportKind;
  schemaVersion: number | null;
  counts: ImportCounts;
  actions: ImportActions;
  issues: ImportIssue[];
  headerIssues: ImportIssue[];
  rows: ImportPlanRow[];
  preview: ImportPreviewRow[];
  blocking: boolean;
}

function hasError(issues: ImportIssue[]): boolean {
  return issues.some((entry) => entry.severity === "error");
}

function addIssue(
  issues: ImportIssue[],
  row: number,
  column: string | null,
  code: string,
  message: string,
  rawValue: string | null = null,
  suggestion: string | null = null,
  severity: "error" | "warning" = "error",
): void {
  issues.push(issue(row, column, code, severity, message, rawValue, suggestion));
}

function requiredText(
  row: AlignedRow,
  column: string,
  label: string,
  issues: ImportIssue[],
): string | null {
  const value = cleanText(row.values[column]);
  if (!value) {
    addIssue(issues, row.rowNumber, column, "required", `${label} is required.`, null, null);
    return null;
  }
  return value;
}

function optionalText(row: AlignedRow, column: string): string | null {
  const value = cleanText(row.values[column]);
  return value || null;
}

function planProduct(
  row: AlignedRow,
  ctx: ImportContext,
  seen: Map<string, number>,
): ImportPlanRow {
  const issues: ImportIssue[] = [];
  const sku = requiredText(row, "sku", "SKU", issues);
  const name = requiredText(row, "name", "Name", issues);
  const category = requiredText(row, "category", "Category", issues);
  const unitRaw = requiredText(row, "unit", "Unit", issues);
  const barcode = optionalText(row, "barcode");
  const reorderPointMilli = cleanText(row.values.reorder_point_milli)
    ? parseScaled(row.values.reorder_point_milli, 3)
    : 0;
  const shelfLifeDays = cleanText(row.values.shelf_life_days)
    ? parseWhole(row.values.shelf_life_days)
    : 7;
  const defaultCostCentavos = cleanText(row.values.default_cost_centavos)
    ? parseScaled(row.values.default_cost_centavos, 2)
    : 0;
  const isActive = cleanText(row.values.is_active) ? parseBoolean(row.values.is_active) : true;

  if (reorderPointMilli === null || reorderPointMilli < 0) {
    addIssue(
      issues,
      row.rowNumber,
      "reorder_point_milli",
      "invalid_number",
      "The reorder point must be a non-negative quantity with at most 3 decimals.",
      row.values.reorder_point_milli ?? null,
      "Use milli (2000) or decimal units (2.5).",
    );
  }
  if (shelfLifeDays === null) {
    addIssue(
      issues,
      row.rowNumber,
      "shelf_life_days",
      "invalid_number",
      "Shelf life must be a whole number of days.",
      row.values.shelf_life_days ?? null,
      null,
    );
  } else if (shelfLifeDays < 0 || shelfLifeDays > 3650) {
    addIssue(
      issues,
      row.rowNumber,
      "shelf_life_days",
      "invalid_number",
      "Shelf life must be between 0 and 3650 days.",
      row.values.shelf_life_days ?? null,
      null,
    );
  }
  if (defaultCostCentavos === null || defaultCostCentavos < 0) {
    addIssue(
      issues,
      row.rowNumber,
      "default_cost_centavos",
      "invalid_number",
      "The default cost must be a non-negative amount with at most 2 decimals.",
      row.values.default_cost_centavos ?? null,
      "Use centavos (4500) or decimal pesos (45.00).",
    );
  }
  if (isActive === null) {
    addIssue(
      issues,
      row.rowNumber,
      "is_active",
      "invalid_boolean",
      "is_active must be 1/0, true/false, or yes/no.",
      row.values.is_active ?? null,
      null,
    );
  }
  let unit: Unit | null = null;
  if (unitRaw) {
    const normalized = unitRaw.toLowerCase();
    if (!(UNITS as readonly string[]).includes(normalized)) {
      addIssue(
        issues,
        row.rowNumber,
        "unit",
        "invalid_unit",
        `"${unitRaw}" is not a unit. Use ${UNITS.join(", ")}.`,
        unitRaw,
        null,
      );
    } else {
      unit = normalized as Unit;
    }
  }

  const skuKey = sku?.toLowerCase() ?? "";
  if (skuKey) {
    const previous = seen.get(skuKey);
    if (previous) {
      addIssue(
        issues,
        row.rowNumber,
        "sku",
        "duplicate_sku",
        `SKU "${sku}" already appears on row ${previous}.`,
        sku,
        "Keep one row per SKU.",
      );
    } else {
      seen.set(skuKey, row.rowNumber);
    }
  }
  const existing = skuKey ? ctx.productsBySku.get(skuKey) : undefined;
  if (existing) {
    addIssue(
      issues,
      row.rowNumber,
      "sku",
      "existing_sku",
      `SKU "${sku}" already exists; this row will update that product.`,
      sku,
      null,
      "warning",
    );
  }
  if (barcode) {
    const barcodeKey = barcode.toLowerCase();
    const owner = ctx.productsByBarcode.get(barcodeKey);
    if (owner && owner.sku.toLowerCase() !== skuKey) {
      addIssue(
        issues,
        row.rowNumber,
        "barcode",
        "barcode_conflict",
        `Barcode "${barcode}" belongs to SKU ${owner.sku}.`,
        barcode,
        "Remove the barcode or use the product that already owns it.",
      );
    }
  }

  const action = hasError(issues) ? "error" : existing ? "update" : "create";
  const data =
    sku &&
    name &&
    category &&
    unit &&
    reorderPointMilli !== null &&
    shelfLifeDays !== null &&
    defaultCostCentavos !== null &&
    isActive !== null &&
    !hasError(issues)
      ? {
          productId: existing?.id ?? null,
          sku,
          barcode,
          name,
          category,
          unit,
          reorderPointMilli,
          shelfLifeDays,
          defaultCostCentavos,
          isActive,
        }
      : null;

  return {
    rowNumber: row.rowNumber,
    action,
    summary: name && sku ? `${name} · ${sku}` : `Row ${row.rowNumber}`,
    issues,
    data,
  };
}

function planSupplier(
  row: AlignedRow,
  ctx: ImportContext,
  seen: Map<string, number>,
): ImportPlanRow {
  const issues: ImportIssue[] = [];
  const name = requiredText(row, "name", "Supplier name", issues);
  const contactName = optionalText(row, "contact_name");
  const phone = optionalText(row, "phone");
  const notes = optionalText(row, "notes");
  const isActive = cleanText(row.values.is_active) ? parseBoolean(row.values.is_active) : true;
  if (isActive === null) {
    addIssue(
      issues,
      row.rowNumber,
      "is_active",
      "invalid_boolean",
      "is_active must be 1/0, true/false, or yes/no.",
      row.values.is_active ?? null,
      null,
    );
  }
  const nameKey = name?.toLowerCase() ?? "";
  if (nameKey) {
    const previous = seen.get(nameKey);
    if (previous) {
      addIssue(
        issues,
        row.rowNumber,
        "name",
        "duplicate_supplier",
        `Supplier "${name}" already appears on row ${previous}.`,
        name,
        "Keep one row per supplier.",
      );
    } else {
      seen.set(nameKey, row.rowNumber);
    }
  }
  const existing = nameKey ? ctx.suppliersByName.get(nameKey) : undefined;
  if (existing) {
    addIssue(
      issues,
      row.rowNumber,
      "name",
      "existing_supplier",
      `Supplier "${name}" already exists; this row will update it.`,
      name,
      null,
      "warning",
    );
  }
  const action = hasError(issues) ? "error" : existing ? "update" : "create";
  const data =
    name && isActive !== null && !hasError(issues)
      ? {
          supplierId: existing?.id ?? null,
          name,
          contactName,
          phone,
          notes,
          isActive,
        }
      : null;
  return {
    rowNumber: row.rowNumber,
    action,
    summary: name ?? `Row ${row.rowNumber}`,
    issues,
    data,
  };
}

function planOpeningStock(
  row: AlignedRow,
  ctx: ImportContext,
  seenLots: Map<string, number>,
): ImportPlanRow {
  const issues: ImportIssue[] = [];
  const productSku = requiredText(row, "product_sku", "Product SKU", issues);
  const lotCode = requiredText(row, "lot_code", "Lot code", issues);
  const receivedRaw = requiredText(row, "received_at", "Received date", issues);
  const quantityRaw = requiredText(row, "quantity_milli", "Quantity", issues);
  const costRaw = requiredText(row, "unit_cost_centavos", "Unit cost", issues);
  const expiresRaw = cleanText(row.values.expires_at);
  const supplierName = optionalText(row, "supplier_name");
  const note = optionalText(row, "note");

  const product = productSku ? ctx.productsBySku.get(productSku.toLowerCase()) : undefined;
  if (productSku && !product) {
    addIssue(
      issues,
      row.rowNumber,
      "product_sku",
      "unknown_sku",
      `No product has SKU "${productSku}".`,
      productSku,
      "Import products first, or correct the SKU.",
    );
  }
  const receivedAt = receivedRaw ? parseDateValue(receivedRaw) : null;
  if (receivedRaw && !receivedAt) {
    addIssue(
      issues,
      row.rowNumber,
      "received_at",
      "invalid_date",
      "The received date must be YYYY-MM-DD or an ISO date-time.",
      receivedRaw,
      "Example: 2026-12-13",
    );
  }
  const expiresAt = expiresRaw ? parseDateValue(expiresRaw) : null;
  if (expiresRaw && !expiresAt) {
    addIssue(
      issues,
      row.rowNumber,
      "expires_at",
      "invalid_date",
      "The expiry date must be YYYY-MM-DD or an ISO date-time.",
      expiresRaw,
      "Example: 2026-12-16",
    );
  }
  if (receivedAt && expiresAt && expiresAt < receivedAt) {
    addIssue(
      issues,
      row.rowNumber,
      "expires_at",
      "expiry_before_received",
      "The expiry date is before the received date.",
      expiresRaw,
      null,
    );
  }
  const quantityMilli = quantityRaw ? parseScaled(quantityRaw, 3, { allowNegative: true }) : null;
  if (quantityRaw && (quantityMilli === null || quantityMilli <= 0)) {
    addIssue(
      issues,
      row.rowNumber,
      "quantity_milli",
      "quantity_not_positive",
      "Opening stock must be a positive quantity with at most 3 decimals.",
      quantityRaw,
      "Use milli (2500) or decimal units (2.5).",
    );
  }
  const unitCostCentavos = costRaw ? parseScaled(costRaw, 2) : null;
  if (costRaw && (unitCostCentavos === null || unitCostCentavos < 0)) {
    addIssue(
      issues,
      row.rowNumber,
      "unit_cost_centavos",
      "invalid_cost",
      "The unit cost must be a non-negative amount with at most 2 decimals.",
      costRaw,
      "Use centavos (4500) or decimal pesos (45.00).",
    );
  }
  if (supplierName) {
    const supplier = ctx.suppliersByName.get(supplierName.toLowerCase());
    if (!supplier) {
      addIssue(
        issues,
        row.rowNumber,
        "supplier_name",
        "unknown_supplier",
        `No supplier named "${supplierName}".`,
        supplierName,
        "Import suppliers first, or leave the column empty.",
      );
    }
  }

  let lotId: string | null = null;
  if (product && lotCode) {
    const lotKey = `${productSku?.toLowerCase() ?? ""}\u0000${lotCode.toLowerCase()}`;
    const previous = seenLots.get(lotKey);
    if (previous) {
      addIssue(
        issues,
        row.rowNumber,
        "lot_code",
        "duplicate_lot",
        `Lot "${lotCode}" for ${product.sku} already appears on row ${previous}.`,
        lotCode,
        "Opening stock must create each lot once.",
      );
    } else {
      seenLots.set(lotKey, row.rowNumber);
    }
    if (ctx.lotsByKey.has(lotKey)) {
      addIssue(
        issues,
        row.rowNumber,
        "lot_code",
        "lot_exists",
        `Lot "${lotCode}" already exists for ${product.sku}.`,
        lotCode,
        "Opening stock cannot be applied twice. Use a movements row to add to an existing lot.",
      );
    }
    lotId = randomUUID();
  }

  const action = hasError(issues) ? "error" : "create";
  const data =
    product &&
    lotCode &&
    lotId &&
    receivedAt &&
    quantityMilli !== null &&
    quantityMilli > 0 &&
    unitCostCentavos !== null &&
    !hasError(issues)
      ? {
          productId: product.id,
          productSku: product.sku,
          productName: product.name,
          unit: product.unit,
          lotId,
          lotCode,
          receivedAt,
          expiresAt,
          quantityMilli,
          unitCostCentavos,
          supplierId: supplierName
            ? (ctx.suppliersByName.get(supplierName.toLowerCase())?.id ?? null)
            : null,
          supplierName,
          note,
        }
      : null;

  return {
    rowNumber: row.rowNumber,
    action,
    summary:
      product && lotCode
        ? `${product.name} / ${lotCode}${quantityMilli !== null ? ` / ${formatMilli(quantityMilli)} ${product.unit}` : ""}`
        : `Row ${row.rowNumber}`,
    issues,
    data,
  };
}

function planMovement(
  row: AlignedRow,
  ctx: ImportContext,
  seenKeys: Map<string, number>,
  jobId: string,
): ImportPlanRow {
  const issues: ImportIssue[] = [];
  const occurredRaw = requiredText(row, "occurred_at", "Occurred at", issues);
  const typeRaw = requiredText(row, "type", "Movement type", issues);
  const productSku = requiredText(row, "product_sku", "Product SKU", issues);
  const lotCode = requiredText(row, "lot_code", "Lot code", issues);
  const quantityRaw = requiredText(row, "quantity_milli", "Quantity", issues);
  const reason = optionalText(row, "reason");
  const note = optionalText(row, "note");
  const reference = optionalText(row, "reference");
  const costRaw = cleanText(row.values.unit_cost_centavos);

  const type =
    typeRaw && (MOVEMENT_TYPES as readonly string[]).includes(typeRaw.toLowerCase())
      ? (typeRaw.toLowerCase() as MovementType)
      : null;
  if (typeRaw && !type) {
    addIssue(
      issues,
      row.rowNumber,
      "type",
      "invalid_type",
      `"${typeRaw}" is not a movement type. Use ${MOVEMENT_TYPES.join(", ")}.`,
      typeRaw,
      null,
    );
  }
  const occurredAt = occurredRaw ? parseDateValue(occurredRaw) : null;
  if (occurredRaw && !occurredAt) {
    addIssue(
      issues,
      row.rowNumber,
      "occurred_at",
      "invalid_date",
      "The date must be YYYY-MM-DD or an ISO date-time.",
      occurredRaw,
      "Example: 2026-12-13T08:42:00+08:00",
    );
  }
  const product = productSku ? ctx.productsBySku.get(productSku.toLowerCase()) : undefined;
  if (productSku && !product) {
    addIssue(
      issues,
      row.rowNumber,
      "product_sku",
      "unknown_sku",
      `No product has SKU "${productSku}".`,
      productSku,
      "Import products first, or correct the SKU.",
    );
  }
  const lot =
    product && lotCode
      ? ctx.lotsByKey.get(`${productSku?.toLowerCase() ?? ""}\u0000${lotCode.toLowerCase()}`)
      : undefined;
  if (product && lotCode && !lot) {
    addIssue(
      issues,
      row.rowNumber,
      "lot_code",
      "unknown_lot",
      `No lot "${lotCode}" exists for ${product.sku}.`,
      lotCode,
      "Import the lot through opening stock, or receive the lot first.",
    );
  }
  const quantityMilli = quantityRaw ? parseScaled(quantityRaw, 3, { allowNegative: true }) : null;
  if (quantityRaw && quantityMilli === null) {
    addIssue(
      issues,
      row.rowNumber,
      "quantity_milli",
      "invalid_number",
      "Quantity must be a signed number with at most 3 decimals.",
      quantityRaw,
      "Use -500 for an issue, or 2500 for a receive.",
    );
  } else if (quantityMilli === 0) {
    addIssue(
      issues,
      row.rowNumber,
      "quantity_milli",
      "zero_quantity",
      "Quantity cannot be zero.",
      quantityRaw,
      null,
    );
  } else if (quantityMilli !== null && type) {
    if ((type === "receive" || type === "return") && quantityMilli < 0) {
      addIssue(
        issues,
        row.rowNumber,
        "quantity_milli",
        "invalid_sign",
        `${type} quantities must be positive.`,
        quantityRaw,
        `Use ${Math.abs(quantityMilli)}.`,
      );
    }
    if ((type === "issue" || type === "waste") && quantityMilli > 0) {
      addIssue(
        issues,
        row.rowNumber,
        "quantity_milli",
        "invalid_sign",
        `${type} quantities must be negative.`,
        quantityRaw,
        `Use -${quantityMilli}.`,
      );
    }
  }
  if ((type === "waste" || type === "adjust") && !reason) {
    addIssue(
      issues,
      row.rowNumber,
      "reason",
      "reason_required",
      `A reason is required for ${type}.`,
      null,
      "Example: Wilting / trim",
    );
  }

  let unitCostCentavos: number | null = null;
  if (costRaw) {
    const parsedCost = parseScaled(costRaw, 2);
    if (parsedCost === null || parsedCost < 0) {
      addIssue(
        issues,
        row.rowNumber,
        "unit_cost_centavos",
        "invalid_cost",
        "The unit cost must be a non-negative amount with at most 2 decimals.",
        costRaw,
        null,
      );
    } else if (type !== "receive" && !(type === "adjust" && (quantityMilli ?? 0) > 0)) {
      addIssue(
        issues,
        row.rowNumber,
        "unit_cost_centavos",
        "ignored_unit_cost",
        "Unit cost is only used for a receive or an inbound adjust; this value will be ignored.",
        costRaw,
        null,
        "warning",
      );
    } else {
      unitCostCentavos = parsedCost;
    }
  }
  if (!costRaw && type === "receive" && lot) {
    unitCostCentavos = lot.unitCostCentavos;
  }

  const providedKey = cleanText(row.values.idempotency_key);
  const idempotencyKey = providedKey || `import:${jobId}:${row.rowNumber}`;
  if (idempotencyKey.length > 200) {
    addIssue(
      issues,
      row.rowNumber,
      "idempotency_key",
      "idempotency_key_too_long",
      "The idempotency key must be 200 characters or fewer.",
      providedKey,
      null,
    );
  }
  const key = idempotencyKey.toLowerCase();
  if (providedKey) {
    const previous = seenKeys.get(key);
    if (previous) {
      addIssue(
        issues,
        row.rowNumber,
        "idempotency_key",
        "duplicate_idempotency_key",
        `This idempotency key already appears on row ${previous}.`,
        providedKey,
        "Every movement row needs its own key.",
      );
    } else {
      seenKeys.set(key, row.rowNumber);
    }
  }
  const alreadyStored = ctx.movementKeys.has(idempotencyKey);
  if (alreadyStored) {
    addIssue(
      issues,
      row.rowNumber,
      "idempotency_key",
      "duplicate_movement",
      "A movement with this idempotency key already exists; this row will be skipped.",
      providedKey || idempotencyKey,
      null,
      "warning",
    );
  }
  if (!alreadyStored && occurredAt && product && lot && quantityMilli !== null) {
    const signature = `${product.sku.toLowerCase()}|${lot.lotCode.toLowerCase()}|${occurredAt}|${type}|${quantityMilli}`;
    if (ctx.movementSignatures.has(signature)) {
      addIssue(
        issues,
        row.rowNumber,
        null,
        "possible_duplicate",
        "A movement with the same lot, time, type and quantity already exists. Check before applying.",
        null,
        null,
        "warning",
      );
    }
  }

  const action = hasError(issues) ? "error" : alreadyStored ? "skip" : "create";
  const data =
    action !== "error" &&
    type &&
    occurredAt &&
    product &&
    lot &&
    quantityMilli !== null &&
    !hasError(issues)
      ? {
          type,
          productId: product.id,
          productSku: product.sku,
          productName: product.name,
          unit: product.unit,
          lotId: lot.id,
          lotCode: lot.lotCode,
          occurredAt,
          quantityMilli,
          unitCostCentavos,
          reason,
          note,
          reference,
          idempotencyKey,
        }
      : null;

  return {
    rowNumber: row.rowNumber,
    action,
    summary:
      type && product && lot && quantityMilli !== null
        ? `${type} · ${product.name} · ${lot.lotCode} · ${formatMilli(quantityMilli)} ${product.unit}`
        : `Row ${row.rowNumber}`,
    issues,
    data,
  };
}

/**
 * Simulate movements in occurred-at order against the current lot balance.
 * The current stock is treated as available from the start, which matches the
 * database trigger's total-stock check; import rows are ordered so a receive
 * earlier in the file can fund a later issue.
 */
function simulateMovements(rows: ImportPlanRow[], ctx: ImportContext): void {
  const balances = new Map<string, number>();
  for (const [lotId, lot] of ctx.lotsById) balances.set(lotId, lot.stockMilli);
  const ordered = rows
    .filter((row) => row.action !== "error" && row.action !== "skip" && row.data)
    .filter((row) => (row.data as PlannedMovement).type !== undefined)
    .sort((a, b) => {
      const left = a.data as PlannedMovement;
      const right = b.data as PlannedMovement;
      const byTime = left.occurredAt.localeCompare(right.occurredAt);
      return byTime !== 0 ? byTime : a.rowNumber - b.rowNumber;
    });

  for (const row of ordered) {
    const movement = row.data as PlannedMovement;
    const current = balances.get(movement.lotId) ?? 0;
    const next = current + movement.quantityMilli;
    if (movement.quantityMilli < 0 && next < 0) {
      addIssue(
        row.issues,
        row.rowNumber,
        "quantity_milli",
        "insufficient_stock",
        `Lot ${movement.lotCode} has ${formatMilli(current)} ${movement.unit} at this point; this row needs ${formatMilli(Math.abs(movement.quantityMilli))} ${movement.unit}. The running balance would be ${formatMilli(next)} ${movement.unit}.`,
        String(movement.quantityMilli),
        "Reduce the quantity, receive stock first, or split the movement across lots.",
      );
      row.action = "error";
      row.data = null;
      continue;
    }
    balances.set(movement.lotId, next);
  }
}

function summarize(rows: ImportPlanRow[]): ImportCounts {
  const errorRows = rows.filter((row) => hasError(row.issues)).length;
  const warningRows = rows.filter(
    (row) => !hasError(row.issues) && row.issues.some((entry) => entry.severity === "warning"),
  ).length;
  return {
    rows: rows.length,
    valid: rows.length - errorRows,
    warnings: warningRows,
    errors: errorRows,
  };
}

function summarizeActions(rows: ImportPlanRow[]): ImportActions {
  const actions: ImportActions = { create: 0, update: 0, skip: 0 };
  for (const row of rows) {
    if (hasError(row.issues)) continue;
    if (row.action === "create") actions.create += 1;
    if (row.action === "update") actions.update += 1;
    if (row.action === "skip") actions.skip += 1;
  }
  return actions;
}

export function planImport(
  aligned: AlignedImport,
  ctx: ImportContext,
  options: { jobId: string },
): ImportPlanResult {
  const headerErrors = aligned.headerIssues.some((entry) => entry.severity === "error");
  const seen = new Map<string, number>();
  const seenBarcodes = new Map<string, number>();
  const seenLots = new Map<string, number>();
  const seenKeys = new Map<string, number>();
  const rows: ImportPlanRow[] = [];

  for (const row of aligned.rows) {
    const rowIssues = aligned.rowIssues.get(row.rowNumber) ?? [];
    if (headerErrors) {
      rows.push({
        rowNumber: row.rowNumber,
        action: "error",
        summary: "Fix the header first",
        issues: rowIssues,
        data: null,
      });
      continue;
    }
    if (hasError(rowIssues)) {
      rows.push({
        rowNumber: row.rowNumber,
        action: "error",
        summary: `Row ${row.rowNumber}`,
        issues: rowIssues,
        data: null,
      });
      continue;
    }
    let planned: ImportPlanRow;
    if (aligned.kind === "products") {
      planned = planProduct(row, ctx, seen);
      const barcode = planned.data ? (planned.data as PlannedProduct).barcode : null;
      if (barcode) {
        const key = barcode.toLowerCase();
        const previous = seenBarcodes.get(key);
        if (previous) {
          addIssue(
            planned.issues,
            row.rowNumber,
            "barcode",
            "duplicate_barcode",
            `Barcode "${barcode}" already appears on row ${previous}.`,
            barcode,
            "Keep one row per barcode.",
          );
          planned.action = "error";
          planned.data = null;
        } else {
          seenBarcodes.set(key, row.rowNumber);
        }
      }
    } else if (aligned.kind === "suppliers") {
      planned = planSupplier(row, ctx, seen);
    } else if (aligned.kind === "opening_stock") {
      planned = planOpeningStock(row, ctx, seenLots);
    } else {
      planned = planMovement(row, ctx, seenKeys, options.jobId);
    }
    planned.issues = [...rowIssues, ...planned.issues];
    rows.push(planned);
  }

  if (aligned.kind === "movements" && !headerErrors) simulateMovements(rows, ctx);

  const issues = [...aligned.headerIssues, ...rows.flatMap((row) => row.issues)];
  const counts: ImportCounts = headerErrors
    ? { rows: rows.length, valid: 0, warnings: 0, errors: rows.length }
    : summarize(rows);
  const actions = summarizeActions(rows);
  const preview = rows.slice(0, MAX_PREVIEW_ROWS).map((row) => ({
    row: row.rowNumber,
    action: row.action,
    summary: row.summary,
  }));

  return {
    kind: aligned.kind,
    schemaVersion: aligned.schemaVersion,
    counts,
    actions,
    issues,
    headerIssues: aligned.headerIssues,
    rows,
    preview,
    blocking: headerErrors || rows.some((row) => hasError(row.issues)),
  };
}

/* -------------------------------------------------------------------------- */
/* Ledger context                                                             */
/* -------------------------------------------------------------------------- */

function collectMovementKeys(aligned: AlignedImport): string[] {
  if (aligned.kind !== "movements") return [];
  const keys = new Set<string>();
  for (const row of aligned.rows) {
    const key = cleanText(row.values.idempotency_key);
    if (key) keys.add(key);
  }
  return [...keys];
}

function movementRange(aligned: AlignedImport): { from: string; to: string } | null {
  if (aligned.kind !== "movements") return null;
  let from: string | null = null;
  let to: string | null = null;
  for (const row of aligned.rows) {
    const value = parseDateValue(row.values.occurred_at ?? "");
    if (!value) continue;
    if (!from || value < from) from = value;
    if (!to || value > to) to = value;
  }
  return from && to ? { from, to } : null;
}

export function emptyImportContext(): ImportContext {
  return {
    productsBySku: new Map(),
    productsByBarcode: new Map(),
    suppliersByName: new Map(),
    lotsByKey: new Map(),
    lotsById: new Map(),
    movementKeys: new Set(),
    movementSignatures: new Set(),
  };
}

export async function loadImportContext(
  db: SqlExecutor,
  orgId: string,
  aligned: AlignedImport,
): Promise<ImportContext> {
  const context = emptyImportContext();

  const products = await db.query<{
    id: string;
    sku: string;
    name: string;
    unit: string;
    default_cost_centavos: number;
    barcode: string | null;
  }>("SELECT id, sku, name, unit, default_cost_centavos, barcode FROM products WHERE org_id = $1", [
    orgId,
  ]);
  for (const row of products) {
    const ref: ImportProductRef = {
      id: String(row.id),
      sku: String(row.sku),
      name: String(row.name),
      unit: String(row.unit) as Unit,
      defaultCostCentavos: int(row.default_cost_centavos),
      barcode: text(row.barcode),
    };
    context.productsBySku.set(ref.sku.toLowerCase(), ref);
    if (ref.barcode) context.productsByBarcode.set(ref.barcode.toLowerCase(), ref);
  }

  const suppliers = await db.query<{ id: string; name: string }>(
    "SELECT id, name FROM suppliers WHERE org_id = $1",
    [orgId],
  );
  for (const row of suppliers) {
    const ref: ImportSupplierRef = { id: String(row.id), name: String(row.name) };
    context.suppliersByName.set(ref.name.toLowerCase(), ref);
  }

  const lots = await db.query<{
    lot_id: string;
    product_id: string;
    lot_code: string;
    stock_milli: number;
    unit_cost_centavos: number;
    sku: string;
    name: string;
    unit: string;
  }>(
    `SELECT v.lot_id, v.product_id, v.lot_code, v.stock_milli, v.unit_cost_centavos,
            p.sku, p.name, p.unit
     FROM v_lot_stock v
     JOIN products p ON p.id = v.product_id AND p.org_id = v.org_id
     WHERE v.org_id = $1`,
    [orgId],
  );
  for (const row of lots) {
    const ref: ImportLotRef = {
      id: String(row.lot_id),
      productId: String(row.product_id),
      productSku: String(row.sku),
      productName: String(row.name),
      unit: String(row.unit) as Unit,
      lotCode: String(row.lot_code),
      stockMilli: int(row.stock_milli),
      unitCostCentavos: int(row.unit_cost_centavos),
    };
    context.lotsByKey.set(`${ref.productSku.toLowerCase()}\u0000${ref.lotCode.toLowerCase()}`, ref);
    context.lotsById.set(ref.id, ref);
  }

  const keys = collectMovementKeys(aligned);
  if (keys.length > 0) {
    const rows = await db.query<{ idempotency_key: string }>(
      "SELECT idempotency_key FROM movements WHERE org_id = $1 AND idempotency_key = ANY($2::text[])",
      [orgId, keys],
    );
    for (const row of rows) context.movementKeys.add(String(row.idempotency_key));
  }

  const range = movementRange(aligned);
  if (range) {
    const rows = await db.query<{
      sku: string;
      lot_code: string;
      occurred_at: string;
      type: string;
      quantity_milli: number;
    }>(
      `SELECT p.sku, l.lot_code, m.occurred_at, m.type, m.quantity_milli
       FROM movements m
       JOIN products p ON p.id = m.product_id AND p.org_id = m.org_id
       JOIN lots l ON l.id = m.lot_id AND l.org_id = m.org_id
       WHERE m.org_id = $1 AND m.occurred_at >= $2 AND m.occurred_at <= $3`,
      [orgId, range.from, range.to],
    );
    for (const row of rows) {
      context.movementSignatures.add(
        `${String(row.sku).toLowerCase()}|${String(row.lot_code).toLowerCase()}|${row.occurred_at}|${row.type}|${int(row.quantity_milli)}`,
      );
    }
  }

  return context;
}

/* -------------------------------------------------------------------------- */
/* Job storage                                                                */
/* -------------------------------------------------------------------------- */

export interface ImportJobRow {
  id: string;
  org_id: string;
  kind: ImportKind;
  status: "pending" | "preview_ready" | "preview_failed" | "applied" | "failed";
  mode: "create_only" | "upsert";
  file_name: string | null;
  file_sha256: string | null;
  schema_version: number | null;
  row_count: number;
  valid_count: number;
  warning_count: number;
  error_count: number;
  idempotency_key: string | null;
  mapping_json: string | null;
  result_json: string | null;
  created_by: string;
  created_at: string;
  started_at: string | null;
  finished_at: string | null;
}

export interface ImportResultBody {
  schemaVersion: number | null;
  counts: ImportCounts;
  actions: ImportActions;
  headerIssues: ImportIssue[];
  preview: ImportPreviewRow[];
  issuesTruncated: boolean;
  applied: {
    rows: number;
    created: number;
    updated: number;
    skipped: number;
    products: number;
    suppliers: number;
    lots: number;
    movements: number;
  } | null;
}

export interface ImportJob {
  id: string;
  orgId: string;
  kind: ImportKind;
  status: ImportJobRow["status"];
  mode: ImportJobRow["mode"];
  fileName: string | null;
  fileSha256: string | null;
  schemaVersion: number | null;
  counts: ImportCounts;
  idempotencyKey: string | null;
  createdBy: string;
  createdAt: string;
  startedAt: string | null;
  finishedAt: string | null;
  result: ImportResultBody | null;
  issues: ImportIssue[];
  issuesTruncated: boolean;
}

function parseJson<T>(value: string | null): T | null {
  if (!value) return null;
  try {
    return JSON.parse(value) as T;
  } catch {
    return null;
  }
}

function mapJob(row: ImportJobRow, issues: ImportIssue[], issuesTruncated: boolean): ImportJob {
  const result = parseJson<ImportResultBody>(row.result_json);
  return {
    id: row.id,
    orgId: row.org_id,
    kind: row.kind,
    status: row.status,
    mode: row.mode,
    fileName: text(row.file_name),
    fileSha256: text(row.file_sha256),
    schemaVersion: row.schema_version === null ? null : int(row.schema_version),
    counts: result?.counts ?? {
      rows: int(row.row_count),
      valid: int(row.valid_count),
      warnings: int(row.warning_count),
      errors: int(row.error_count),
    },
    idempotencyKey: text(row.idempotency_key),
    createdBy: row.created_by,
    createdAt: row.created_at,
    startedAt: text(row.started_at),
    finishedAt: text(row.finished_at),
    result,
    issues,
    issuesTruncated,
  };
}

interface ImportJobErrorRow {
  row_number: number;
  column_name: string | null;
  code: string;
  severity: "error" | "warning";
  message: string;
  raw_value: string | null;
  suggestion: string | null;
}

function mapIssue(row: ImportJobErrorRow): ImportIssue {
  return {
    row: int(row.row_number),
    column: text(row.column_name),
    code: row.code,
    severity: row.severity,
    message: row.message,
    rawValue: text(row.raw_value),
    suggestion: text(row.suggestion),
  };
}

async function readIssues(db: SqlExecutor, jobId: string): Promise<ImportIssue[]> {
  const rows = await db.query<ImportJobErrorRow>(
    `SELECT row_number, column_name, code, severity, message, raw_value, suggestion
     FROM import_job_errors
     WHERE job_id = $1
     ORDER BY row_number, CASE severity WHEN 'error' THEN 0 ELSE 1 END, column_name`,
    [jobId],
  );
  return rows.map(mapIssue);
}

/** The pool-backed executor, so the read-only helpers share one shape. */
const poolExecutor: SqlExecutor = {
  async query<T extends object = Record<string, unknown>>(sql: string, params: unknown[] = []) {
    return query<T>(sql, params);
  },
};

async function storeIssues(
  db: SqlExecutor,
  orgId: string,
  jobId: string,
  issues: ImportIssue[],
): Promise<void> {
  const stored = issues.slice(0, MAX_STORED_ISSUES);
  const at = nowIso();
  for (let offset = 0; offset < stored.length; offset += 100) {
    const chunk = stored.slice(offset, offset + 100);
    const params = paramList();
    const tuples = chunk.map((entry) => {
      const values = [
        randomUUID(),
        jobId,
        orgId,
        entry.row,
        entry.column,
        entry.code,
        entry.severity,
        entry.message,
        entry.rawValue,
        entry.suggestion,
        at,
      ];
      return `(${values.map((value) => params.add(value)).join(", ")})`;
    });
    await db.query(
      `INSERT INTO import_job_errors
       (id, job_id, org_id, row_number, column_name, code, severity, message, raw_value, suggestion, created_at)
       VALUES ${tuples.join(", ")}`,
      params.values,
    );
  }
}

function resultBody(
  plan: ImportPlanResult,
  applied: ImportResultBody["applied"],
): ImportResultBody {
  return {
    schemaVersion: plan.schemaVersion,
    counts: plan.counts,
    actions: plan.actions,
    headerIssues: plan.headerIssues,
    preview: plan.preview,
    issuesTruncated: plan.issues.length > MAX_STORED_ISSUES,
    applied,
  };
}

export interface ImportSource {
  kind: ImportKind;
  fileName?: string | null;
  sha256: string;
  byteLength: number;
  records: CsvRecord[];
  mapping?: Record<string, string> | null;
}

export interface ApplyImportInput extends ImportSource {
  idempotencyKey: string;
  createdBy: string;
}

export interface ApplyImportResult {
  job: ImportJob;
  replayed: boolean;
}

function assertImportSource(input: ImportSource): void {
  if (!isImportKind(input.kind)) {
    throw new AppError("invalid_input", "Unknown import kind");
  }
  if (input.byteLength > MAX_IMPORT_BYTES) {
    throw new AppError(
      "invalid_input",
      `The file is larger than ${Math.floor(MAX_IMPORT_BYTES / (1024 * 1024))} MB. Split it into smaller files.`,
    );
  }
  if (input.records.length - 1 > MAX_IMPORT_ROWS) {
    throw new AppError(
      "invalid_input",
      `The file has more than ${MAX_IMPORT_ROWS.toLocaleString("en-US")} rows. Split it into smaller files.`,
    );
  }
  if (!/^[0-9a-f]{64}$/.test(input.sha256)) {
    throw new AppError("invalid_input", "The file checksum is invalid");
  }
}

const JOB_COLUMNS = `id, org_id, kind, status, mode, file_name, file_sha256, schema_version,
  row_count, valid_count, warning_count, error_count, idempotency_key, mapping_json,
  result_json, created_by, created_at, started_at, finished_at`;

async function insertJob(
  db: SqlExecutor,
  input: {
    id: string;
    orgId: string;
    kind: ImportKind;
    status: ImportJobRow["status"];
    mode: ImportJobRow["mode"];
    fileName: string | null;
    sha256: string;
    schemaVersion: number | null;
    counts: ImportCounts;
    idempotencyKey: string | null;
    mapping: Record<string, string> | null;
    result: ImportResultBody;
    createdBy: string;
    createdAt: string;
  },
): Promise<void> {
  await db.query(
    `INSERT INTO import_jobs
     (id, org_id, kind, status, mode, file_name, file_sha256, schema_version,
      row_count, valid_count, warning_count, error_count, idempotency_key, mapping_json,
      result_json, created_by, created_at, started_at, finished_at)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $17, $17)`,
    [
      input.id,
      input.orgId,
      input.kind,
      input.status,
      input.mode,
      input.fileName,
      input.sha256,
      input.schemaVersion,
      input.counts.rows,
      input.counts.valid,
      input.counts.warnings,
      input.counts.errors,
      input.idempotencyKey,
      input.mapping ? JSON.stringify(input.mapping) : null,
      JSON.stringify(input.result),
      input.createdBy,
      input.createdAt,
    ],
  );
}

function newJobId(): string {
  return `imp_${randomUUID().replace(/-/g, "")}`;
}

/**
 * Warn when the exact same file was already applied for this organization and
 * kind. The job idempotency key is the hard guard; this warning catches a
 * re-upload that silently minted a new key.
 */
async function warnDuplicateFile(
  db: SqlExecutor,
  orgId: string,
  kind: ImportKind,
  sha256: string,
  issues: ImportIssue[],
): Promise<void> {
  const rows = await db.query<{ id: string; created_at: string }>(
    `SELECT id, created_at FROM import_jobs
     WHERE org_id = $1 AND kind = $2 AND file_sha256 = $3 AND status = 'applied'
     ORDER BY created_at DESC LIMIT 1`,
    [orgId, kind, sha256],
  );
  const previous = rows[0];
  if (!previous) return;
  issues.push(
    issue(
      1,
      null,
      "duplicate_file",
      "warning",
      `This exact file was already applied as job ${previous.id} on ${previous.created_at}.`,
      sha256,
      "Reuse that job's idempotency key to replay it, or confirm this is a deliberate re-import.",
    ),
  );
}

export interface PreviewImportInput {
  kind: ImportKind;
  fileName?: string | null;
  sha256: string;
  byteLength: number;
  records: CsvRecord[];
  mapping?: Record<string, string> | null;
  createdBy: string;
}

/**
 * Parse, validate and simulate without touching products, suppliers, lots or
 * movements. The job and its row issues are stored for the audit trail.
 */
export async function previewImport(orgId: string, input: PreviewImportInput): Promise<ImportJob> {
  assertImportSource(input);
  const createdBy = input.createdBy.trim();
  if (!createdBy) throw new AppError("invalid_input", "createdBy is required");
  const jobId = newJobId();
  const aligned = alignImport(input.kind, input.records, input.mapping);

  return withTransaction(async (db) => {
    await warnDuplicateFile(db, orgId, input.kind, input.sha256, aligned.headerIssues);
    const context = await loadImportContext(db, orgId, aligned);
    const plan = planImport(aligned, context, { jobId });
    const status = plan.blocking ? "preview_failed" : "preview_ready";
    const at = nowIso();
    const body = resultBody(plan, null);
    await insertJob(db, {
      id: jobId,
      orgId,
      kind: input.kind,
      status,
      mode: IMPORT_SPECS[input.kind].mode,
      fileName: input.fileName ?? null,
      sha256: input.sha256,
      schemaVersion: plan.schemaVersion,
      counts: plan.counts,
      idempotencyKey: null,
      mapping: input.mapping ?? null,
      result: body,
      createdBy,
      createdAt: at,
    });
    await storeIssues(db, orgId, jobId, plan.issues);
    const row = (
      await db.query<ImportJobRow>(`SELECT ${JOB_COLUMNS} FROM import_jobs WHERE id = $1`, [jobId])
    )[0];
    if (!row) throw new AppError("server_error", "The import job could not be stored", 500);
    return mapJob(
      row,
      plan.issues.slice(0, MAX_STORED_ISSUES),
      plan.issues.length > MAX_STORED_ISSUES,
    );
  });
}

async function findJobByKey(
  db: SqlExecutor,
  orgId: string,
  key: string,
): Promise<ImportJobRow | null> {
  const rows = await db.query<ImportJobRow>(
    `SELECT ${JOB_COLUMNS} FROM import_jobs WHERE org_id = $1 AND idempotency_key = $2`,
    [orgId, key],
  );
  return rows[0] ?? null;
}

async function jobFromRow(
  db: SqlExecutor,
  row: ImportJobRow,
  issuesTruncated: boolean,
): Promise<ImportJob> {
  const issues = await readIssues(db, row.id);
  const result = parseJson<ImportResultBody>(row.result_json);
  return mapJob(row, issues, result?.issuesTruncated ?? issuesTruncated);
}

/**
 * Apply a validated import in one transaction. Re-using an idempotency key
 * returns the stored result, including a stored failure; the same key with a
 * different file or kind is a conflict.
 */
export async function applyImport(
  orgId: string,
  input: ApplyImportInput,
): Promise<ApplyImportResult> {
  assertImportSource(input);
  const idempotencyKey = input.idempotencyKey.trim();
  if (!idempotencyKey) {
    throw new AppError("invalid_input", "idempotencyKey is required");
  }
  if (idempotencyKey.length > 200) {
    throw new AppError("invalid_input", "idempotencyKey must be 200 characters or fewer");
  }
  const createdBy = input.createdBy.trim();
  if (!createdBy) {
    throw new AppError("invalid_input", "createdBy is required");
  }
  const aligned = alignImport(input.kind, input.records, input.mapping);

  return withTransaction(async (db) => {
    // Serialise imports for the organization; the key lock also covers retries.
    await db.query("SELECT pg_advisory_xact_lock(hashtext($1))", [`import-apply:${orgId}`]);
    await db.query("SELECT pg_advisory_xact_lock(hashtext($1))", [
      `import-key:${orgId}:${idempotencyKey}`,
    ]);

    const existing = await findJobByKey(db, orgId, idempotencyKey);
    if (existing) {
      if (existing.kind !== input.kind || existing.file_sha256 !== input.sha256) {
        throw new AppError(
          "idempotency_reuse",
          "This idempotency key was already used with a different file",
          409,
          { jobId: existing.id },
        );
      }
      if (existing.status === "applied" || existing.status === "failed") {
        return {
          job: await jobFromRow(db, existing, false),
          replayed: true,
        };
      }
      // A pending job means a previous attempt stopped before committing. The
      // transaction rolled back its entity writes, so re-running is safe.
    }

    const jobId = existing?.id ?? newJobId();
    const at = nowIso();
    if (existing) {
      await db.query("DELETE FROM import_job_errors WHERE job_id = $1", [jobId]);
    }
    await warnDuplicateFile(db, orgId, input.kind, input.sha256, aligned.headerIssues);

    const context = await loadImportContext(db, orgId, aligned);
    const plan = planImport(aligned, context, { jobId });
    const status = plan.blocking ? "failed" : "applied";
    const applied = plan.blocking
      ? null
      : {
          rows: 0,
          created: 0,
          updated: 0,
          skipped: 0,
          products: 0,
          suppliers: 0,
          lots: 0,
          movements: 0,
        };
    const body = resultBody(plan, applied);

    if (plan.blocking) {
      if (existing) {
        await db.query(
          `UPDATE import_jobs
           SET status = $2, schema_version = $3, row_count = $4, valid_count = $5,
               warning_count = $6, error_count = $7, result_json = $8, finished_at = $9,
               started_at = COALESCE(started_at, $9)
           WHERE id = $1`,
          [
            jobId,
            status,
            plan.schemaVersion,
            plan.counts.rows,
            plan.counts.valid,
            plan.counts.warnings,
            plan.counts.errors,
            JSON.stringify(body),
            at,
          ],
        );
      } else {
        await insertJob(db, {
          id: jobId,
          orgId,
          kind: input.kind,
          status,
          mode: IMPORT_SPECS[input.kind].mode,
          fileName: input.fileName ?? null,
          sha256: input.sha256,
          schemaVersion: plan.schemaVersion,
          counts: plan.counts,
          idempotencyKey,
          mapping: input.mapping ?? null,
          result: body,
          createdBy,
          createdAt: at,
        });
      }
      await storeIssues(db, orgId, jobId, plan.issues);
      await db.query(
        `INSERT INTO audit_log (id, org_id, actor_id, actor, action, entity, entity_id, detail_json, created_at)
         VALUES ($1, $2, NULL, $3, 'import.failed', 'import_job', $4, $5, $6)`,
        [
          randomUUID(),
          orgId,
          createdBy,
          jobId,
          JSON.stringify({ kind: input.kind, counts: plan.counts }),
          at,
        ],
      );
      const row = (
        await db.query<ImportJobRow>(`SELECT ${JOB_COLUMNS} FROM import_jobs WHERE id = $1`, [
          jobId,
        ])
      )[0];
      if (!row) throw new AppError("server_error", "The import job could not be stored", 500);
      return {
        job: mapJob(
          row,
          plan.issues.slice(0, MAX_STORED_ISSUES),
          plan.issues.length > MAX_STORED_ISSUES,
        ),
        replayed: false,
      };
    }

    if (existing) {
      await db.query(
        `UPDATE import_jobs
         SET status = 'pending', mode = $2, file_name = $3, file_sha256 = $4, schema_version = $5,
             row_count = $6, valid_count = $7, warning_count = $8, error_count = $9,
             mapping_json = $10, created_by = $11, started_at = $12
         WHERE id = $1`,
        [
          jobId,
          IMPORT_SPECS[input.kind].mode,
          input.fileName ?? null,
          input.sha256,
          plan.schemaVersion,
          plan.counts.rows,
          plan.counts.valid,
          plan.counts.warnings,
          plan.counts.errors,
          input.mapping ? JSON.stringify(input.mapping) : null,
          createdBy,
          at,
        ],
      );
    } else {
      await insertJob(db, {
        id: jobId,
        orgId,
        kind: input.kind,
        status: "pending",
        mode: IMPORT_SPECS[input.kind].mode,
        fileName: input.fileName ?? null,
        sha256: input.sha256,
        schemaVersion: plan.schemaVersion,
        counts: plan.counts,
        idempotencyKey,
        mapping: input.mapping ?? null,
        result: body,
        createdBy,
        createdAt: at,
      });
    }

    const entityCounts = { products: 0, suppliers: 0, lots: 0, movements: 0 };
    for (const row of plan.rows) {
      if (row.action === "error" || row.action === "skip" || !row.data) continue;
      if (input.kind === "products") {
        const product = row.data as PlannedProduct;
        if (row.action === "create") {
          await db.query(
            `INSERT INTO products
             (id, org_id, sku, barcode, name, category, unit, reorder_point_milli, shelf_life_days,
              default_cost_centavos, is_active, created_at, updated_at)
             VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $12)`,
            [
              randomUUID(),
              orgId,
              product.sku,
              product.barcode,
              product.name,
              product.category,
              product.unit,
              product.reorderPointMilli,
              product.shelfLifeDays,
              product.defaultCostCentavos,
              product.isActive ? 1 : 0,
              at,
            ],
          );
        } else if (product.productId) {
          await db.query(
            `UPDATE products
             SET barcode = $3, name = $4, category = $5, unit = $6, reorder_point_milli = $7,
                 shelf_life_days = $8, default_cost_centavos = $9, is_active = $10, updated_at = $11
             WHERE id = $1 AND org_id = $2`,
            [
              product.productId,
              orgId,
              product.barcode,
              product.name,
              product.category,
              product.unit,
              product.reorderPointMilli,
              product.shelfLifeDays,
              product.defaultCostCentavos,
              product.isActive ? 1 : 0,
              at,
            ],
          );
        }
        entityCounts.products += 1;
      } else if (input.kind === "suppliers") {
        const supplier = row.data as PlannedSupplier;
        if (row.action === "create") {
          await db.query(
            `INSERT INTO suppliers
             (id, org_id, name, contact_name, phone, notes, is_active, created_at)
             VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
            [
              randomUUID(),
              orgId,
              supplier.name,
              supplier.contactName,
              supplier.phone,
              supplier.notes,
              supplier.isActive ? 1 : 0,
              at,
            ],
          );
        } else if (supplier.supplierId) {
          await db.query(
            `UPDATE suppliers
             SET name = $3, contact_name = $4, phone = $5, notes = $6, is_active = $7
             WHERE id = $1 AND org_id = $2`,
            [
              supplier.supplierId,
              orgId,
              supplier.name,
              supplier.contactName,
              supplier.phone,
              supplier.notes,
              supplier.isActive ? 1 : 0,
            ],
          );
        }
        entityCounts.suppliers += 1;
      } else if (input.kind === "opening_stock") {
        const stock = row.data as PlannedOpeningStock;
        await db.query(
          `INSERT INTO lots
           (id, org_id, product_id, supplier_id, lot_code, received_at, expires_at, unit_cost_centavos, created_at)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
          [
            stock.lotId,
            orgId,
            stock.productId,
            stock.supplierId,
            stock.lotCode,
            stock.receivedAt,
            stock.expiresAt,
            stock.unitCostCentavos,
            at,
          ],
        );
        await db.query(
          `INSERT INTO movements
           (id, org_id, lot_id, product_id, type, quantity_milli, unit_cost_centavos, reason, note,
            reference, occurred_at, created_by, idempotency_key, created_at)
           VALUES ($1, $2, $3, $4, 'receive', $5, $6, 'Opening balance', $7, $8, $9, $10, $11, $12)`,
          [
            randomUUID(),
            orgId,
            stock.lotId,
            stock.productId,
            stock.quantityMilli,
            stock.unitCostCentavos,
            stock.note,
            `IMPORT-${jobId}`,
            stock.receivedAt,
            createdBy,
            `import:${jobId}:${row.rowNumber}`,
            at,
          ],
        );
        entityCounts.lots += 1;
        entityCounts.movements += 1;
      } else {
        const movement = row.data as PlannedMovement;
        await db.query(
          `INSERT INTO movements
           (id, org_id, lot_id, product_id, type, quantity_milli, unit_cost_centavos, reason, note,
            reference, occurred_at, created_by, idempotency_key, created_at)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14)`,
          [
            randomUUID(),
            orgId,
            movement.lotId,
            movement.productId,
            movement.type,
            movement.quantityMilli,
            movement.unitCostCentavos,
            movement.reason,
            movement.note,
            movement.reference,
            movement.occurredAt,
            createdBy,
            movement.idempotencyKey,
            at,
          ],
        );
        await db.query("UPDATE products SET updated_at = $1 WHERE id = $2 AND org_id = $3", [
          at,
          movement.productId,
          orgId,
        ]);
        entityCounts.movements += 1;
      }
    }

    const appliedBody = resultBody(plan, {
      rows: plan.counts.valid,
      created: plan.actions.create,
      updated: plan.actions.update,
      skipped: plan.actions.skip,
      ...entityCounts,
    });
    await storeIssues(db, orgId, jobId, plan.issues);
    await db.query(
      `UPDATE import_jobs
       SET status = 'applied', result_json = $2, finished_at = $3, started_at = COALESCE(started_at, $3)
       WHERE id = $1`,
      [jobId, JSON.stringify(appliedBody), at],
    );
    await db.query(
      `INSERT INTO audit_log (id, org_id, actor_id, actor, action, entity, entity_id, detail_json, created_at)
       VALUES ($1, $2, NULL, $3, 'import.applied', 'import_job', $4, $5, $6)`,
      [
        randomUUID(),
        orgId,
        createdBy,
        jobId,
        JSON.stringify({ kind: input.kind, counts: plan.counts, applied: entityCounts }),
        at,
      ],
    );
    const row = (
      await db.query<ImportJobRow>(`SELECT ${JOB_COLUMNS} FROM import_jobs WHERE id = $1`, [jobId])
    )[0];
    if (!row) throw new AppError("server_error", "The import job could not be stored", 500);
    return {
      job: mapJob(row, plan.issues.slice(0, MAX_STORED_ISSUES), appliedBody.issuesTruncated),
      replayed: false,
    };
  });
}

export async function getImportJob(orgId: string, jobId: string): Promise<ImportJob> {
  const rows = await query<ImportJobRow>(
    `SELECT ${JOB_COLUMNS} FROM import_jobs WHERE id = $1 AND org_id = $2`,
    [jobId, orgId],
  );
  const row = rows[0];
  if (!row) throw new AppError("not_found", "Import job not found", 404);
  const issues = await readIssues(poolExecutor, jobId);
  const result = parseJson<ImportResultBody>(row.result_json);
  return mapJob(row, issues, result?.issuesTruncated ?? false);
}

export async function listImportJobs(orgId: string, limit = 10): Promise<ImportJob[]> {
  const bounded = Math.min(50, Math.max(1, limit));
  const rows = await query<ImportJobRow>(
    `SELECT ${JOB_COLUMNS} FROM import_jobs
     WHERE org_id = $1
     ORDER BY created_at DESC, id DESC
     LIMIT $2`,
    [orgId, bounded],
  );
  return Promise.all(rows.map((row) => jobFromRow(poolExecutor, row, false)));
}

/* -------------------------------------------------------------------------- */
/* Exports                                                                    */
/* -------------------------------------------------------------------------- */

export type ExportCell = string | number | null;

export interface ExportColumn {
  key: string;
  header: string;
  type: "text" | "integer" | "money" | "date";
  width?: number;
}

export interface ExportDataset {
  entity: ExportEntity;
  title: string;
  org: { id: string; name: string; slug: string };
  generatedAt: string;
  schemaVersion: number;
  columns: ExportColumn[];
  rows: Array<Record<string, ExportCell>>;
  rowCount: number;
}

interface OrgRow {
  id: string;
  name: string;
  slug: string;
}

async function getOrg(orgId: string): Promise<OrgRow> {
  const rows = await query<OrgRow>("SELECT id, name, slug FROM organizations WHERE id = $1", [
    orgId,
  ]);
  const row = rows[0];
  if (!row) throw new AppError("not_found", "Organization not found", 404);
  return row;
}

function exportRows(
  rows: Array<Record<string, unknown>>,
  columns: ExportColumn[],
): Array<Record<string, ExportCell>> {
  return rows.map((row) => {
    const record: Record<string, ExportCell> = {};
    for (const column of columns) {
      const value = row[column.key];
      if (value === null || value === undefined) {
        record[column.key] = null;
      } else if (column.type === "integer" || column.type === "money") {
        record[column.key] = int(value);
      } else if (typeof value === "number" || typeof value === "string") {
        record[column.key] = value;
      } else {
        record[column.key] = String(value);
      }
    }
    return record;
  });
}

const PRODUCT_EXPORT_COLUMNS: ExportColumn[] = [
  { key: "schema_version", header: "schema_version", type: "integer", width: 15 },
  { key: "sku", header: "sku", type: "text", width: 16 },
  { key: "barcode", header: "barcode", type: "text", width: 18 },
  { key: "name", header: "name", type: "text", width: 30 },
  { key: "category", header: "category", type: "text", width: 18 },
  { key: "unit", header: "unit", type: "text", width: 8 },
  { key: "reorder_point_milli", header: "reorder_point_milli", type: "integer", width: 20 },
  { key: "shelf_life_days", header: "shelf_life_days", type: "integer", width: 16 },
  { key: "default_cost_centavos", header: "default_cost_centavos", type: "integer", width: 22 },
  { key: "is_active", header: "is_active", type: "integer", width: 10 },
];

const SUPPLIER_EXPORT_COLUMNS: ExportColumn[] = [
  { key: "schema_version", header: "schema_version", type: "integer", width: 15 },
  { key: "name", header: "name", type: "text", width: 30 },
  { key: "contact_name", header: "contact_name", type: "text", width: 22 },
  { key: "phone", header: "phone", type: "text", width: 16 },
  { key: "notes", header: "notes", type: "text", width: 36 },
  { key: "is_active", header: "is_active", type: "integer", width: 10 },
];

const MOVEMENT_EXPORT_COLUMNS: ExportColumn[] = [
  { key: "schema_version", header: "schema_version", type: "integer", width: 15 },
  { key: "occurred_at", header: "occurred_at", type: "date", width: 24 },
  { key: "type", header: "type", type: "text", width: 10 },
  { key: "product_sku", header: "product_sku", type: "text", width: 16 },
  { key: "product_name", header: "product_name", type: "text", width: 26 },
  { key: "lot_code", header: "lot_code", type: "text", width: 14 },
  { key: "quantity_milli", header: "quantity_milli", type: "integer", width: 15 },
  { key: "unit_cost_centavos", header: "unit_cost_centavos", type: "money", width: 18 },
  { key: "reason", header: "reason", type: "text", width: 22 },
  { key: "note", header: "note", type: "text", width: 30 },
  { key: "reference", header: "reference", type: "text", width: 22 },
  { key: "idempotency_key", header: "idempotency_key", type: "text", width: 32 },
  { key: "created_by", header: "created_by", type: "text", width: 16 },
  { key: "created_at", header: "created_at", type: "date", width: 24 },
];

const INVENTORY_EXPORT_COLUMNS: ExportColumn[] = [
  { key: "product_sku", header: "product_sku", type: "text", width: 16 },
  { key: "product_name", header: "product_name", type: "text", width: 28 },
  { key: "category", header: "category", type: "text", width: 18 },
  { key: "unit", header: "unit", type: "text", width: 8 },
  { key: "lot_code", header: "lot_code", type: "text", width: 14 },
  { key: "supplier_name", header: "supplier_name", type: "text", width: 24 },
  { key: "received_at", header: "received_at", type: "date", width: 24 },
  { key: "expires_at", header: "expires_at", type: "date", width: 24 },
  { key: "unit_cost_centavos", header: "unit_cost_centavos", type: "money", width: 18 },
  { key: "stock_milli", header: "stock_milli", type: "integer", width: 13 },
  { key: "value_centavos", header: "value_centavos", type: "money", width: 16 },
];

export async function getExportDataset(
  orgId: string,
  entity: ExportEntity,
): Promise<ExportDataset> {
  const org = await getOrg(orgId);
  const generatedAt = nowIso();
  let columns: ExportColumn[] = [];
  let rows: Array<Record<string, unknown>> = [];
  let title = "";

  if (entity === "products") {
    columns = PRODUCT_EXPORT_COLUMNS;
    title = "Products";
    rows = await query(
      `SELECT ${IMPORT_SCHEMA_VERSION} AS schema_version, sku, barcode, name, category, unit,
              reorder_point_milli, shelf_life_days, default_cost_centavos, is_active
       FROM products
       WHERE org_id = $1
       ORDER BY is_active DESC, lower(name), lower(sku), id`,
      [orgId],
    );
  } else if (entity === "suppliers") {
    columns = SUPPLIER_EXPORT_COLUMNS;
    title = "Suppliers";
    rows = await query(
      `SELECT ${IMPORT_SCHEMA_VERSION} AS schema_version, name, contact_name, phone, notes,
              is_active
       FROM suppliers
       WHERE org_id = $1
       ORDER BY is_active DESC, lower(name), id`,
      [orgId],
    );
  } else if (entity === "movements") {
    columns = MOVEMENT_EXPORT_COLUMNS;
    title = "Movements";
    rows = await query(
      `SELECT ${IMPORT_SCHEMA_VERSION} AS schema_version, m.occurred_at, m.type,
              p.sku AS product_sku, p.name AS product_name, l.lot_code, m.quantity_milli,
              m.unit_cost_centavos, m.reason, m.note, m.reference, m.idempotency_key,
              m.created_by, m.created_at
       FROM movements m
       JOIN products p ON p.id = m.product_id AND p.org_id = m.org_id
       LEFT JOIN lots l ON l.id = m.lot_id AND l.org_id = m.org_id
       WHERE m.org_id = $1
       ORDER BY m.occurred_at, m.created_at, m.id`,
      [orgId],
    );
  } else {
    columns = INVENTORY_EXPORT_COLUMNS;
    title = "Inventory snapshot";
    rows = await query(
      `SELECT p.sku AS product_sku, p.name AS product_name, p.category, p.unit,
              v.lot_code, s.name AS supplier_name, v.received_at, v.expires_at,
              v.unit_cost_centavos, v.stock_milli,
              floor((v.stock_milli * v.unit_cost_centavos + 500) / 1000)::integer AS value_centavos
       FROM v_lot_stock v
       JOIN products p ON p.id = v.product_id AND p.org_id = v.org_id
       LEFT JOIN suppliers s ON s.id = v.supplier_id AND s.org_id = v.org_id
       WHERE v.org_id = $1 AND v.stock_milli <> 0
       ORDER BY lower(p.name), (v.expires_at IS NULL), v.expires_at, v.lot_code, v.lot_id`,
      [orgId],
    );
  }

  const mapped = exportRows(rows, columns);
  return {
    entity,
    title,
    org: { id: org.id, name: org.name, slug: org.slug },
    generatedAt,
    schemaVersion: IMPORT_SCHEMA_VERSION,
    columns,
    rows: mapped,
    rowCount: mapped.length,
  };
}

/* -------------------------------------------------------------------------- */
/* Backup                                                                     */
/* -------------------------------------------------------------------------- */

export const BACKUP_SCHEMA_VERSION = 1;
export const APP_VERSION = "0.2.0";

const BACKUP_EXCLUDES = [
  "users and memberships (personal data)",
  "auth users and sessions (Supabase Auth)",
  "AI provider credentials (ciphertext, IV, tag, environment hints)",
  "idempotency_keys.response_json",
  "audit_log detail payloads",
  "import job mappings and source files",
  "document attachments and Storage objects (not part of this slice)",
  "environment variables, service keys and app secrets",
];

export interface BackupPayload {
  schemaVersion: number;
  appVersion: string;
  exportedAt: string;
  generatedBy: string | null;
  org: { id: string; name: string; slug: string; plan: string };
  counts: {
    products: number;
    suppliers: number;
    lots: number;
    movements: number;
    settings: number;
  };
  entities: {
    products: Array<Record<string, unknown>>;
    suppliers: Array<Record<string, unknown>>;
    lots: Array<Record<string, unknown>>;
    movements: Array<Record<string, unknown>>;
    settings: Array<{ key: string; value: string }>;
  };
  excludes: string[];
  checksum: {
    algorithm: "sha256";
    scope: "canonical-json";
    value: string;
  };
}

/**
 * A recovery backup, not a user export. It contains the operational ledger and
 * catalog and deliberately leaves out identities, credentials and idempotency
 * response bodies. The checksum covers the canonical JSON of the payload
 * without the `checksum` member.
 */
export async function getBackupPayload(
  orgId: string,
  options: { generatedBy?: string | null } = {},
): Promise<BackupPayload> {
  const orgRows = await query<OrgRow & { plan: string }>(
    "SELECT id, name, slug, plan FROM organizations WHERE id = $1",
    [orgId],
  );
  const org = orgRows[0];
  if (!org) throw new AppError("not_found", "Organization not found", 404);

  const products = await query(
    `SELECT id, sku, barcode, name, category, unit, reorder_point_milli, shelf_life_days,
            default_cost_centavos, is_active, created_at, updated_at
     FROM products WHERE org_id = $1 ORDER BY id`,
    [orgId],
  );
  const suppliers = await query(
    `SELECT id, name, contact_name, phone, notes, is_active, created_at
     FROM suppliers WHERE org_id = $1 ORDER BY id`,
    [orgId],
  );
  const lots = await query(
    `SELECT id, product_id, supplier_id, lot_code, received_at, expires_at,
            unit_cost_centavos, created_at
     FROM lots WHERE org_id = $1 ORDER BY id`,
    [orgId],
  );
  const movements = await query(
    `SELECT id, lot_id, product_id, type, quantity_milli, unit_cost_centavos, reason, note,
            reference, occurred_at, created_by, idempotency_key, created_at
     FROM movements WHERE org_id = $1 ORDER BY occurred_at, created_at, id`,
    [orgId],
  );
  const settingRows = await query<{ key: string; value: string }>(
    `SELECT key, value FROM settings
     WHERE org_id = $1 AND key IN ('storeName', 'currency', 'lowStockDefaultMilli', 'expiryWarningDays')
     ORDER BY key`,
    [orgId],
  );

  const core = {
    schemaVersion: BACKUP_SCHEMA_VERSION,
    appVersion: APP_VERSION,
    exportedAt: nowIso(),
    generatedBy: options.generatedBy?.trim() || null,
    org: { id: org.id, name: org.name, slug: org.slug, plan: org.plan },
    counts: {
      products: products.length,
      suppliers: suppliers.length,
      lots: lots.length,
      movements: movements.length,
      settings: settingRows.length,
    },
    entities: {
      products,
      suppliers,
      lots,
      movements,
      settings: settingRows,
    },
    excludes: BACKUP_EXCLUDES,
  };
  const checksum = createHash("sha256").update(stableStringify(core)).digest("hex");
  return {
    ...core,
    checksum: { algorithm: "sha256", scope: "canonical-json", value: checksum },
  };
}

/** Verify a payload's checksum, used by tests and a future restore command. */
export function verifyBackupChecksum(payload: BackupPayload): boolean {
  const { checksum, ...rest } = payload;
  const recomputed = createHash("sha256").update(stableStringify(rest)).digest("hex");
  return recomputed === checksum.value;
}

export function exportFilename(
  orgSlug: string,
  entity: ExportEntity,
  date: string,
  ext: "csv" | "xlsx",
): string {
  const safeSlug =
    orgSlug
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 48) || "organization";
  const safeDate = /^\d{4}-\d{2}-\d{2}$/.test(date) ? date : "export";
  return `${safeSlug}_${entity}_${safeDate}.${ext}`;
}

export function importTemplateFilename(kind: ImportKind): string {
  return `${kind.replaceAll("_", "-")}-template.csv`;
}

export function backupFilename(orgSlug: string, date: string): string {
  const safeSlug =
    orgSlug
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 48) || "organization";
  const safeDate = /^\d{4}-\d{2}-\d{2}$/.test(date) ? date : "export";
  return `${safeSlug}_backup_${safeDate}.json`;
}
