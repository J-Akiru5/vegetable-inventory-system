import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { afterAll, describe, expect, it } from "vitest";

const tempDir = mkdtempSync(join(tmpdir(), "vis-db-migration-"));
const path = join(tempDir, "legacy.db");
const legacy = new DatabaseSync(path);
const at = new Date().toISOString();

// Minimal v0.1.0 shape: products have no barcode column.
legacy.exec(`
  CREATE TABLE products (
    id TEXT PRIMARY KEY, sku TEXT NOT NULL UNIQUE, name TEXT NOT NULL, category TEXT NOT NULL,
    unit TEXT NOT NULL, reorder_point_milli INTEGER NOT NULL DEFAULT 0,
    shelf_life_days INTEGER NOT NULL DEFAULT 7, default_cost_centavos INTEGER NOT NULL DEFAULT 0,
    is_active INTEGER NOT NULL DEFAULT 1, created_at TEXT NOT NULL, updated_at TEXT NOT NULL
  );
  CREATE TABLE suppliers (
    id TEXT PRIMARY KEY, name TEXT NOT NULL, contact_name TEXT, phone TEXT, notes TEXT,
    is_active INTEGER NOT NULL DEFAULT 1, created_at TEXT NOT NULL
  );
  CREATE TABLE lots (
    id TEXT PRIMARY KEY, product_id TEXT NOT NULL, supplier_id TEXT, lot_code TEXT NOT NULL,
    received_at TEXT NOT NULL, expires_at TEXT, unit_cost_centavos INTEGER NOT NULL,
    created_at TEXT NOT NULL, UNIQUE(product_id, lot_code)
  );
  CREATE TABLE movements (
    id TEXT PRIMARY KEY, lot_id TEXT, product_id TEXT NOT NULL, type TEXT NOT NULL,
    quantity_milli INTEGER NOT NULL, unit_cost_centavos INTEGER, reason TEXT, note TEXT,
    reference TEXT, occurred_at TEXT NOT NULL, created_by TEXT NOT NULL DEFAULT 'Admin',
    idempotency_key TEXT NOT NULL UNIQUE, created_at TEXT NOT NULL
  );
  CREATE TABLE settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);
  CREATE TABLE idempotency_keys (
    key TEXT PRIMARY KEY, request_hash TEXT NOT NULL, response_json TEXT NOT NULL,
    created_at TEXT NOT NULL
  );
  CREATE TABLE audit_log (
    id TEXT PRIMARY KEY, actor TEXT NOT NULL, action TEXT NOT NULL, entity TEXT NOT NULL,
    entity_id TEXT, detail_json TEXT, created_at TEXT NOT NULL
  );
`);
legacy
  .prepare(
    `INSERT INTO products (id, sku, name, category, unit, reorder_point_milli, shelf_life_days,
       default_cost_centavos, is_active, created_at, updated_at)
     VALUES ('p-legacy', 'LEG-1', 'Legacy Kangkong', 'Leafy greens', 'bunch', 2000, 3, 1500, 1, ?, ?)`,
  )
  .run(at, at);
legacy
  .prepare(
    `INSERT INTO lots (id, product_id, supplier_id, lot_code, received_at, expires_at,
       unit_cost_centavos, created_at)
     VALUES ('lot-legacy', 'p-legacy', NULL, 'LEG-LOT', ?, NULL, 1500, ?)`,
  )
  .run(at, at);
legacy
  .prepare(
    `INSERT INTO movements (id, lot_id, product_id, type, quantity_milli, unit_cost_centavos,
       reason, note, reference, occurred_at, created_by, idempotency_key, created_at)
     VALUES ('mv-legacy', 'lot-legacy', 'p-legacy', 'receive', 5000, 1500,
       NULL, NULL, NULL, ?, 'Admin', 'legacy-receive', ?)`,
  )
  .run(at, at);
legacy.prepare("UPDATE settings SET value = 'Legacy Stall' WHERE key = 'storeName'").run();
legacy.prepare("INSERT INTO settings (key, value) VALUES ('storeName', 'Legacy Stall')").run();
legacy.close();

process.env.DATABASE_PATH = path;

const { closeDatabase, getDb, migrate } = await import("../src/index");

afterAll(() => {
  closeDatabase();
  rmSync(tempDir, { recursive: true, force: true });
});

describe("v0.1.0 migration", () => {
  it("upgrades a database whose products table has no barcode column", () => {
    migrate();
    const db = getDb();
    const product = db.prepare("SELECT id, org_id, sku, barcode FROM products").get() as {
      id: string;
      org_id: string;
      sku: string;
      barcode: string | null;
    };
    expect(product).toEqual({
      id: "p-legacy",
      org_id: "org-jaro",
      sku: "LEG-1",
      barcode: null,
    });
    const movement = db
      .prepare("SELECT org_id, quantity_milli FROM movements WHERE id = 'mv-legacy'")
      .get() as { org_id: string; quantity_milli: number };
    expect(movement).toEqual({ org_id: "org-jaro", quantity_milli: 5000 });
    const settings = db
      .prepare("SELECT org_id, value FROM settings WHERE key = 'storeName'")
      .get() as { org_id: string; value: string };
    expect(settings).toEqual({ org_id: "org-jaro", value: "Legacy Stall" });
    expect(db.prepare("SELECT username FROM users WHERE username = 'admin'").get()).toBeTruthy();
    expect(db.prepare("SELECT session_version FROM users WHERE username = 'admin'").get()).toEqual({
      session_version: 0,
    });
    expect(db.prepare("PRAGMA user_version").get()).toEqual({ user_version: 3 });
  });
});
