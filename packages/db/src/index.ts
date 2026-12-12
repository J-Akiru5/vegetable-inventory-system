import { createHash, randomUUID } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, rmSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { DatabaseSync } from "node:sqlite";
import {
  AppError,
  type Catalog,
  type Dashboard,
  type Lot,
  type Movement,
  type MovementFilter,
  type MovementInput,
  type Product,
  type ProductFilter,
  type ProductInput,
  type ProductPatch,
  type Report,
  type StockStatus,
  type Supplier,
  type SupplierInput,
  type SyncResult,
  type Unit,
} from "./types";

export * from "./types";

const UNITS: Unit[] = ["kg", "g", "piece", "crate", "bunch"];
const MOVEMENT_TYPES: Movement["type"][] = ["receive", "issue", "waste", "adjust", "return"];

function findRoot(start = process.cwd()): string {
  let dir = start;
  for (;;) {
    if (existsSync(join(dir, "pnpm-workspace.yaml"))) return dir;
    const parent = dirname(dir);
    if (parent === dir) return start;
    dir = parent;
  }
}

function dbPath(): string {
  const configured = process.env.DATABASE_PATH;
  if (configured && configured.trim().length > 0) {
    // Relative paths are written for the repository root in .env.example, even
    // when a script is launched from packages/db by pnpm.
    return resolve(findRoot(), configured);
  }
  return join(findRoot(), "data", "vegetable.db");
}

let database: DatabaseSync | null = null;

export function getDb(): DatabaseSync {
  if (database) return database;
  const path = dbPath();
  mkdirSync(dirname(path), { recursive: true });
  database = new DatabaseSync(path);
  database.exec("PRAGMA journal_mode = WAL;");
  database.exec("PRAGMA foreign_keys = ON;");
  database.exec("PRAGMA busy_timeout = 5000;");
  return database;
}

export function closeDatabase(): void {
  if (database) {
    database.close();
    database = null;
  }
}

export function migrate(): void {
  const db = getDb();
  const source = new URL("./schema.sql", import.meta.url);
  // Bundlers can move index.ts without copying schema.sql; fall back to the
  // workspace source path before giving up.
  const path = existsSync(source)
    ? source
    : join(findRoot(), "packages", "db", "src", "schema.sql");
  db.exec(readFileSync(path, "utf8"));
}

export function resetDatabase(): void {
  closeDatabase();
  const path = dbPath();
  for (const suffix of ["", "-wal", "-shm"]) {
    rmSync(`${path}${suffix}`, { force: true });
  }
  migrate();
}

function transaction<T>(fn: () => T): T {
  const db = getDb();
  db.exec("BEGIN IMMEDIATE;");
  try {
    const result = fn();
    db.exec("COMMIT;");
    return result;
  } catch (error) {
    db.exec("ROLLBACK;");
    throw error;
  }
}

function nowIso(): string {
  return new Date().toISOString();
}

function stableStringify(value: unknown): string {
  if (value === null || typeof value !== "object") return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map(stableStringify).join(",")}]`;
  const entries = Object.entries(value as Record<string, unknown>).sort(([a], [b]) =>
    a.localeCompare(b),
  );
  return `{${entries.map(([k, v]) => `${JSON.stringify(k)}:${stableStringify(v)}`).join(",")}}`;
}

function hashRequest(value: unknown): string {
  return createHash("sha256").update(stableStringify(value)).digest("hex");
}

function int(value: unknown): number {
  if (typeof value === "number") return Number.isFinite(value) ? Math.trunc(value) : 0;
  const parsed = Number(value ?? 0);
  return Number.isFinite(parsed) ? Math.trunc(parsed) : 0;
}

function requireInteger(value: unknown, field: string, min = 0): number {
  if (typeof value !== "number" || !Number.isInteger(value) || value < min) {
    throw new AppError("invalid_input", `${field} must be a whole number >= ${min}`);
  }
  return value;
}

function optionalInteger(value: unknown, field: string, fallback: number, min = 0): number {
  if (value === undefined || value === null) return fallback;
  return requireInteger(value, field, min);
}

function validIso(value: unknown, field: string): string | undefined {
  if (value === undefined || value === null) return undefined;
  if (typeof value !== "string" || value.length === 0 || Number.isNaN(Date.parse(value))) {
    throw new AppError("invalid_input", `${field} must be an ISO-8601 timestamp`);
  }
  return value;
}

function bool(value: unknown): boolean {
  return int(value) === 1;
}

function text(value: unknown): string | null {
  return typeof value === "string" && value.length > 0 ? value : null;
}

function trimmed(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

function milliValueCentavos(quantityMilli: number, unitCostCentavos: number): number {
  return Math.trunc((quantityMilli * unitCostCentavos + 500) / 1000);
}

function mapProduct(row: Record<string, unknown>): Product {
  return {
    id: String(row.id),
    sku: String(row.sku),
    barcode: text(row.barcode),
    name: String(row.name),
    category: String(row.category),
    unit: String(row.unit) as Unit,
    reorderPointMilli: int(row.reorder_point_milli),
    shelfLifeDays: int(row.shelf_life_days),
    defaultCostCentavos: int(row.default_cost_centavos),
    isActive: bool(row.is_active),
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
    stockMilli: int(row.stock_milli),
    valueCentavos: int(row.value_centavos),
    lotCount: int(row.lot_count),
    nearestExpiry: text(row.nearest_expiry),
    status: String(row.status) as StockStatus,
  };
}

function mapLot(row: Record<string, unknown>): Lot {
  const stock = int(row.stock_milli);
  const cost = int(row.unit_cost_centavos);
  return {
    id: String(row.lot_id ?? row.id),
    productId: String(row.product_id),
    supplierId: text(row.supplier_id),
    supplierName: text(row.supplier_name),
    lotCode: String(row.lot_code),
    receivedAt: String(row.received_at),
    expiresAt: text(row.expires_at),
    unitCostCentavos: cost,
    stockMilli: stock,
    valueCentavos: milliValueCentavos(stock, cost),
  };
}

function mapSupplier(row: Record<string, unknown>): Supplier {
  return {
    id: String(row.id),
    name: String(row.name),
    contactName: text(row.contact_name),
    phone: text(row.phone),
    notes: text(row.notes),
    isActive: bool(row.is_active),
    createdAt: String(row.created_at),
    lotCount: row.lot_count === undefined ? undefined : int(row.lot_count),
  };
}

function mapMovement(row: Record<string, unknown>): Movement {
  return {
    id: String(row.id),
    lotId: text(row.lot_id),
    productId: String(row.product_id),
    productName: String(row.product_name ?? ""),
    type: String(row.type) as Movement["type"],
    quantityMilli: int(row.quantity_milli),
    unitCostCentavos: row.unit_cost_centavos === null ? null : int(row.unit_cost_centavos),
    reason: text(row.reason),
    note: text(row.note),
    reference: text(row.reference),
    occurredAt: String(row.occurred_at),
    createdBy: String(row.created_by),
    createdAt: String(row.created_at),
    idempotencyKey: String(row.idempotency_key),
  };
}

function getProductSummary(id: string): Product {
  const row = getDb().prepare("SELECT * FROM v_product_stock WHERE id = ?").get(id) as
    | Record<string, unknown>
    | undefined;
  if (!row) throw new AppError("not_found", "Product not found", 404);
  return mapProduct(row);
}

export function listProducts(filter: ProductFilter = {}): Product[] {
  const clauses: string[] = ["is_active = 1"];
  const params: Array<string | number> = [];
  if (filter.q?.trim()) {
    clauses.push(
      "(lower(name) LIKE lower(?) ESCAPE '\\' OR lower(sku) LIKE lower(?) ESCAPE '\\' OR lower(coalesce(barcode, '')) LIKE lower(?) ESCAPE '\\')",
    );
    const escaped = filter.q.trim().replace(/[\\%_]/g, (char) => `\\${char}`);
    const like = `%${escaped}%`;
    params.push(like, like, like);
  }
  if (filter.category && filter.category !== "all") {
    clauses.push("category = ?");
    params.push(filter.category);
  }
  if (filter.status && filter.status !== "all") {
    clauses.push("status = ?");
    params.push(filter.status);
  }
  const rows = getDb()
    .prepare(
      `SELECT * FROM v_product_stock WHERE ${clauses.join(" AND ")} ORDER BY name COLLATE NOCASE`,
    )
    .all(...params) as Record<string, unknown>[];
  return rows.map(mapProduct);
}

export function getProduct(id: string): {
  product: Product;
  lots: Lot[];
  movements: Movement[];
} {
  const product = getProductSummary(id);
  const lots = getDb()
    .prepare(
      `SELECT v.*, s.name AS supplier_name
       FROM v_lot_stock v
       LEFT JOIN suppliers s ON s.id = v.supplier_id
       WHERE v.product_id = ?
       ORDER BY (v.expires_at IS NULL), v.expires_at, v.received_at, v.lot_code`,
    )
    .all(id) as Record<string, unknown>[];
  const movements = getDb()
    .prepare(
      `SELECT m.*, p.name AS product_name
       FROM movements m JOIN products p ON p.id = m.product_id
       WHERE m.product_id = ? ORDER BY m.occurred_at DESC, m.created_at DESC LIMIT 100`,
    )
    .all(id) as Record<string, unknown>[];
  return { product, lots: lots.map(mapLot), movements: movements.map(mapMovement) };
}

export function createProduct(input: ProductInput): Product {
  if (!UNITS.includes(input.unit)) throw new AppError("invalid_input", "Invalid unit");
  const sku = input.sku?.trim();
  const name = input.name?.trim();
  const category = input.category?.trim();
  if (!sku || !name || !category) {
    throw new AppError("invalid_input", "SKU, name and category are required");
  }
  const defaultReorder = int(getSettings().lowStockDefaultMilli ?? 0);
  const reorderPointMilli = optionalInteger(
    input.reorderPointMilli,
    "reorderPointMilli",
    defaultReorder,
  );
  const shelfLifeDays = optionalInteger(input.shelfLifeDays, "shelfLifeDays", 7);
  const defaultCostCentavos = optionalInteger(input.defaultCostCentavos, "defaultCostCentavos", 0);
  const barcode = input.barcode?.trim() || null;
  const id = randomUUID();
  const at = nowIso();
  try {
    getDb()
      .prepare(
        `INSERT INTO products
         (id, sku, barcode, name, category, unit, reorder_point_milli, shelf_life_days, default_cost_centavos, is_active, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?)`,
      )
      .run(
        id,
        sku,
        barcode,
        name,
        category,
        input.unit,
        reorderPointMilli,
        shelfLifeDays,
        defaultCostCentavos,
        at,
        at,
      );
  } catch (error) {
    if (String(error).includes("products.barcode")) {
      throw new AppError("conflict", "Barcode already exists", 409);
    }
    if (String(error).includes("UNIQUE")) {
      throw new AppError("conflict", "SKU already exists", 409);
    }
    throw error;
  }
  return getProductSummary(id);
}

export function updateProduct(id: string, patch: ProductPatch): Product {
  getProductSummary(id);
  const fields: string[] = [];
  const values: Array<string | number | null> = [];
  const add = (column: string, value: string | number | null) => {
    fields.push(`${column} = ?`);
    values.push(value);
  };
  if (patch.sku !== undefined) {
    const sku = patch.sku.trim();
    if (!sku) throw new AppError("invalid_input", "SKU is required");
    add("sku", sku);
  }
  if (patch.barcode !== undefined) {
    add("barcode", patch.barcode?.trim() || null);
  }
  if (patch.name !== undefined) {
    const name = patch.name.trim();
    if (!name) throw new AppError("invalid_input", "Name is required");
    add("name", name);
  }
  if (patch.category !== undefined) {
    const category = patch.category.trim();
    if (!category) throw new AppError("invalid_input", "Category is required");
    add("category", category);
  }
  if (patch.unit !== undefined) {
    if (!UNITS.includes(patch.unit)) throw new AppError("invalid_input", "Invalid unit");
    add("unit", patch.unit);
  }
  if (patch.reorderPointMilli !== undefined) {
    add("reorder_point_milli", requireInteger(patch.reorderPointMilli, "reorderPointMilli"));
  }
  if (patch.shelfLifeDays !== undefined) {
    add("shelf_life_days", requireInteger(patch.shelfLifeDays, "shelfLifeDays"));
  }
  if (patch.defaultCostCentavos !== undefined) {
    add("default_cost_centavos", requireInteger(patch.defaultCostCentavos, "defaultCostCentavos"));
  }
  if (patch.isActive !== undefined) {
    if (typeof patch.isActive !== "boolean") {
      throw new AppError("invalid_input", "isActive must be a boolean");
    }
    add("is_active", patch.isActive ? 1 : 0);
  }
  if (fields.length === 0) return getProductSummary(id);
  add("updated_at", nowIso());
  values.push(id);
  try {
    getDb()
      .prepare(`UPDATE products SET ${fields.join(", ")} WHERE id = ?`)
      .run(...values);
  } catch (error) {
    if (String(error).includes("products.barcode")) {
      throw new AppError("conflict", "Barcode already exists", 409);
    }
    if (String(error).includes("UNIQUE")) {
      throw new AppError("conflict", "SKU already exists", 409);
    }
    throw error;
  }
  return getProductSummary(id);
}

export function listSuppliers(): Supplier[] {
  const rows = getDb()
    .prepare(
      `SELECT s.*, COUNT(l.id) AS lot_count
       FROM suppliers s LEFT JOIN lots l ON l.supplier_id = s.id
       WHERE s.is_active = 1
       GROUP BY s.id ORDER BY s.name COLLATE NOCASE`,
    )
    .all() as Record<string, unknown>[];
  return rows.map(mapSupplier);
}

export function createSupplier(input: SupplierInput): Supplier {
  const name = input.name?.trim();
  if (!name) throw new AppError("invalid_input", "Supplier name is required");
  const id = randomUUID();
  getDb()
    .prepare(
      `INSERT INTO suppliers (id, name, contact_name, phone, notes, is_active, created_at)
       VALUES (?, ?, ?, ?, ?, 1, ?)`,
    )
    .run(
      id,
      name,
      input.contactName?.trim() || null,
      input.phone?.trim() || null,
      input.notes?.trim() || null,
      nowIso(),
    );
  const row = getDb().prepare("SELECT * FROM suppliers WHERE id = ?").get(id) as Record<
    string,
    unknown
  >;
  return mapSupplier(row);
}

function filterDate(value: string, endOfDay: boolean): string {
  const dateOnly = /^\d{4}-\d{2}-\d{2}$/.test(value);
  if (dateOnly) {
    return `${value}T${endOfDay ? "23:59:59.999" : "00:00:00.000"}Z`;
  }
  const parsed = Date.parse(value);
  if (Number.isNaN(parsed)) {
    throw new AppError("invalid_input", "Date filters must be ISO dates or timestamps");
  }
  return new Date(parsed).toISOString();
}

export function listMovements(filter: MovementFilter = {}): Movement[] {
  const clauses: string[] = ["1 = 1"];
  const params: Array<string | number> = [];
  if (filter.type) {
    clauses.push("m.type = ?");
    params.push(filter.type);
  }
  if (filter.productId) {
    clauses.push("m.product_id = ?");
    params.push(filter.productId);
  }
  if (filter.from) {
    clauses.push("m.occurred_at >= ?");
    params.push(filterDate(filter.from, false));
  }
  if (filter.to) {
    clauses.push("m.occurred_at <= ?");
    params.push(filterDate(filter.to, true));
  }
  const limit = Math.min(500, Math.max(1, int(filter.limit ?? 100)));
  params.push(limit);
  const rows = getDb()
    .prepare(
      `SELECT m.*, p.name AS product_name
       FROM movements m JOIN products p ON p.id = m.product_id
       WHERE ${clauses.join(" AND ")}
       ORDER BY m.occurred_at DESC, m.created_at DESC LIMIT ?`,
    )
    .all(...params) as Record<string, unknown>[];
  return rows.map(mapMovement);
}

function getMovementRow(id: string): Movement {
  const row = getDb()
    .prepare(
      `SELECT m.*, p.name AS product_name
       FROM movements m JOIN products p ON p.id = m.product_id WHERE m.id = ?`,
    )
    .get(id) as Record<string, unknown> | undefined;
  if (!row) throw new AppError("not_found", "Movement not found", 404);
  return mapMovement(row);
}

function lotStock(lotId: string): number {
  const row = getDb()
    .prepare("SELECT COALESCE(SUM(quantity_milli), 0) AS stock FROM movements WHERE lot_id = ?")
    .get(lotId) as { stock: number };
  return int(row.stock);
}

function findLotForProduct(lotId: string, productId: string): Record<string, unknown> {
  const lot = getDb().prepare("SELECT * FROM lots WHERE id = ?").get(lotId) as
    | Record<string, unknown>
    | undefined;
  if (!lot) throw new AppError("not_found", "Lot not found", 404);
  if (String(lot.product_id) !== productId) {
    throw new AppError("invalid_input", "Lot does not belong to this product");
  }
  return lot;
}

function assertSupplier(supplierId: string | undefined | null): string | null {
  const id = trimmed(supplierId);
  if (!id) return null;
  const row = getDb().prepare("SELECT id FROM suppliers WHERE id = ?").get(id) as
    | { id: string }
    | undefined;
  if (!row) throw new AppError("invalid_input", "Supplier not found");
  return id;
}

interface FefoLot {
  id: string;
  unitCostCentavos: number;
}

function fefoLot(productId: string, requiredMilli: number): FefoLot {
  const lots = getDb()
    .prepare(
      `SELECT v.lot_id, v.stock_milli, v.unit_cost_centavos
       FROM v_lot_stock v
       WHERE v.product_id = ? AND v.stock_milli > 0
       ORDER BY (v.expires_at IS NULL), v.expires_at, v.received_at, v.lot_id`,
    )
    .all(productId) as Array<{
    lot_id: string;
    stock_milli: number;
    unit_cost_centavos: number;
  }>;
  const usable = lots.find((lot) => int(lot.stock_milli) >= requiredMilli);
  if (usable) {
    return {
      id: String(usable.lot_id),
      unitCostCentavos: int(usable.unit_cost_centavos),
    };
  }
  const available = lots.reduce((sum, lot) => sum + int(lot.stock_milli), 0);
  const largest = lots.reduce((max, lot) => Math.max(max, int(lot.stock_milli)), 0);
  throw new AppError(
    "insufficient_stock",
    "No single lot has enough stock; choose a lot or split the movement.",
    409,
    { requiredMilli, largestLotMilli: largest, availableMilli: available },
  );
}

function idempotencyPayload(input: MovementInput): Record<string, unknown> {
  return {
    type: input.type,
    productId: trimmed(input.productId),
    lotId: trimmed(input.lotId) || null,
    lot: input.lot
      ? {
          lotCode: trimmed(input.lot.lotCode),
          supplierId: trimmed(input.lot.supplierId) || null,
          expiresAt: trimmed(input.lot.expiresAt) || null,
        }
      : null,
    quantityMilli: input.quantityMilli,
    direction: input.direction ?? null,
    unitCostCentavos:
      input.type === "receive" || (input.type === "adjust" && input.direction === "in")
        ? (input.unitCostCentavos ?? null)
        : null,
    reason: trimmed(input.reason) || null,
    note: trimmed(input.note) || null,
    reference: trimmed(input.reference) || null,
    occurredAt: trimmed(input.occurredAt) || null,
    createdBy: trimmed(input.createdBy) || "Admin",
  };
}

function validateMovementInput(input: MovementInput): void {
  if (!trimmed(input.idempotencyKey)) {
    throw new AppError("invalid_input", "idempotencyKey is required");
  }
  if (!MOVEMENT_TYPES.includes(input.type)) {
    throw new AppError("invalid_input", "Invalid movement type");
  }
  if (!trimmed(input.productId)) {
    throw new AppError("invalid_input", "productId is required");
  }
  requireInteger(input.quantityMilli, "quantityMilli", 1);
  if (input.direction !== undefined) {
    if (input.direction !== "in" && input.direction !== "out") {
      throw new AppError("invalid_input", 'direction must be "in" or "out"');
    }
    if (input.type !== "adjust") {
      throw new AppError("invalid_input", "direction is only valid for adjust");
    }
  }
  if ((input.type === "waste" || input.type === "adjust") && !trimmed(input.reason)) {
    throw new AppError("invalid_input", "A reason is required");
  }
  if (input.type === "receive") {
    if (!trimmed(input.lotId) && !trimmed(input.lot?.lotCode)) {
      throw new AppError("invalid_input", "A lot is required to receive stock");
    }
    if (input.unitCostCentavos === undefined || input.unitCostCentavos === null) {
      throw new AppError("invalid_input", "unitCostCentavos is required for receive");
    }
    requireInteger(input.unitCostCentavos, "unitCostCentavos");
  } else if (input.unitCostCentavos !== undefined && input.unitCostCentavos !== null) {
    requireInteger(input.unitCostCentavos, "unitCostCentavos");
  }
  if (input.type === "return" && !trimmed(input.lotId) && !trimmed(input.lot?.lotCode)) {
    throw new AppError("invalid_input", "A lot is required for a return");
  }
  if (input.lot?.supplierId !== undefined && typeof input.lot.supplierId !== "string") {
    throw new AppError("invalid_input", "supplierId must be a string");
  }
  validIso(input.occurredAt, "occurredAt");
  validIso(input.lot?.expiresAt, "expiresAt");
}

export function createMovement(input: MovementInput): { movement: Movement; duplicate?: boolean } {
  const idempotencyKey = trimmed(input.idempotencyKey);
  if (!idempotencyKey) {
    throw new AppError("invalid_input", "idempotencyKey is required");
  }
  const db = getDb();
  const requestHash = hashRequest(idempotencyPayload(input));

  return transaction(() => {
    const existing = db
      .prepare("SELECT request_hash, response_json FROM idempotency_keys WHERE key = ?")
      .get(idempotencyKey) as { request_hash: string; response_json: string } | undefined;
    if (existing) {
      if (existing.request_hash !== requestHash) {
        throw new AppError(
          "idempotency_reuse",
          "Idempotency key reused with a different payload",
          409,
        );
      }
      const movement = JSON.parse(existing.response_json) as Movement;
      return { movement, duplicate: true };
    }

    // A key that is not known yet must identify a valid movement.
    validateMovementInput(input);
    const productId = trimmed(input.productId);
    const productRow = db
      .prepare("SELECT * FROM products WHERE id = ? AND is_active = 1")
      .get(productId) as Record<string, unknown> | undefined;
    if (!productRow) throw new AppError("not_found", "Product not found", 404);

    const at = input.occurredAt ? new Date(input.occurredAt).toISOString() : nowIso();
    let lotId = trimmed(input.lotId) || undefined;
    let lotRow: Record<string, unknown> | undefined;
    // Cost is authoritative only for inbound stock. Issue/waste/return use the
    // lot's recorded cost so a client cannot rewrite historical valuation.
    const costAllowed =
      input.type === "receive" || (input.type === "adjust" && input.direction === "in");
    let unitCost: number | undefined =
      !costAllowed || input.unitCostCentavos === undefined || input.unitCostCentavos === null
        ? undefined
        : requireInteger(input.unitCostCentavos, "unitCostCentavos");

    if (input.type === "receive" || input.type === "return") {
      if (lotId) {
        lotRow = findLotForProduct(lotId, productId);
      } else {
        const lotCode = trimmed(input.lot?.lotCode);
        if (!lotCode) {
          throw new AppError("invalid_input", "A lot is required to receive stock");
        }
        const existingLot = db
          .prepare("SELECT * FROM lots WHERE product_id = ? AND lot_code = ?")
          .get(productId, lotCode) as Record<string, unknown> | undefined;
        if (existingLot) {
          lotRow = existingLot;
          lotId = String(existingLot.id);
        } else {
          const supplierId = assertSupplier(input.lot?.supplierId);
          const cost = unitCost ?? Math.max(0, int(productRow.default_cost_centavos));
          const expiresAt = input.lot?.expiresAt
            ? new Date(input.lot.expiresAt).toISOString()
            : null;
          lotId = randomUUID();
          db.prepare(
            `INSERT INTO lots (id, product_id, supplier_id, lot_code, received_at, expires_at, unit_cost_centavos, created_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
          ).run(lotId, productId, supplierId, lotCode, at, expiresAt, cost, nowIso());
          lotRow = { id: lotId, unit_cost_centavos: cost };
          unitCost = cost;
        }
      }
    } else if (input.type === "adjust" && input.direction === "in" && !lotId) {
      const cost = unitCost ?? Math.max(0, int(productRow.default_cost_centavos));
      lotId = randomUUID();
      db.prepare(
        `INSERT INTO lots (id, product_id, supplier_id, lot_code, received_at, expires_at, unit_cost_centavos, created_at)
         VALUES (?, ?, NULL, ?, ?, NULL, ?, ?)`,
      ).run(lotId, productId, `ADJ-${at.slice(0, 10)}-${lotId.slice(0, 6)}`, at, cost, nowIso());
      lotRow = { id: lotId, unit_cost_centavos: cost };
      unitCost = cost;
    } else if (!lotId) {
      const fefo = fefoLot(productId, input.quantityMilli);
      lotId = fefo.id;
      lotRow = { id: fefo.id, unit_cost_centavos: fefo.unitCostCentavos };
    } else {
      lotRow = findLotForProduct(lotId, productId);
    }

    if (unitCost === undefined && lotRow) {
      unitCost = int(lotRow.unit_cost_centavos);
    }

    const direction =
      input.type === "receive" || input.type === "return"
        ? 1
        : input.type === "issue" || input.type === "waste"
          ? -1
          : input.direction === "in"
            ? 1
            : -1;
    const signed = direction * input.quantityMilli;

    if (signed < 0) {
      if (!lotId) {
        throw new AppError("insufficient_stock", "No lot available for this movement", 409, {
          availableMilli: 0,
        });
      }
      const available = lotStock(lotId);
      if (available + signed < 0) {
        throw new AppError("insufficient_stock", "Not enough stock in this lot", 409, {
          availableMilli: available,
        });
      }
    }

    const id = randomUUID();
    db.prepare(
      `INSERT INTO movements
       (id, lot_id, product_id, type, quantity_milli, unit_cost_centavos, reason, note, reference, occurred_at, created_by, idempotency_key, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    ).run(
      id,
      lotId ?? null,
      productId,
      input.type,
      signed,
      unitCost ?? null,
      trimmed(input.reason) || null,
      trimmed(input.note) || null,
      trimmed(input.reference) || null,
      at,
      trimmed(input.createdBy) || "Admin",
      idempotencyKey,
      nowIso(),
    );
    db.prepare("UPDATE products SET updated_at = ? WHERE id = ?").run(nowIso(), productId);

    const movement = getMovementRow(id);
    db.prepare(
      "INSERT INTO idempotency_keys (key, request_hash, response_json, created_at) VALUES (?, ?, ?, ?)",
    ).run(idempotencyKey, requestHash, JSON.stringify(movement), nowIso());
    return { movement };
  });
}

export function syncMovements(inputs: MovementInput[]): SyncResult[] {
  return inputs.map((input) => {
    try {
      const result = createMovement(input);
      return {
        idempotencyKey: input.idempotencyKey,
        status: result.duplicate ? "duplicate" : "synced",
        movement: result.movement,
      };
    } catch (error) {
      if (error instanceof AppError) {
        return {
          idempotencyKey: input.idempotencyKey,
          status:
            error.code === "insufficient_stock" ||
            error.code === "conflict" ||
            error.code === "idempotency_reuse"
              ? "conflict"
              : "error",
          message: error.message,
        };
      }
      return {
        idempotencyKey: input.idempotencyKey,
        status: "error",
        message: "Unexpected error",
      };
    }
  });
}

export function getDashboard(): Dashboard {
  const db = getDb();
  const warningDays = Math.max(0, int(getSettings().expiryWarningDays ?? "3"));
  const products = listProducts({ status: "all" });
  const lowStock = products.filter((p) => p.status !== "ok").slice(0, 8);
  const now = new Date();
  const warning = new Date(now.getTime() + warningDays * 86_400_000).toISOString();
  const expiringRows = db
    .prepare(
      `SELECT v.*, s.name AS supplier_name
       FROM v_lot_stock v LEFT JOIN suppliers s ON s.id = v.supplier_id
       WHERE v.stock_milli > 0 AND v.expires_at IS NOT NULL AND v.expires_at <= ?
       ORDER BY v.expires_at LIMIT 8`,
    )
    .all(warning) as Record<string, unknown>[];
  const since = new Date(now.getTime() - 7 * 86_400_000).toISOString();
  const waste = db
    .prepare(
      `SELECT CAST((COALESCE(SUM(ABS(m.quantity_milli) * COALESCE(m.unit_cost_centavos, l.unit_cost_centavos, p.default_cost_centavos, 0)), 0) + 500) / 1000 AS INTEGER) AS value
       FROM movements m
       LEFT JOIN lots l ON l.id = m.lot_id
       LEFT JOIN products p ON p.id = m.product_id
       WHERE m.type = 'waste' AND m.occurred_at >= ?`,
    )
    .get(since) as { value: number };
  const count = db
    .prepare("SELECT COUNT(*) AS n FROM movements WHERE occurred_at >= ?")
    .get(since) as { n: number };
  const expiringTotal = db
    .prepare(
      `SELECT COUNT(*) AS n FROM v_lot_stock
       WHERE stock_milli > 0 AND expires_at IS NOT NULL AND expires_at <= ?`,
    )
    .get(warning) as { n: number };
  const breakdown = db
    .prepare(
      `SELECT category, SUM(value_centavos) AS value FROM v_product_stock
       WHERE is_active = 1 GROUP BY category ORDER BY value DESC`,
    )
    .all() as Array<{ category: string; value: number }>;

  return {
    kpis: {
      inventoryValueCentavos: products.reduce((sum, p) => sum + p.valueCentavos, 0),
      lowStockCount: products.filter((p) => p.status !== "ok").length,
      expiringCount: int(expiringTotal.n),
      waste7dCentavos: int(waste.value),
      movementCount7d: int(count.n),
    },
    lowStock,
    expiring: expiringRows.map(mapLot),
    recentMovements: listMovements({ limit: 8 }),
    categoryBreakdown: breakdown.map((row) => ({
      category: row.category,
      valueCentavos: int(row.value),
    })),
    generatedAt: nowIso(),
  };
}

export function getReports(days = 7): Report {
  const db = getDb();
  const windowDays = Math.min(90, Math.max(1, int(days)));
  const since = new Date(Date.now() - windowDays * 86_400_000).toISOString();
  const wasteByReason = db
    .prepare(
      `SELECT COALESCE(m.reason, 'unspecified') AS reason,
              SUM(ABS(m.quantity_milli)) AS quantity_milli,
              CAST((SUM(ABS(m.quantity_milli) * COALESCE(m.unit_cost_centavos, l.unit_cost_centavos, p.default_cost_centavos, 0)) + 500) / 1000 AS INTEGER) AS value_centavos
       FROM movements m
       LEFT JOIN lots l ON l.id = m.lot_id
       LEFT JOIN products p ON p.id = m.product_id
       WHERE m.type = 'waste' AND m.occurred_at >= ?
       GROUP BY COALESCE(m.reason, 'unspecified') ORDER BY value_centavos DESC`,
    )
    .all(since) as Array<{ reason: string; quantity_milli: number; value_centavos: number }>;
  const valueByCategory = db
    .prepare(
      `SELECT category, SUM(value_centavos) AS value_centavos FROM v_product_stock
       WHERE is_active = 1 GROUP BY category ORDER BY value_centavos DESC`,
    )
    .all() as Array<{ category: string; value_centavos: number }>;
  const trend = db
    .prepare(
      `SELECT substr(occurred_at, 1, 10) AS date,
              SUM(CASE WHEN type IN ('receive','return') THEN quantity_milli ELSE 0 END) AS received_milli,
              SUM(CASE WHEN type = 'issue' THEN ABS(quantity_milli) ELSE 0 END) AS issued_milli,
              SUM(CASE WHEN type = 'waste' THEN ABS(quantity_milli) ELSE 0 END) AS wasted_milli
       FROM movements WHERE occurred_at >= ?
       GROUP BY substr(occurred_at, 1, 10) ORDER BY date`,
    )
    .all(since) as Array<{
    date: string;
    received_milli: number;
    issued_milli: number;
    wasted_milli: number;
  }>;
  const topWaste = db
    .prepare(
      `SELECT m.product_id, p.name, SUM(ABS(m.quantity_milli)) AS quantity_milli,
              CAST((SUM(ABS(m.quantity_milli) * COALESCE(m.unit_cost_centavos, l.unit_cost_centavos, p.default_cost_centavos, 0)) + 500) / 1000 AS INTEGER) AS value_centavos
       FROM movements m
       JOIN products p ON p.id = m.product_id
       LEFT JOIN lots l ON l.id = m.lot_id
       WHERE m.type = 'waste' AND m.occurred_at >= ?
       GROUP BY m.product_id, p.name ORDER BY value_centavos DESC LIMIT 5`,
    )
    .all(since) as Array<{
    product_id: string;
    name: string;
    quantity_milli: number;
    value_centavos: number;
  }>;
  const totals = db
    .prepare(
      `SELECT
        CAST((SUM(CASE WHEN m.type IN ('receive','return') THEN m.quantity_milli * COALESCE(m.unit_cost_centavos, l.unit_cost_centavos, p.default_cost_centavos, 0) ELSE 0 END) + 500) / 1000 AS INTEGER) AS received,
        CAST((SUM(CASE WHEN m.type = 'waste' THEN ABS(m.quantity_milli) * COALESCE(m.unit_cost_centavos, l.unit_cost_centavos, p.default_cost_centavos, 0) ELSE 0 END) + 500) / 1000 AS INTEGER) AS wasted,
        CAST((SUM(CASE WHEN m.type = 'issue' THEN ABS(m.quantity_milli) * COALESCE(m.unit_cost_centavos, l.unit_cost_centavos, p.default_cost_centavos, 0) ELSE 0 END) + 500) / 1000 AS INTEGER) AS issued
       FROM movements m
       LEFT JOIN lots l ON l.id = m.lot_id
       LEFT JOIN products p ON p.id = m.product_id
       WHERE m.occurred_at >= ?`,
    )
    .get(since) as { received: number; wasted: number; issued: number };

  return {
    days: windowDays,
    wasteByReason: wasteByReason.map((row) => ({
      reason: row.reason,
      quantityMilli: int(row.quantity_milli),
      valueCentavos: int(row.value_centavos),
    })),
    valueByCategory: valueByCategory.map((row) => ({
      category: row.category,
      valueCentavos: int(row.value_centavos),
    })),
    movementTrend: trend.map((row) => ({
      date: row.date,
      receivedMilli: int(row.received_milli),
      issuedMilli: int(row.issued_milli),
      wastedMilli: int(row.wasted_milli),
    })),
    topWasteProducts: topWaste.map((row) => ({
      productId: row.product_id,
      name: row.name,
      quantityMilli: int(row.quantity_milli),
      valueCentavos: int(row.value_centavos),
    })),
    totals: {
      receivedCentavos: int(totals.received),
      wastedCentavos: int(totals.wasted),
      issuedCentavos: int(totals.issued),
    },
    generatedAt: nowIso(),
  };
}

export function getSettings(): Record<string, string> {
  const rows = getDb().prepare("SELECT key, value FROM settings").all() as Array<{
    key: string;
    value: string;
  }>;
  return Object.fromEntries(rows.map((row) => [row.key, row.value]));
}

function validateSetting(key: string, value: string): string {
  if (key === "storeName") {
    const trimmedValue = value.trim();
    if (trimmedValue.length === 0 || trimmedValue.length > 120) {
      throw new AppError("invalid_input", "storeName must be 1–120 characters");
    }
    return trimmedValue;
  }
  if (key === "currency") {
    const code = value.trim().toUpperCase();
    if (!/^[A-Z]{3}$/.test(code)) {
      throw new AppError("invalid_input", "currency must be a three-letter code");
    }
    return code;
  }
  if (key === "lowStockDefaultMilli") {
    if (!/^\d+$/.test(value.trim())) {
      throw new AppError("invalid_input", "lowStockDefaultMilli must be a non-negative integer");
    }
    return value.trim();
  }
  if (key === "expiryWarningDays") {
    if (!/^\d+$/.test(value.trim())) {
      throw new AppError("invalid_input", "expiryWarningDays must be a positive integer");
    }
    const days = Number(value.trim());
    if (days < 1 || days > 365) {
      throw new AppError("invalid_input", "expiryWarningDays must be between 1 and 365");
    }
    return String(days);
  }
  throw new AppError("invalid_input", `Unknown setting: ${key}`);
}

export function updateSettings(values: Record<string, string>): Record<string, string> {
  const allowed = ["storeName", "currency", "lowStockDefaultMilli", "expiryWarningDays"];
  const db = getDb();
  transaction(() => {
    const statement = db.prepare(
      "INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value",
    );
    for (const key of allowed) {
      if (values[key] !== undefined) {
        statement.run(key, validateSetting(key, String(values[key])));
      }
    }
  });
  return getSettings();
}

export function getCatalog(): Catalog {
  const db = getDb();
  const lots = db
    .prepare(
      `SELECT v.*, s.name AS supplier_name FROM v_lot_stock v
       LEFT JOIN suppliers s ON s.id = v.supplier_id
       WHERE v.stock_milli > 0 ORDER BY v.expires_at IS NULL, v.expires_at`,
    )
    .all() as Record<string, unknown>[];
  const versionRow = db
    .prepare(
      `SELECT MAX(value) AS version FROM (
         SELECT MAX(updated_at) AS value FROM products
         UNION ALL SELECT MAX(created_at) AS value FROM movements
       )`,
    )
    .get() as { version: string | null };
  return {
    products: listProducts({ status: "all" }),
    lots: lots.map(mapLot),
    suppliers: listSuppliers(),
    settings: getSettings(),
    serverTime: nowIso(),
    version: versionRow.version ?? nowIso(),
  };
}

export function getHealth(): { ok: true; version: string; db: "ok"; time: string } {
  getDb().prepare("SELECT 1").get();
  return { ok: true, version: "0.1.0", db: "ok", time: nowIso() };
}
