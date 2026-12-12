import { randomBytes, randomUUID, scryptSync, timingSafeEqual } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, rmSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { AppError } from "./types";

/**
 * Foundational database helpers shared by the ledger, tenancy and AI modules.
 * Nothing here knows about HTTP or the UI.
 */

export const DEFAULT_ORG_ID = "org-jaro";
export const DEFAULT_ADMIN_USER_ID = "user-admin";
export const DEFAULT_SUPERADMIN_USER_ID = "user-superadmin";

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

function schemaSource(): string {
  const source = new URL("./schema.sql", import.meta.url);
  const path = existsSync(source)
    ? source
    : join(findRoot(), "packages", "db", "src", "schema.sql");
  return readFileSync(path, "utf8");
}

export function nowIso(): string {
  return new Date().toISOString();
}

export function transaction<T>(fn: () => T): T {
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

export function int(value: unknown): number {
  if (typeof value === "number") return Number.isFinite(value) ? Math.trunc(value) : 0;
  const parsed = Number(value ?? 0);
  return Number.isFinite(parsed) ? Math.trunc(parsed) : 0;
}

export function bool(value: unknown): boolean {
  return int(value) === 1;
}

export function text(value: unknown): string | null {
  return typeof value === "string" && value.length > 0 ? value : null;
}

export function trimmed(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

function tableExists(db: DatabaseSync, table: string): boolean {
  const row = db
    .prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name = ?")
    .get(table) as { name: string } | undefined;
  return Boolean(row);
}

function columnExists(db: DatabaseSync, table: string, column: string): boolean {
  const rows = db.prepare(`PRAGMA table_info(${table})`).all() as Array<{ name: string }>;
  return rows.some((row) => row.name === column);
}

export function hashPin(
  pin: string,
  salt = randomBytes(16).toString("hex"),
): {
  salt: string;
  hash: string;
} {
  const hash = scryptSync(pin, salt, 32).toString("hex");
  return { salt, hash };
}

export function verifyPinHash(pin: string, salt: string, expected: string): boolean {
  try {
    const actual = scryptSync(pin, salt, 32);
    const wanted = Buffer.from(expected, "hex");
    return actual.length === wanted.length && timingSafeEqual(actual, wanted);
  } catch {
    return false;
  }
}

function insertBootstrapSettings(db: DatabaseSync, orgId: string, orgName: string): void {
  const statement = db.prepare(
    "INSERT OR IGNORE INTO settings (org_id, key, value) VALUES (?, ?, ?)",
  );
  statement.run(orgId, "storeName", orgName);
  statement.run(orgId, "currency", "PHP");
  statement.run(orgId, "lowStockDefaultMilli", "2000");
  statement.run(orgId, "expiryWarningDays", "3");
}

/**
 * Create the first organization, owner and platform administrator when the
 * database has never been seeded. This keeps a plain `db:migrate` usable and
 * gives the legacy v0.1.0 upgrade a login without destroying its data.
 */
function ensureBootstrap(): void {
  const db = getDb();
  const orgCount = int(
    (db.prepare("SELECT COUNT(*) AS n FROM organizations").get() as { n: number }).n,
  );
  if (orgCount === 0) {
    const at = nowIso();
    db.prepare(
      `INSERT INTO organizations (id, name, slug, status, plan, created_at, updated_at)
       VALUES (?, ?, ?, 'active', 'market', ?, ?)`,
    ).run(DEFAULT_ORG_ID, "Jaro Green Stall", "jaro-green", at, at);
    insertBootstrapSettings(db, DEFAULT_ORG_ID, "Jaro Green Stall");
  }

  const userCount = int((db.prepare("SELECT COUNT(*) AS n FROM users").get() as { n: number }).n);
  if (userCount === 0) {
    const at = nowIso();
    const ownerPin = hashPin(process.env.APP_PIN ?? "2468");
    db.prepare(
      `INSERT INTO users (id, username, email, name, pin_salt, pin_hash, is_active, created_at, updated_at)
       VALUES (?, 'admin', 'admin@stall.local', 'Maria Santos', ?, ?, 1, ?, ?)`,
    ).run(DEFAULT_ADMIN_USER_ID, ownerPin.salt, ownerPin.hash, at, at);

    const superPin = hashPin(process.env.SUPERADMIN_PIN ?? "9999");
    db.prepare(
      `INSERT INTO users (id, username, email, name, pin_salt, pin_hash, is_active, created_at, updated_at)
       VALUES (?, 'superadmin', 'superadmin@stall.local', 'Platform Steward', ?, ?, 1, ?, ?)`,
    ).run(DEFAULT_SUPERADMIN_USER_ID, superPin.salt, superPin.hash, at, at);
  }

  const owner = db.prepare("SELECT id FROM users WHERE username = 'admin'").get() as
    | { id: string }
    | undefined;
  if (owner) {
    const membership = db
      .prepare("SELECT id FROM memberships WHERE org_id = ? AND user_id = ?")
      .get(DEFAULT_ORG_ID, owner.id) as { id: string } | undefined;
    if (!membership) {
      db.prepare(
        `INSERT INTO memberships (id, org_id, user_id, role, created_at)
         VALUES (?, ?, ?, 'owner', ?)`,
      ).run(randomUUID(), DEFAULT_ORG_ID, owner.id, nowIso());
    }
  }

  const superadmin = db.prepare("SELECT id FROM users WHERE username = 'superadmin'").get() as
    | { id: string }
    | undefined;
  if (superadmin) {
    const platform = db
      .prepare("SELECT id FROM platform_admins WHERE user_id = ?")
      .get(superadmin.id) as { id: string } | undefined;
    if (!platform) {
      db.prepare("INSERT INTO platform_admins (id, user_id, created_at) VALUES (?, ?, ?)").run(
        randomUUID(),
        superadmin.id,
        nowIso(),
      );
    }
  }
}

/**
 * Upgrade a v0.1.0 database in place. The old tables are renamed, the new
 * schema is created, rows are copied under the default organization, and the
 * old tables are dropped. DDL is transactional in SQLite, so a failure leaves
 * the original database intact.
 */
function migrateLegacy(): void {
  const db = getDb();
  const schema = schemaSource().replace(/PRAGMA[^;]+;/g, "");
  const legacyTables = [
    "movements",
    "lots",
    "idempotency_keys",
    "audit_log",
    "settings",
    "suppliers",
    "products",
  ];

  db.exec("PRAGMA foreign_keys = OFF;");
  db.exec("BEGIN IMMEDIATE;");
  try {
    db.exec("DROP VIEW IF EXISTS v_product_stock;");
    db.exec("DROP VIEW IF EXISTS v_lot_stock;");
    for (const table of legacyTables) {
      if (tableExists(db, table)) {
        db.exec(`ALTER TABLE ${table} RENAME TO legacy_${table};`);
      }
    }
    db.exec(schema);

    const at = nowIso();
    db.prepare(
      `INSERT INTO organizations (id, name, slug, status, plan, created_at, updated_at)
       VALUES (?, 'Jaro Green Stall', 'jaro-green', 'active', 'market', ?, ?)`,
    ).run(DEFAULT_ORG_ID, at, at);

    if (tableExists(db, "legacy_suppliers")) {
      db.exec(
        `INSERT INTO suppliers (id, org_id, name, contact_name, phone, notes, is_active, created_at)
         SELECT id, '${DEFAULT_ORG_ID}', name, contact_name, phone, notes, is_active, created_at
         FROM legacy_suppliers`,
      );
    }
    if (tableExists(db, "legacy_products")) {
      // v0.1.0 shipped without `barcode`; the catalog increment added it
      // later. Keep the upgrade path working for both shapes.
      const barcode = columnExists(db, "legacy_products", "barcode") ? "barcode" : "NULL";
      db.exec(
        `INSERT INTO products (id, org_id, sku, barcode, name, category, unit,
           reorder_point_milli, shelf_life_days, default_cost_centavos, is_active, created_at, updated_at)
         SELECT id, '${DEFAULT_ORG_ID}', sku, ${barcode}, name, category, unit,
           reorder_point_milli, shelf_life_days, default_cost_centavos, is_active, created_at, updated_at
         FROM legacy_products`,
      );
    }
    if (tableExists(db, "legacy_lots")) {
      db.exec(
        `INSERT INTO lots (id, org_id, product_id, supplier_id, lot_code, received_at,
           expires_at, unit_cost_centavos, created_at)
         SELECT id, '${DEFAULT_ORG_ID}', product_id, supplier_id, lot_code, received_at,
           expires_at, unit_cost_centavos, created_at
         FROM legacy_lots`,
      );
    }
    if (tableExists(db, "legacy_movements")) {
      db.exec(
        `INSERT INTO movements (id, org_id, lot_id, product_id, type, quantity_milli,
           unit_cost_centavos, reason, note, reference, occurred_at, created_by,
           idempotency_key, created_at)
         SELECT id, '${DEFAULT_ORG_ID}', lot_id, product_id, type, quantity_milli,
           unit_cost_centavos, reason, note, reference, occurred_at, created_by,
           idempotency_key, created_at
         FROM legacy_movements`,
      );
    }
    if (tableExists(db, "legacy_settings")) {
      db.exec(
        `INSERT INTO settings (org_id, key, value)
         SELECT '${DEFAULT_ORG_ID}', key, value FROM legacy_settings`,
      );
    }
    if (tableExists(db, "legacy_idempotency_keys")) {
      db.exec(
        `INSERT INTO idempotency_keys (org_id, key, request_hash, response_json, created_at)
         SELECT '${DEFAULT_ORG_ID}', key, request_hash, response_json, created_at
         FROM legacy_idempotency_keys`,
      );
    }
    if (tableExists(db, "legacy_audit_log")) {
      db.exec(
        `INSERT INTO audit_log (id, org_id, actor_id, actor, action, entity, entity_id, detail_json, created_at)
         SELECT id, '${DEFAULT_ORG_ID}', NULL, actor, action, entity, entity_id, detail_json, created_at
         FROM legacy_audit_log`,
      );
    }

    insertBootstrapSettings(db, DEFAULT_ORG_ID, "Jaro Green Stall");
    db.exec("COMMIT;");
  } catch (error) {
    db.exec("ROLLBACK;");
    throw error;
  } finally {
    db.exec("PRAGMA foreign_keys = ON;");
  }

  for (const table of legacyTables) {
    db.exec(`DROP TABLE IF EXISTS legacy_${table};`);
  }
}

export function migrate(): void {
  const db = getDb();
  const hasProducts = tableExists(db, "products");
  const hasTenancy = tableExists(db, "organizations");
  if (hasProducts && !hasTenancy) {
    migrateLegacy();
  } else {
    db.exec(schemaSource());
  }
  if (!columnExists(db, "products", "org_id")) {
    // The legacy migration above creates the new table. This guard turns any
    // unexpected half-migrated database into a clear failure instead of an
    // unscoped query.
    throw new Error("Database schema is missing tenant columns. Run `pnpm db:reset`.");
  }
  if (!columnExists(db, "users", "session_version")) {
    // v0.2.0 shipped without session versioning. Existing sessions are
    // invalidated on the next PIN change rather than at upgrade time.
    db.exec("ALTER TABLE users ADD COLUMN session_version INTEGER NOT NULL DEFAULT 0;");
  }
  ensureBootstrap();
  db.exec("PRAGMA user_version = 3;");
}

export function resetDatabase(): void {
  closeDatabase();
  const path = dbPath();
  for (const suffix of ["", "-wal", "-shm"]) {
    rmSync(`${path}${suffix}`, { force: true });
  }
  migrate();
}

export function milliValueCentavos(quantityMilli: number, unitCostCentavos: number): number {
  return Math.trunc((quantityMilli * unitCostCentavos + 500) / 1000);
}

export function requireInteger(value: unknown, field: string, min = 0): number {
  if (typeof value !== "number" || !Number.isInteger(value) || value < min) {
    throw new AppError("invalid_input", `${field} must be a whole number >= ${min}`);
  }
  return value;
}

export function optionalInteger(value: unknown, field: string, fallback: number, min = 0): number {
  if (value === undefined || value === null) return fallback;
  return requireInteger(value, field, min);
}

export function validIso(value: unknown, field: string): string | undefined {
  if (value === undefined || value === null) return undefined;
  if (typeof value !== "string" || value.length === 0 || Number.isNaN(Date.parse(value))) {
    throw new AppError("invalid_input", `${field} must be an ISO-8601 timestamp`);
  }
  return value;
}

export function stableStringify(value: unknown): string {
  if (value === null || typeof value !== "object") return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map(stableStringify).join(",")}]`;
  const entries = Object.entries(value as Record<string, unknown>).sort(([a], [b]) =>
    a.localeCompare(b),
  );
  return `{${entries.map(([k, v]) => `${JSON.stringify(k)}:${stableStringify(v)}`).join(",")}}`;
}
