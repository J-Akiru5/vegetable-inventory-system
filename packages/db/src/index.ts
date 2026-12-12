import { createHash, randomUUID } from "node:crypto";
import {
  bool,
  getDb,
  int,
  milliValueCentavos,
  nowIso,
  optionalInteger,
  requireInteger,
  stableStringify,
  text,
  transaction,
  trimmed,
  validIso,
} from "./core";
import { normalizePageRequest, type PageRequest, type PageResult } from "./pagination";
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

export * from "./ai";
export * from "./core";
export * from "./pagination";
export * from "./tenant";
export * from "./types";

const UNITS: Unit[] = ["kg", "g", "piece", "crate", "bunch"];
const MOVEMENT_TYPES: Movement["type"][] = ["receive", "issue", "waste", "adjust", "return"];

function hashRequest(value: unknown): string {
  return createHash("sha256").update(stableStringify(value)).digest("hex");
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

function getProductSummary(orgId: string, id: string): Product {
  const row = getDb()
    .prepare("SELECT * FROM v_product_stock WHERE id = ? AND org_id = ?")
    .get(id, orgId) as Record<string, unknown> | undefined;
  if (!row) throw new AppError("not_found", "Product not found", 404);
  return mapProduct(row);
}

interface SqlFilter {
  clauses: string[];
  params: Array<string | number>;
}

function productFilter(orgId: string, filter: ProductFilter): SqlFilter {
  const clauses: string[] = ["org_id = ?", "is_active = 1"];
  const params: Array<string | number> = [orgId];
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
  return { clauses, params };
}

export function listProducts(orgId: string, filter: ProductFilter = {}): Product[] {
  const { clauses, params } = productFilter(orgId, filter);
  const rows = getDb()
    .prepare(
      `SELECT * FROM v_product_stock WHERE ${clauses.join(" AND ")}
       ORDER BY name COLLATE NOCASE, sku COLLATE NOCASE, id`,
    )
    .all(...params) as Record<string, unknown>[];
  return rows.map(mapProduct);
}

export interface ProductPage extends PageResult<Product> {
  filteredValueCentavos: number;
  categories: string[];
}

export function listProductCategories(orgId: string): string[] {
  const rows = getDb()
    .prepare(
      `SELECT DISTINCT category FROM v_product_stock
       WHERE org_id = ? AND is_active = 1
       ORDER BY category COLLATE NOCASE`,
    )
    .all(orgId) as Array<{ category: string }>;
  return rows.map((row) => String(row.category));
}

export function listProductsPage(
  orgId: string,
  filter: ProductFilter = {},
  pageRequest: PageRequest = {},
): ProductPage {
  const { page, pageSize, limit, offset } = normalizePageRequest(pageRequest);
  const { clauses, params } = productFilter(orgId, filter);
  const where = clauses.join(" AND ");
  const summary = getDb()
    .prepare(
      `SELECT COUNT(*) AS total, COALESCE(SUM(value_centavos), 0) AS value_centavos
       FROM v_product_stock WHERE ${where}`,
    )
    .get(...params) as { total: number; value_centavos: number };
  const rows = getDb()
    .prepare(
      `SELECT * FROM v_product_stock WHERE ${where}
       ORDER BY name COLLATE NOCASE, sku COLLATE NOCASE, id
       LIMIT ? OFFSET ?`,
    )
    .all(...params, limit, offset) as Record<string, unknown>[];
  return {
    items: rows.map(mapProduct),
    total: int(summary.total),
    page,
    pageSize,
    filteredValueCentavos: int(summary.value_centavos),
    categories: listProductCategories(orgId),
  };
}

export function getProduct(
  orgId: string,
  id: string,
): {
  product: Product;
  lots: Lot[];
  movements: Movement[];
} {
  const product = getProductSummary(orgId, id);
  const lots = getDb()
    .prepare(
      `SELECT v.*, s.name AS supplier_name
       FROM v_lot_stock v
       LEFT JOIN suppliers s ON s.id = v.supplier_id AND s.org_id = v.org_id
       WHERE v.org_id = ? AND v.product_id = ?
       ORDER BY (v.expires_at IS NULL), v.expires_at, v.received_at, v.lot_code`,
    )
    .all(orgId, id) as Record<string, unknown>[];
  const movements = getDb()
    .prepare(
      `SELECT m.*, p.name AS product_name
       FROM movements m JOIN products p ON p.id = m.product_id AND p.org_id = m.org_id
       WHERE m.org_id = ? AND m.product_id = ?
       ORDER BY m.occurred_at DESC, m.created_at DESC, m.id DESC LIMIT 100`,
    )
    .all(orgId, id) as Record<string, unknown>[];
  return { product, lots: lots.map(mapLot), movements: movements.map(mapMovement) };
}

export function createProduct(orgId: string, input: ProductInput): Product {
  if (!UNITS.includes(input.unit)) throw new AppError("invalid_input", "Invalid unit");
  const sku = input.sku?.trim();
  const name = input.name?.trim();
  const category = input.category?.trim();
  if (!sku || !name || !category) {
    throw new AppError("invalid_input", "SKU, name and category are required");
  }
  const defaultReorder = int(getSettings(orgId).lowStockDefaultMilli ?? 0);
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
         (id, org_id, sku, barcode, name, category, unit, reorder_point_milli, shelf_life_days, default_cost_centavos, is_active, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?)`,
      )
      .run(
        id,
        orgId,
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
    if (String(error).includes("products.sku") || String(error).includes("UNIQUE")) {
      throw new AppError("conflict", "SKU already exists", 409);
    }
    throw error;
  }
  return getProductSummary(orgId, id);
}

export function updateProduct(orgId: string, id: string, patch: ProductPatch): Product {
  getProductSummary(orgId, id);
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
  if (fields.length === 0) return getProductSummary(orgId, id);
  add("updated_at", nowIso());
  values.push(id, orgId);
  try {
    getDb()
      .prepare(`UPDATE products SET ${fields.join(", ")} WHERE id = ? AND org_id = ?`)
      .run(...values);
  } catch (error) {
    if (String(error).includes("products.barcode")) {
      throw new AppError("conflict", "Barcode already exists", 409);
    }
    if (String(error).includes("products.sku") || String(error).includes("UNIQUE")) {
      throw new AppError("conflict", "SKU already exists", 409);
    }
    throw error;
  }
  return getProductSummary(orgId, id);
}

export function listSuppliers(orgId: string): Supplier[] {
  const rows = getDb()
    .prepare(
      `SELECT s.*, COUNT(l.id) AS lot_count
       FROM suppliers s
       LEFT JOIN lots l ON l.supplier_id = s.id AND l.org_id = s.org_id
       WHERE s.org_id = ? AND s.is_active = 1
       GROUP BY s.id ORDER BY s.name COLLATE NOCASE`,
    )
    .all(orgId) as Record<string, unknown>[];
  return rows.map(mapSupplier);
}

export function createSupplier(orgId: string, input: SupplierInput): Supplier {
  const name = input.name?.trim();
  if (!name) throw new AppError("invalid_input", "Supplier name is required");
  const id = randomUUID();
  getDb()
    .prepare(
      `INSERT INTO suppliers (id, org_id, name, contact_name, phone, notes, is_active, created_at)
       VALUES (?, ?, ?, ?, ?, ?, 1, ?)`,
    )
    .run(
      id,
      orgId,
      name,
      input.contactName?.trim() || null,
      input.phone?.trim() || null,
      input.notes?.trim() || null,
      nowIso(),
    );
  const row = getDb()
    .prepare("SELECT * FROM suppliers WHERE id = ? AND org_id = ?")
    .get(id, orgId) as Record<string, unknown>;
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

function movementFilter(orgId: string, filter: MovementFilter): SqlFilter {
  const clauses: string[] = ["m.org_id = ?"];
  const params: Array<string | number> = [orgId];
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
  return { clauses, params };
}

export function listMovements(orgId: string, filter: MovementFilter = {}): Movement[] {
  const { clauses, params } = movementFilter(orgId, filter);
  const limit = Math.min(500, Math.max(1, int(filter.limit ?? 100)));
  const rows = getDb()
    .prepare(
      `SELECT m.*, p.name AS product_name
       FROM movements m JOIN products p ON p.id = m.product_id AND p.org_id = m.org_id
       WHERE ${clauses.join(" AND ")}
       ORDER BY m.occurred_at DESC, m.created_at DESC, m.id DESC LIMIT ?`,
    )
    .all(...params, limit) as Record<string, unknown>[];
  return rows.map(mapMovement);
}

export function listMovementsPage(
  orgId: string,
  filter: MovementFilter = {},
  pageRequest: PageRequest = {},
  maxPageSize = 100,
): PageResult<Movement> {
  const { page, pageSize, limit, offset } = normalizePageRequest(pageRequest, maxPageSize);
  const { clauses, params } = movementFilter(orgId, filter);
  const where = clauses.join(" AND ");
  const totalRow = getDb()
    .prepare(`SELECT COUNT(*) AS total FROM movements m WHERE ${where}`)
    .get(...params) as { total: number };
  const rows = getDb()
    .prepare(
      `SELECT m.*, p.name AS product_name
       FROM movements m JOIN products p ON p.id = m.product_id AND p.org_id = m.org_id
       WHERE ${where}
       ORDER BY m.occurred_at DESC, m.created_at DESC, m.id DESC
       LIMIT ? OFFSET ?`,
    )
    .all(...params, limit, offset) as Record<string, unknown>[];
  return {
    items: rows.map(mapMovement),
    total: int(totalRow.total),
    page,
    pageSize,
  };
}

function getMovementRow(orgId: string, id: string): Movement {
  const row = getDb()
    .prepare(
      `SELECT m.*, p.name AS product_name
       FROM movements m JOIN products p ON p.id = m.product_id AND p.org_id = m.org_id
       WHERE m.id = ? AND m.org_id = ?`,
    )
    .get(id, orgId) as Record<string, unknown> | undefined;
  if (!row) throw new AppError("not_found", "Movement not found", 404);
  return mapMovement(row);
}

function lotStock(orgId: string, lotId: string): number {
  const row = getDb()
    .prepare(
      "SELECT COALESCE(SUM(quantity_milli), 0) AS stock FROM movements WHERE org_id = ? AND lot_id = ?",
    )
    .get(orgId, lotId) as { stock: number };
  return int(row.stock);
}

function findLotForProduct(
  orgId: string,
  lotId: string,
  productId: string,
): Record<string, unknown> {
  const lot = getDb().prepare("SELECT * FROM lots WHERE id = ? AND org_id = ?").get(lotId, orgId) as
    | Record<string, unknown>
    | undefined;
  if (!lot) throw new AppError("not_found", "Lot not found", 404);
  if (String(lot.product_id) !== productId) {
    throw new AppError("invalid_input", "Lot does not belong to this product");
  }
  return lot;
}

function assertSupplier(orgId: string, supplierId: string | undefined | null): string | null {
  const id = trimmed(supplierId);
  if (!id) return null;
  const row = getDb()
    .prepare("SELECT id FROM suppliers WHERE id = ? AND org_id = ? AND is_active = 1")
    .get(id, orgId) as { id: string } | undefined;
  if (!row) throw new AppError("invalid_input", "Supplier not found");
  return id;
}

interface FefoLot {
  id: string;
  unitCostCentavos: number;
}

function fefoLot(orgId: string, productId: string, requiredMilli: number): FefoLot {
  const lots = getDb()
    .prepare(
      `SELECT v.lot_id, v.stock_milli, v.unit_cost_centavos
       FROM v_lot_stock v
       WHERE v.org_id = ? AND v.product_id = ? AND v.stock_milli > 0
       ORDER BY (v.expires_at IS NULL), v.expires_at, v.received_at, v.lot_id`,
    )
    .all(orgId, productId) as Array<{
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
  if (input.type === "adjust" && input.direction === undefined) {
    throw new AppError("invalid_input", 'An adjust movement requires direction "in" or "out"');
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

export function createMovement(
  orgId: string,
  input: MovementInput,
): { movement: Movement; duplicate?: boolean } {
  const idempotencyKey = trimmed(input.idempotencyKey);
  if (!idempotencyKey) {
    throw new AppError("invalid_input", "idempotencyKey is required");
  }
  const db = getDb();
  const requestHash = hashRequest(idempotencyPayload(input));

  return transaction(() => {
    const existing = db
      .prepare(
        "SELECT request_hash, response_json FROM idempotency_keys WHERE org_id = ? AND key = ?",
      )
      .get(orgId, idempotencyKey) as { request_hash: string; response_json: string } | undefined;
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

    validateMovementInput(input);
    const productId = trimmed(input.productId);
    const productRow = db
      .prepare("SELECT * FROM products WHERE id = ? AND org_id = ? AND is_active = 1")
      .get(productId, orgId) as Record<string, unknown> | undefined;
    if (!productRow) throw new AppError("not_found", "Product not found", 404);

    const at = input.occurredAt ? new Date(input.occurredAt).toISOString() : nowIso();
    let lotId = trimmed(input.lotId) || undefined;
    let lotRow: Record<string, unknown> | undefined;
    const costAllowed =
      input.type === "receive" || (input.type === "adjust" && input.direction === "in");
    let unitCost: number | undefined =
      !costAllowed || input.unitCostCentavos === undefined || input.unitCostCentavos === null
        ? undefined
        : requireInteger(input.unitCostCentavos, "unitCostCentavos");

    if (input.type === "receive" || input.type === "return") {
      if (lotId) {
        lotRow = findLotForProduct(orgId, lotId, productId);
      } else {
        const lotCode = trimmed(input.lot?.lotCode);
        if (!lotCode) {
          throw new AppError("invalid_input", "A lot is required to receive stock");
        }
        const existingLot = db
          .prepare("SELECT * FROM lots WHERE org_id = ? AND product_id = ? AND lot_code = ?")
          .get(orgId, productId, lotCode) as Record<string, unknown> | undefined;
        if (existingLot) {
          lotRow = existingLot;
          lotId = String(existingLot.id);
        } else {
          const supplierId = assertSupplier(orgId, input.lot?.supplierId);
          const cost = unitCost ?? Math.max(0, int(productRow.default_cost_centavos));
          const expiresAt = input.lot?.expiresAt
            ? new Date(input.lot.expiresAt).toISOString()
            : null;
          lotId = randomUUID();
          db.prepare(
            `INSERT INTO lots (id, org_id, product_id, supplier_id, lot_code, received_at, expires_at, unit_cost_centavos, created_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          ).run(lotId, orgId, productId, supplierId, lotCode, at, expiresAt, cost, nowIso());
          lotRow = { id: lotId, unit_cost_centavos: cost };
          unitCost = cost;
        }
      }
    } else if (input.type === "adjust" && input.direction === "in" && !lotId) {
      const cost = unitCost ?? Math.max(0, int(productRow.default_cost_centavos));
      lotId = randomUUID();
      db.prepare(
        `INSERT INTO lots (id, org_id, product_id, supplier_id, lot_code, received_at, expires_at, unit_cost_centavos, created_at)
         VALUES (?, ?, ?, NULL, ?, ?, NULL, ?, ?)`,
      ).run(
        lotId,
        orgId,
        productId,
        `ADJ-${at.slice(0, 10)}-${lotId.slice(0, 6)}`,
        at,
        cost,
        nowIso(),
      );
      lotRow = { id: lotId, unit_cost_centavos: cost };
      unitCost = cost;
    } else if (!lotId) {
      const fefo = fefoLot(orgId, productId, input.quantityMilli);
      lotId = fefo.id;
      lotRow = { id: fefo.id, unit_cost_centavos: fefo.unitCostCentavos };
    } else {
      lotRow = findLotForProduct(orgId, lotId, productId);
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
      const available = lotStock(orgId, lotId);
      if (available + signed < 0) {
        throw new AppError("insufficient_stock", "Not enough stock in this lot", 409, {
          availableMilli: available,
        });
      }
    }

    const id = randomUUID();
    db.prepare(
      `INSERT INTO movements
       (id, org_id, lot_id, product_id, type, quantity_milli, unit_cost_centavos, reason, note, reference, occurred_at, created_by, idempotency_key, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    ).run(
      id,
      orgId,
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
    db.prepare("UPDATE products SET updated_at = ? WHERE id = ? AND org_id = ?").run(
      nowIso(),
      productId,
      orgId,
    );

    const movement = getMovementRow(orgId, id);
    db.prepare(
      "INSERT INTO idempotency_keys (org_id, key, request_hash, response_json, created_at) VALUES (?, ?, ?, ?, ?)",
    ).run(orgId, idempotencyKey, requestHash, JSON.stringify(movement), nowIso());
    return { movement };
  });
}

export function syncMovements(orgId: string, inputs: MovementInput[]): SyncResult[] {
  return inputs.map((input) => {
    try {
      const result = createMovement(orgId, input);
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

export function getDashboard(orgId: string): Dashboard {
  const db = getDb();
  const warningDays = Math.max(0, int(getSettings(orgId).expiryWarningDays ?? "3"));
  const products = listProducts(orgId, { status: "all" });
  const lowStock = products.filter((p) => p.status !== "ok").slice(0, 8);
  const now = new Date();
  const warning = new Date(now.getTime() + warningDays * 86_400_000).toISOString();
  const expiringRows = db
    .prepare(
      `SELECT v.*, s.name AS supplier_name
       FROM v_lot_stock v LEFT JOIN suppliers s ON s.id = v.supplier_id AND s.org_id = v.org_id
       WHERE v.org_id = ? AND v.stock_milli > 0 AND v.expires_at IS NOT NULL AND v.expires_at <= ?
       ORDER BY v.expires_at LIMIT 8`,
    )
    .all(orgId, warning) as Record<string, unknown>[];
  const since = new Date(now.getTime() - 7 * 86_400_000).toISOString();
  const waste = db
    .prepare(
      `SELECT CAST((COALESCE(SUM(ABS(m.quantity_milli) * COALESCE(m.unit_cost_centavos, l.unit_cost_centavos, p.default_cost_centavos, 0)), 0) + 500) / 1000 AS INTEGER) AS value
       FROM movements m
       LEFT JOIN lots l ON l.id = m.lot_id AND l.org_id = m.org_id
       LEFT JOIN products p ON p.id = m.product_id AND p.org_id = m.org_id
       WHERE m.org_id = ? AND m.type = 'waste' AND m.occurred_at >= ?`,
    )
    .get(orgId, since) as { value: number };
  const count = db
    .prepare("SELECT COUNT(*) AS n FROM movements WHERE org_id = ? AND occurred_at >= ?")
    .get(orgId, since) as { n: number };
  const expiringTotal = db
    .prepare(
      `SELECT COUNT(*) AS n FROM v_lot_stock
       WHERE org_id = ? AND stock_milli > 0 AND expires_at IS NOT NULL AND expires_at <= ?`,
    )
    .get(orgId, warning) as { n: number };
  const breakdown = db
    .prepare(
      `SELECT category, SUM(value_centavos) AS value FROM v_product_stock
       WHERE org_id = ? AND is_active = 1 GROUP BY category ORDER BY value DESC`,
    )
    .all(orgId) as Array<{ category: string; value: number }>;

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
    recentMovements: listMovements(orgId, { limit: 8 }),
    categoryBreakdown: breakdown.map((row) => ({
      category: row.category,
      valueCentavos: int(row.value),
    })),
    generatedAt: nowIso(),
  };
}

export function getReports(orgId: string, days = 7): Report {
  const db = getDb();
  const windowDays = Math.min(90, Math.max(1, int(days)));
  const since = new Date(Date.now() - windowDays * 86_400_000).toISOString();
  const wasteByReason = db
    .prepare(
      `SELECT COALESCE(m.reason, 'unspecified') AS reason,
              SUM(ABS(m.quantity_milli)) AS quantity_milli,
              CAST((SUM(ABS(m.quantity_milli) * COALESCE(m.unit_cost_centavos, l.unit_cost_centavos, p.default_cost_centavos, 0)) + 500) / 1000 AS INTEGER) AS value_centavos
       FROM movements m
       LEFT JOIN lots l ON l.id = m.lot_id AND l.org_id = m.org_id
       LEFT JOIN products p ON p.id = m.product_id AND p.org_id = m.org_id
       WHERE m.org_id = ? AND m.type = 'waste' AND m.occurred_at >= ?
       GROUP BY COALESCE(m.reason, 'unspecified') ORDER BY value_centavos DESC`,
    )
    .all(orgId, since) as Array<{ reason: string; quantity_milli: number; value_centavos: number }>;
  const valueByCategory = db
    .prepare(
      `SELECT category, SUM(value_centavos) AS value_centavos FROM v_product_stock
       WHERE org_id = ? AND is_active = 1 GROUP BY category ORDER BY value_centavos DESC`,
    )
    .all(orgId) as Array<{ category: string; value_centavos: number }>;
  const trend = db
    .prepare(
      `SELECT substr(occurred_at, 1, 10) AS date,
              SUM(CASE WHEN type IN ('receive','return') THEN quantity_milli ELSE 0 END) AS received_milli,
              SUM(CASE WHEN type = 'issue' THEN ABS(quantity_milli) ELSE 0 END) AS issued_milli,
              SUM(CASE WHEN type = 'waste' THEN ABS(quantity_milli) ELSE 0 END) AS wasted_milli
       FROM movements WHERE org_id = ? AND occurred_at >= ?
       GROUP BY substr(occurred_at, 1, 10) ORDER BY date`,
    )
    .all(orgId, since) as Array<{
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
       JOIN products p ON p.id = m.product_id AND p.org_id = m.org_id
       LEFT JOIN lots l ON l.id = m.lot_id AND l.org_id = m.org_id
       WHERE m.org_id = ? AND m.type = 'waste' AND m.occurred_at >= ?
       GROUP BY m.product_id, p.name ORDER BY value_centavos DESC LIMIT 5`,
    )
    .all(orgId, since) as Array<{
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
       LEFT JOIN lots l ON l.id = m.lot_id AND l.org_id = m.org_id
       LEFT JOIN products p ON p.id = m.product_id AND p.org_id = m.org_id
       WHERE m.org_id = ? AND m.occurred_at >= ?`,
    )
    .get(orgId, since) as { received: number; wasted: number; issued: number };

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

export function getSettings(orgId: string): Record<string, string> {
  const rows = getDb()
    .prepare("SELECT key, value FROM settings WHERE org_id = ?")
    .all(orgId) as Array<{ key: string; value: string }>;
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

export function updateSettings(
  orgId: string,
  values: Record<string, string>,
): Record<string, string> {
  const allowed = ["storeName", "currency", "lowStockDefaultMilli", "expiryWarningDays"];
  const db = getDb();
  transaction(() => {
    const statement = db.prepare(
      `INSERT INTO settings (org_id, key, value) VALUES (?, ?, ?)
       ON CONFLICT(org_id, key) DO UPDATE SET value = excluded.value`,
    );
    for (const key of allowed) {
      if (values[key] !== undefined) {
        statement.run(orgId, key, validateSetting(key, String(values[key])));
      }
    }
  });
  return getSettings(orgId);
}

export function getCatalog(orgId: string): Catalog {
  const db = getDb();
  const lots = db
    .prepare(
      `SELECT v.*, s.name AS supplier_name FROM v_lot_stock v
       LEFT JOIN suppliers s ON s.id = v.supplier_id AND s.org_id = v.org_id
       WHERE v.org_id = ? AND v.stock_milli > 0
       ORDER BY v.expires_at IS NULL, v.expires_at`,
    )
    .all(orgId) as Record<string, unknown>[];
  const versionRow = db
    .prepare(
      `SELECT MAX(value) AS version FROM (
         SELECT MAX(updated_at) AS value FROM products WHERE org_id = ?
         UNION ALL SELECT MAX(created_at) AS value FROM movements WHERE org_id = ?
       )`,
    )
    .get(orgId, orgId) as { version: string | null };
  return {
    products: listProducts(orgId, { status: "all" }),
    lots: lots.map(mapLot),
    suppliers: listSuppliers(orgId),
    settings: getSettings(orgId),
    serverTime: nowIso(),
    version: versionRow.version ?? nowIso(),
  };
}

export function getHealth(): { ok: true; version: string; db: "ok"; time: string } {
  getDb().prepare("SELECT 1").get();
  return { ok: true, version: "0.2.0", db: "ok", time: nowIso() };
}
