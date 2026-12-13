import { createHash, randomUUID } from "node:crypto";
import {
  bool,
  int,
  milliValueCentavos,
  nowIso,
  optionalInteger,
  requireInteger,
  stableStringify,
  text,
  trimmed,
  validIso,
} from "./core";
import { normalizePageRequest, type PageRequest, type PageResult } from "./pagination";
import {
  isUniqueViolation,
  paramList,
  pgErrorCode,
  query,
  type SqlExecutor,
  withTransaction,
} from "./pg";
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
export * from "./data-transfer";
export * from "./documents";
export * from "./pagination";
export * from "./pg";
export * from "./tenant";
export * from "./types";

const UNITS: Unit[] = ["kg", "g", "piece", "crate", "bunch"];
const MOVEMENT_TYPES: Movement["type"][] = ["receive", "issue", "waste", "adjust", "return"];

// The view aliases and text timestamps keep the row mappers identical to the
// previous SQLite implementation; only the driver and placeholders changed.
type Row = Record<string, unknown>;

function hashRequest(value: unknown): string {
  return createHash("sha256").update(stableStringify(value)).digest("hex");
}

function mapProduct(row: Row): Product {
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

function mapLot(row: Row): Lot {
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

function mapSupplier(row: Row): Supplier {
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

function mapMovement(row: Row): Movement {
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

async function getProductSummary(orgId: string, id: string): Promise<Product> {
  const rows = await query("SELECT * FROM v_product_stock WHERE id = $1 AND org_id = $2", [
    id,
    orgId,
  ]);
  const row = rows[0];
  if (!row) throw new AppError("not_found", "Product not found", 404);
  return mapProduct(row);
}

interface SqlFilter {
  clauses: string[];
  params: unknown[];
}

function productFilter(orgId: string, filter: ProductFilter): SqlFilter {
  const params = paramList();
  const clauses: string[] = [`org_id = ${params.add(orgId)}`, "is_active = 1"];
  if (filter.q?.trim()) {
    const escaped = filter.q.trim().replace(/[!%_]/g, (char) => `!${char}`);
    const like = `%${escaped}%`;
    const matches = [
      `lower(name) LIKE lower(${params.add(like)}) ESCAPE '!'`,
      `lower(sku) LIKE lower(${params.add(like)}) ESCAPE '!'`,
      `lower(coalesce(barcode, '')) LIKE lower(${params.add(like)}) ESCAPE '!'`,
    ];
    clauses.push(`(${matches.join(" OR ")})`);
  }
  if (filter.category && filter.category !== "all") {
    clauses.push(`category = ${params.add(filter.category)}`);
  }
  if (filter.status && filter.status !== "all") {
    clauses.push(`status = ${params.add(filter.status)}`);
  }
  return { clauses, params: params.values };
}

export async function listProducts(orgId: string, filter: ProductFilter = {}): Promise<Product[]> {
  const { clauses, params } = productFilter(orgId, filter);
  const rows = await query(
    `SELECT * FROM v_product_stock WHERE ${clauses.join(" AND ")}
     ORDER BY lower(name), lower(sku), id`,
    params,
  );
  return rows.map(mapProduct);
}

export interface ProductPage extends PageResult<Product> {
  filteredValueCentavos: number;
  categories: string[];
}

export async function listProductCategories(orgId: string): Promise<string[]> {
  const rows = await query(
    `SELECT category FROM v_product_stock
     WHERE org_id = $1 AND is_active = 1
     GROUP BY category
     ORDER BY lower(category)`,
    [orgId],
  );
  return rows.map((row) => String(row.category));
}

export async function listProductsPage(
  orgId: string,
  filter: ProductFilter = {},
  pageRequest: PageRequest = {},
): Promise<ProductPage> {
  const { page, pageSize, limit, offset } = normalizePageRequest(pageRequest);
  const { clauses, params } = productFilter(orgId, filter);
  const where = clauses.join(" AND ");
  const pageParams = [...params, limit, offset];
  const [summaryRows, rows, categories] = await Promise.all([
    query(
      `SELECT COUNT(*) AS total, COALESCE(SUM(value_centavos), 0) AS value_centavos
       FROM v_product_stock WHERE ${where}`,
      params,
    ),
    query(
      `SELECT * FROM v_product_stock WHERE ${where}
       ORDER BY lower(name), lower(sku), id
       LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
      pageParams,
    ),
    listProductCategories(orgId),
  ]);
  const summary = summaryRows[0] ?? {};
  return {
    items: rows.map(mapProduct),
    total: int(summary.total),
    page,
    pageSize,
    filteredValueCentavos: int(summary.value_centavos),
    categories,
  };
}

export async function getProduct(
  orgId: string,
  id: string,
): Promise<{
  product: Product;
  lots: Lot[];
  movements: Movement[];
}> {
  const product = await getProductSummary(orgId, id);
  const [lots, movements] = await Promise.all([
    query(
      `SELECT v.*, s.name AS supplier_name
       FROM v_lot_stock v
       LEFT JOIN suppliers s ON s.id = v.supplier_id AND s.org_id = v.org_id
       WHERE v.org_id = $1 AND v.product_id = $2
       ORDER BY (v.expires_at IS NULL), v.expires_at, v.received_at, v.lot_code`,
      [orgId, id],
    ),
    query(
      `SELECT m.*, p.name AS product_name
       FROM movements m JOIN products p ON p.id = m.product_id AND p.org_id = m.org_id
       WHERE m.org_id = $1 AND m.product_id = $2
       ORDER BY m.occurred_at DESC, m.created_at DESC, m.id DESC LIMIT 100`,
      [orgId, id],
    ),
  ]);
  return { product, lots: lots.map(mapLot), movements: movements.map(mapMovement) };
}

function productConflict(error: unknown): never {
  if (isUniqueViolation(error, "ux_products_org_barcode")) {
    throw new AppError("conflict", "Barcode already exists", 409);
  }
  if (isUniqueViolation(error, "products_org_id_sku_key")) {
    throw new AppError("conflict", "SKU already exists", 409);
  }
  if (isUniqueViolation(error)) {
    throw new AppError("conflict", "SKU or barcode already exists", 409);
  }
  throw error;
}

export async function createProduct(orgId: string, input: ProductInput): Promise<Product> {
  if (!UNITS.includes(input.unit)) throw new AppError("invalid_input", "Invalid unit");
  const sku = input.sku?.trim();
  const name = input.name?.trim();
  const category = input.category?.trim();
  if (!sku || !name || !category) {
    throw new AppError("invalid_input", "SKU, name and category are required");
  }
  const settings = await getSettings(orgId);
  const defaultReorder = int(settings.lowStockDefaultMilli ?? 0);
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
    await query(
      `INSERT INTO products
       (id, org_id, sku, barcode, name, category, unit, reorder_point_milli, shelf_life_days, default_cost_centavos, is_active, created_at, updated_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, 1, $11, $12)`,
      [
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
      ],
    );
  } catch (error) {
    productConflict(error);
  }
  return getProductSummary(orgId, id);
}

export async function updateProduct(
  orgId: string,
  id: string,
  patch: ProductPatch,
): Promise<Product> {
  await getProductSummary(orgId, id);
  const params = paramList();
  const fields: string[] = [];
  const add = (column: string, value: string | number | null) => {
    fields.push(`${column} = ${params.add(value)}`);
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
  const idPlaceholder = params.add(id);
  const orgPlaceholder = params.add(orgId);
  try {
    await query(
      `UPDATE products SET ${fields.join(", ")} WHERE id = ${idPlaceholder} AND org_id = ${orgPlaceholder}`,
      params.values,
    );
  } catch (error) {
    productConflict(error);
  }
  return getProductSummary(orgId, id);
}

export async function listSuppliers(orgId: string): Promise<Supplier[]> {
  const rows = await query(
    `SELECT s.*, COUNT(l.id) AS lot_count
     FROM suppliers s
     LEFT JOIN lots l ON l.supplier_id = s.id AND l.org_id = s.org_id
     WHERE s.org_id = $1 AND s.is_active = 1
     GROUP BY s.id ORDER BY lower(s.name)`,
    [orgId],
  );
  return rows.map(mapSupplier);
}

export async function createSupplier(orgId: string, input: SupplierInput): Promise<Supplier> {
  const name = input.name?.trim();
  if (!name) throw new AppError("invalid_input", "Supplier name is required");
  const id = randomUUID();
  const rows = await query(
    `INSERT INTO suppliers (id, org_id, name, contact_name, phone, notes, is_active, created_at)
     VALUES ($1, $2, $3, $4, $5, $6, 1, $7)
     RETURNING *`,
    [
      id,
      orgId,
      name,
      input.contactName?.trim() || null,
      input.phone?.trim() || null,
      input.notes?.trim() || null,
      nowIso(),
    ],
  );
  return mapSupplier(rows[0] ?? {});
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
  const params = paramList();
  const clauses: string[] = [`m.org_id = ${params.add(orgId)}`];
  if (filter.type) {
    clauses.push(`m.type = ${params.add(filter.type)}`);
  }
  if (filter.productId) {
    clauses.push(`m.product_id = ${params.add(filter.productId)}`);
  }
  if (filter.from) {
    clauses.push(`m.occurred_at >= ${params.add(filterDate(filter.from, false))}`);
  }
  if (filter.to) {
    clauses.push(`m.occurred_at <= ${params.add(filterDate(filter.to, true))}`);
  }
  return { clauses, params: params.values };
}

export async function listMovements(
  orgId: string,
  filter: MovementFilter = {},
): Promise<Movement[]> {
  const { clauses, params } = movementFilter(orgId, filter);
  const limit = Math.min(500, Math.max(1, int(filter.limit ?? 100)));
  const rows = await query(
    `SELECT m.*, p.name AS product_name
     FROM movements m JOIN products p ON p.id = m.product_id AND p.org_id = m.org_id
     WHERE ${clauses.join(" AND ")}
     ORDER BY m.occurred_at DESC, m.created_at DESC, m.id DESC LIMIT $${params.length + 1}`,
    [...params, limit],
  );
  return rows.map(mapMovement);
}

export async function listMovementsPage(
  orgId: string,
  filter: MovementFilter = {},
  pageRequest: PageRequest = {},
  maxPageSize = 100,
): Promise<PageResult<Movement>> {
  const { page, pageSize, limit, offset } = normalizePageRequest(pageRequest, maxPageSize);
  const { clauses, params } = movementFilter(orgId, filter);
  const where = clauses.join(" AND ");
  const [totalRows, rows] = await Promise.all([
    query(`SELECT COUNT(*) AS total FROM movements m WHERE ${where}`, params),
    query(
      `SELECT m.*, p.name AS product_name
       FROM movements m JOIN products p ON p.id = m.product_id AND p.org_id = m.org_id
       WHERE ${where}
       ORDER BY m.occurred_at DESC, m.created_at DESC, m.id DESC
       LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
      [...params, limit, offset],
    ),
  ]);
  return {
    items: rows.map(mapMovement),
    total: int(totalRows[0]?.total),
    page,
    pageSize,
  };
}

async function getMovementRow(db: SqlExecutor, orgId: string, id: string): Promise<Movement> {
  const rows = await db.query(
    `SELECT m.*, p.name AS product_name
     FROM movements m JOIN products p ON p.id = m.product_id AND p.org_id = m.org_id
     WHERE m.id = $1 AND m.org_id = $2`,
    [id, orgId],
  );
  const row = rows[0];
  if (!row) throw new AppError("not_found", "Movement not found", 404);
  return mapMovement(row);
}

async function lotStock(db: SqlExecutor, orgId: string, lotId: string): Promise<number> {
  const rows = await db.query(
    "SELECT COALESCE(SUM(quantity_milli), 0) AS stock FROM movements WHERE org_id = $1 AND lot_id = $2",
    [orgId, lotId],
  );
  return int(rows[0]?.stock);
}

async function findLotForProduct(
  db: SqlExecutor,
  orgId: string,
  lotId: string,
  productId: string,
): Promise<Row> {
  const rows = await db.query("SELECT * FROM lots WHERE id = $1 AND org_id = $2", [lotId, orgId]);
  const lot = rows[0];
  if (!lot) throw new AppError("not_found", "Lot not found", 404);
  if (String(lot.product_id) !== productId) {
    throw new AppError("invalid_input", "Lot does not belong to this product");
  }
  return lot;
}

async function assertSupplier(
  db: SqlExecutor,
  orgId: string,
  supplierId: string | undefined | null,
): Promise<string | null> {
  const id = trimmed(supplierId);
  if (!id) return null;
  const rows = await db.query(
    "SELECT id FROM suppliers WHERE id = $1 AND org_id = $2 AND is_active = 1",
    [id, orgId],
  );
  if (!rows[0]) throw new AppError("invalid_input", "Supplier not found");
  return id;
}

interface FefoLot {
  id: string;
  unitCostCentavos: number;
}

async function fefoLot(
  db: SqlExecutor,
  orgId: string,
  productId: string,
  requiredMilli: number,
): Promise<FefoLot> {
  const lots = await db.query<{
    lot_id: string;
    stock_milli: number;
    unit_cost_centavos: number;
  }>(
    `SELECT v.lot_id, v.stock_milli, v.unit_cost_centavos
     FROM v_lot_stock v
     WHERE v.org_id = $1 AND v.product_id = $2 AND v.stock_milli > 0
     ORDER BY (v.expires_at IS NULL), v.expires_at, v.received_at, v.lot_id`,
    [orgId, productId],
  );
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

/** Translate the Postgres trigger/constraint errors into domain errors. */
function translateMovementError(error: unknown): unknown {
  if (error instanceof AppError) return error;
  if (pgErrorCode(error) === "P0001" && error instanceof Error) {
    if (error.message.includes("insufficient_stock")) {
      return new AppError("insufficient_stock", "Not enough stock in this lot", 409);
    }
    if (error.message.includes("lot_product_mismatch")) {
      return new AppError("invalid_input", "Lot does not belong to this product");
    }
  }
  return error;
}

export async function createMovement(
  orgId: string,
  input: MovementInput,
): Promise<{ movement: Movement; duplicate?: boolean }> {
  const idempotencyKey = trimmed(input.idempotencyKey);
  if (!idempotencyKey) {
    throw new AppError("invalid_input", "idempotencyKey is required");
  }
  const requestHash = hashRequest(idempotencyPayload(input));

  try {
    return await withTransaction(async (db) => {
      // Serialise the same key so two offline replays cannot both insert.
      await db.query("SELECT pg_advisory_xact_lock(hashtext($1))", [
        `movement:${orgId}:${idempotencyKey}`,
      ]);
      const existing = (
        await db.query<{ request_hash: string; response_json: string }>(
          "SELECT request_hash, response_json FROM idempotency_keys WHERE org_id = $1 AND key = $2",
          [orgId, idempotencyKey],
        )
      )[0];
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
      const productRow = (
        await db.query("SELECT * FROM products WHERE id = $1 AND org_id = $2 AND is_active = 1", [
          productId,
          orgId,
        ])
      )[0];
      if (!productRow) throw new AppError("not_found", "Product not found", 404);

      const at = input.occurredAt ? new Date(input.occurredAt).toISOString() : nowIso();
      let lotId = trimmed(input.lotId) || undefined;
      let lotRow: Row | undefined;
      const costAllowed =
        input.type === "receive" || (input.type === "adjust" && input.direction === "in");
      let unitCost: number | undefined =
        !costAllowed || input.unitCostCentavos === undefined || input.unitCostCentavos === null
          ? undefined
          : requireInteger(input.unitCostCentavos, "unitCostCentavos");

      if (input.type === "receive" || input.type === "return") {
        if (lotId) {
          lotRow = await findLotForProduct(db, orgId, lotId, productId);
        } else {
          const lotCode = trimmed(input.lot?.lotCode);
          if (!lotCode) {
            throw new AppError("invalid_input", "A lot is required to receive stock");
          }
          const existingLot = (
            await db.query(
              "SELECT * FROM lots WHERE org_id = $1 AND product_id = $2 AND lot_code = $3",
              [orgId, productId, lotCode],
            )
          )[0];
          if (existingLot) {
            lotRow = existingLot;
            lotId = String(existingLot.id);
          } else {
            const supplierId = await assertSupplier(db, orgId, input.lot?.supplierId);
            const cost = unitCost ?? Math.max(0, int(productRow.default_cost_centavos));
            const expiresAt = input.lot?.expiresAt
              ? new Date(input.lot.expiresAt).toISOString()
              : null;
            lotId = randomUUID();
            const inserted = (
              await db.query(
                `INSERT INTO lots (id, org_id, product_id, supplier_id, lot_code, received_at, expires_at, unit_cost_centavos, created_at)
                 VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
                 ON CONFLICT (org_id, product_id, lot_code) DO NOTHING
                 RETURNING *`,
                [lotId, orgId, productId, supplierId, lotCode, at, expiresAt, cost, nowIso()],
              )
            )[0];
            if (inserted) {
              lotRow = inserted;
              unitCost = cost;
            } else {
              // A concurrent receive created the same lot code first.
              const concurrent = (
                await db.query(
                  "SELECT * FROM lots WHERE org_id = $1 AND product_id = $2 AND lot_code = $3",
                  [orgId, productId, lotCode],
                )
              )[0];
              if (!concurrent) throw new AppError("conflict", "Lot could not be created", 409);
              lotId = String(concurrent.id);
              lotRow = concurrent;
            }
          }
        }
      } else if (input.type === "adjust" && input.direction === "in" && !lotId) {
        const cost = unitCost ?? Math.max(0, int(productRow.default_cost_centavos));
        lotId = randomUUID();
        await db.query(
          `INSERT INTO lots (id, org_id, product_id, supplier_id, lot_code, received_at, expires_at, unit_cost_centavos, created_at)
           VALUES ($1, $2, $3, NULL, $4, $5, NULL, $6, $7)`,
          [
            lotId,
            orgId,
            productId,
            `ADJ-${at.slice(0, 10)}-${lotId.slice(0, 6)}`,
            at,
            cost,
            nowIso(),
          ],
        );
        lotRow = { id: lotId, unit_cost_centavos: cost };
        unitCost = cost;
      } else if (!lotId) {
        const fefo = await fefoLot(db, orgId, productId, input.quantityMilli);
        lotId = fefo.id;
        lotRow = { id: fefo.id, unit_cost_centavos: fefo.unitCostCentavos };
      } else {
        lotRow = await findLotForProduct(db, orgId, lotId, productId);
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
        const available = await lotStock(db, orgId, lotId);
        if (available + signed < 0) {
          throw new AppError("insufficient_stock", "Not enough stock in this lot", 409, {
            availableMilli: available,
          });
        }
      }

      const id = randomUUID();
      await db.query(
        `INSERT INTO movements
         (id, org_id, lot_id, product_id, type, quantity_milli, unit_cost_centavos, reason, note, reference, occurred_at, created_by, idempotency_key, created_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14)`,
        [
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
        ],
      );
      await db.query("UPDATE products SET updated_at = $1 WHERE id = $2 AND org_id = $3", [
        nowIso(),
        productId,
        orgId,
      ]);

      const movement = await getMovementRow(db, orgId, id);
      await db.query(
        "INSERT INTO idempotency_keys (org_id, key, request_hash, response_json, created_at) VALUES ($1, $2, $3, $4, $5)",
        [orgId, idempotencyKey, requestHash, JSON.stringify(movement), nowIso()],
      );
      return { movement };
    });
  } catch (error) {
    throw translateMovementError(error);
  }
}

/**
 * Replay a batch of offline movements. Each item keeps its own transaction so
 * one rejected row does not discard the successfully synced rows.
 */
export async function syncMovements(orgId: string, inputs: MovementInput[]): Promise<SyncResult[]> {
  const results: SyncResult[] = [];
  for (const input of inputs) {
    try {
      const result = await createMovement(orgId, input);
      results.push({
        idempotencyKey: input.idempotencyKey,
        status: result.duplicate ? "duplicate" : "synced",
        movement: result.movement,
      });
    } catch (error) {
      if (error instanceof AppError) {
        results.push({
          idempotencyKey: input.idempotencyKey,
          status:
            error.code === "insufficient_stock" ||
            error.code === "conflict" ||
            error.code === "idempotency_reuse"
              ? "conflict"
              : "error",
          message: error.message,
        });
      } else {
        results.push({
          idempotencyKey: input.idempotencyKey,
          status: "error",
          message: "Unexpected error",
        });
      }
    }
  }
  return results;
}

export async function getDashboard(orgId: string): Promise<Dashboard> {
  const settings = await getSettings(orgId);
  const warningDays = Math.max(0, int(settings.expiryWarningDays ?? "3"));
  const products = await listProducts(orgId, { status: "all" });
  const lowStock = products.filter((p) => p.status !== "ok").slice(0, 8);
  const now = new Date();
  const warning = new Date(now.getTime() + warningDays * 86_400_000).toISOString();
  const since = new Date(now.getTime() - 7 * 86_400_000).toISOString();

  const [expiringRows, wasteRows, countRows, expiringTotalRows, breakdownRows] = await Promise.all([
    query(
      `SELECT v.*, s.name AS supplier_name
       FROM v_lot_stock v LEFT JOIN suppliers s ON s.id = v.supplier_id AND s.org_id = v.org_id
       WHERE v.org_id = $1 AND v.stock_milli > 0 AND v.expires_at IS NOT NULL AND v.expires_at <= $2
       ORDER BY v.expires_at LIMIT 8`,
      [orgId, warning],
    ),
    query(
      `SELECT CAST((COALESCE(SUM(ABS(m.quantity_milli) * COALESCE(m.unit_cost_centavos, l.unit_cost_centavos, p.default_cost_centavos, 0)), 0) + 500) / 1000 AS INTEGER) AS value
       FROM movements m
       LEFT JOIN lots l ON l.id = m.lot_id AND l.org_id = m.org_id
       LEFT JOIN products p ON p.id = m.product_id AND p.org_id = m.org_id
       WHERE m.org_id = $1 AND m.type = 'waste' AND m.occurred_at >= $2`,
      [orgId, since],
    ),
    query("SELECT COUNT(*) AS n FROM movements WHERE org_id = $1 AND occurred_at >= $2", [
      orgId,
      since,
    ]),
    query(
      `SELECT COUNT(*) AS n FROM v_lot_stock
       WHERE org_id = $1 AND stock_milli > 0 AND expires_at IS NOT NULL AND expires_at <= $2`,
      [orgId, warning],
    ),
    query(
      `SELECT category, SUM(value_centavos) AS value FROM v_product_stock
       WHERE org_id = $1 AND is_active = 1 GROUP BY category ORDER BY SUM(value_centavos) DESC`,
      [orgId],
    ),
  ]);
  const recentMovements = await listMovements(orgId, { limit: 8 });

  return {
    kpis: {
      inventoryValueCentavos: products.reduce((sum, p) => sum + p.valueCentavos, 0),
      lowStockCount: products.filter((p) => p.status !== "ok").length,
      expiringCount: int(expiringTotalRows[0]?.n),
      waste7dCentavos: int(wasteRows[0]?.value),
      movementCount7d: int(countRows[0]?.n),
    },
    lowStock,
    expiring: expiringRows.map(mapLot),
    recentMovements,
    categoryBreakdown: breakdownRows.map((row) => ({
      category: String(row.category),
      valueCentavos: int(row.value),
    })),
    generatedAt: nowIso(),
  };
}

export async function getReports(orgId: string, days = 7): Promise<Report> {
  const windowDays = Math.min(90, Math.max(1, int(days)));
  const since = new Date(Date.now() - windowDays * 86_400_000).toISOString();

  const [wasteByReason, valueByCategory, trend, topWaste, totalsRows] = await Promise.all([
    query(
      `SELECT COALESCE(m.reason, 'unspecified') AS reason,
              SUM(ABS(m.quantity_milli)) AS quantity_milli,
              CAST((SUM(ABS(m.quantity_milli) * COALESCE(m.unit_cost_centavos, l.unit_cost_centavos, p.default_cost_centavos, 0)) + 500) / 1000 AS INTEGER) AS value_centavos
       FROM movements m
       LEFT JOIN lots l ON l.id = m.lot_id AND l.org_id = m.org_id
       LEFT JOIN products p ON p.id = m.product_id AND p.org_id = m.org_id
       WHERE m.org_id = $1 AND m.type = 'waste' AND m.occurred_at >= $2
       GROUP BY COALESCE(m.reason, 'unspecified') ORDER BY value_centavos DESC`,
      [orgId, since],
    ),
    query(
      `SELECT category, SUM(value_centavos) AS value_centavos FROM v_product_stock
       WHERE org_id = $1 AND is_active = 1 GROUP BY category ORDER BY SUM(value_centavos) DESC`,
      [orgId],
    ),
    query(
      `SELECT substring(occurred_at, 1, 10) AS date,
              SUM(CASE WHEN type IN ('receive','return') THEN quantity_milli ELSE 0 END) AS received_milli,
              SUM(CASE WHEN type = 'issue' THEN ABS(quantity_milli) ELSE 0 END) AS issued_milli,
              SUM(CASE WHEN type = 'waste' THEN ABS(quantity_milli) ELSE 0 END) AS wasted_milli
       FROM movements WHERE org_id = $1 AND occurred_at >= $2
       GROUP BY substring(occurred_at, 1, 10) ORDER BY date`,
      [orgId, since],
    ),
    query(
      `SELECT m.product_id, p.name, SUM(ABS(m.quantity_milli)) AS quantity_milli,
              CAST((SUM(ABS(m.quantity_milli) * COALESCE(m.unit_cost_centavos, l.unit_cost_centavos, p.default_cost_centavos, 0)) + 500) / 1000 AS INTEGER) AS value_centavos
       FROM movements m
       JOIN products p ON p.id = m.product_id AND p.org_id = m.org_id
       LEFT JOIN lots l ON l.id = m.lot_id AND l.org_id = m.org_id
       WHERE m.org_id = $1 AND m.type = 'waste' AND m.occurred_at >= $2
       GROUP BY m.product_id, p.name ORDER BY value_centavos DESC LIMIT 5`,
      [orgId, since],
    ),
    query(
      `SELECT
        CAST((SUM(CASE WHEN m.type IN ('receive','return') THEN m.quantity_milli * COALESCE(m.unit_cost_centavos, l.unit_cost_centavos, p.default_cost_centavos, 0) ELSE 0 END) + 500) / 1000 AS INTEGER) AS received,
        CAST((SUM(CASE WHEN m.type = 'waste' THEN ABS(m.quantity_milli) * COALESCE(m.unit_cost_centavos, l.unit_cost_centavos, p.default_cost_centavos, 0) ELSE 0 END) + 500) / 1000 AS INTEGER) AS wasted,
        CAST((SUM(CASE WHEN m.type = 'issue' THEN ABS(m.quantity_milli) * COALESCE(m.unit_cost_centavos, l.unit_cost_centavos, p.default_cost_centavos, 0) ELSE 0 END) + 500) / 1000 AS INTEGER) AS issued
       FROM movements m
       LEFT JOIN lots l ON l.id = m.lot_id AND l.org_id = m.org_id
       LEFT JOIN products p ON p.id = m.product_id AND p.org_id = m.org_id
       WHERE m.org_id = $1 AND m.occurred_at >= $2`,
      [orgId, since],
    ),
  ]);
  const totals = totalsRows[0] ?? {};

  return {
    days: windowDays,
    wasteByReason: wasteByReason.map((row) => ({
      reason: String(row.reason),
      quantityMilli: int(row.quantity_milli),
      valueCentavos: int(row.value_centavos),
    })),
    valueByCategory: valueByCategory.map((row) => ({
      category: String(row.category),
      valueCentavos: int(row.value_centavos),
    })),
    movementTrend: trend.map((row) => ({
      date: String(row.date),
      receivedMilli: int(row.received_milli),
      issuedMilli: int(row.issued_milli),
      wastedMilli: int(row.wasted_milli),
    })),
    topWasteProducts: topWaste.map((row) => ({
      productId: String(row.product_id),
      name: String(row.name),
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

export async function getSettings(orgId: string): Promise<Record<string, string>> {
  const rows = await query("SELECT key, value FROM settings WHERE org_id = $1", [orgId]);
  return Object.fromEntries(rows.map((row) => [String(row.key), String(row.value)]));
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

export async function updateSettings(
  orgId: string,
  values: Record<string, string>,
): Promise<Record<string, string>> {
  const allowed = ["storeName", "currency", "lowStockDefaultMilli", "expiryWarningDays"];
  const validated = allowed
    .filter((key) => values[key] !== undefined)
    .map((key) => [key, validateSetting(key, String(values[key]))] as const);
  await withTransaction(async (db) => {
    for (const [key, value] of validated) {
      await db.query(
        `INSERT INTO settings (org_id, key, value) VALUES ($1, $2, $3)
         ON CONFLICT (org_id, key) DO UPDATE SET value = excluded.value`,
        [orgId, key, value],
      );
    }
  });
  return getSettings(orgId);
}

export async function getCatalog(orgId: string): Promise<Catalog> {
  const [lots, versionRows, products, suppliers, settings] = await Promise.all([
    query(
      `SELECT v.*, s.name AS supplier_name FROM v_lot_stock v
       LEFT JOIN suppliers s ON s.id = v.supplier_id AND s.org_id = v.org_id
       WHERE v.org_id = $1 AND v.stock_milli > 0
       ORDER BY (v.expires_at IS NULL), v.expires_at`,
      [orgId],
    ),
    query(
      `SELECT MAX(value) AS version FROM (
         SELECT MAX(updated_at) AS value FROM products WHERE org_id = $1
         UNION ALL SELECT MAX(created_at) AS value FROM movements WHERE org_id = $2
       ) v`,
      [orgId, orgId],
    ),
    listProducts(orgId, { status: "all" }),
    listSuppliers(orgId),
    getSettings(orgId),
  ]);
  return {
    products,
    lots: lots.map(mapLot),
    suppliers,
    settings,
    serverTime: nowIso(),
    version: text(versionRows[0]?.version) ?? nowIso(),
  };
}

export async function getHealth(): Promise<{ ok: true; version: string; db: "ok"; time: string }> {
  await query("SELECT 1");
  return { ok: true, version: "0.2.0", db: "ok", time: nowIso() };
}
