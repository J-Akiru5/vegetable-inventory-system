import { randomUUID } from "node:crypto";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { closeTestDb, resetDb, sql } from "./helpers/test-db";

const { closeDatabase, createMovement, createProduct, DEFAULT_ORG_ID } = await import(
  "../src/index"
);

const ORG = DEFAULT_ORG_ID;

// Every relation the applied Supabase migration owns in `public`.
const TABLES = [
  "ai_providers",
  "audit_log",
  "idempotency_keys",
  "lots",
  "membership_permissions",
  "memberships",
  "movements",
  "organizations",
  "platform_admins",
  "products",
  "settings",
  "suppliers",
  "users",
];
const VIEWS = ["v_lot_stock", "v_product_stock"];

const now = (): string => new Date().toISOString();

beforeEach(async () => {
  await resetDb();
});

afterAll(async () => {
  await closeDatabase();
  await closeTestDb();
});

describe("Supabase initial migration", () => {
  it("creates the expected tables and projection views with RLS enabled", async () => {
    const relations = await sql<{ table_name: string; table_type: string }>(
      `SELECT table_name, table_type FROM information_schema.tables
       WHERE table_schema = 'public'`,
    );
    const tables = new Set(
      relations.filter((row) => row.table_type === "BASE TABLE").map((row) => row.table_name),
    );
    const views = new Set(
      relations.filter((row) => row.table_type === "VIEW").map((row) => row.table_name),
    );
    for (const table of TABLES) {
      expect(tables.has(table), `missing table public.${table}`).toBe(true);
    }
    for (const view of VIEWS) {
      expect(views.has(view), `missing view public.${view}`).toBe(true);
    }

    // RLS is defense in depth for direct Supabase clients, so every public
    // application table must opt in (the server uses the service role).
    const rlsRows = await sql<{ relname: string; relrowsecurity: boolean }>(
      `SELECT c.relname, c.relrowsecurity FROM pg_class c
       WHERE c.relnamespace = 'public'::regnamespace AND c.relkind = 'r'`,
    );
    const rls = new Map(rlsRows.map((row) => [row.relname, row.relrowsecurity]));
    for (const table of TABLES) {
      expect(rls.get(table), `RLS not enabled on public.${table}`).toBe(true);
    }
  });

  it("enforces the ledger invariants at the schema level", async () => {
    const first = await createProduct(ORG, {
      sku: "SCHEMA-ONE",
      name: "Schema one",
      category: "Test",
      unit: "kg",
    });
    const second = await createProduct(ORG, {
      sku: "SCHEMA-TWO",
      name: "Schema two",
      category: "Test",
      unit: "kg",
    });
    const received = await createMovement(ORG, {
      type: "receive",
      productId: first.id,
      quantityMilli: 1000,
      unitCostCentavos: 5000,
      lot: { lotCode: "SCHEMA-LOT" },
      idempotencyKey: "schema-receive",
    });
    const lotId = received.movement.lotId;

    // Append-only: the trigger rejects both mutation paths.
    await expect(
      sql("UPDATE movements SET quantity_milli = 1 WHERE id = $1 AND org_id = $2", [
        received.movement.id,
        ORG,
      ]),
    ).rejects.toThrow(/append-only/i);
    await expect(
      sql("DELETE FROM movements WHERE id = $1 AND org_id = $2", [received.movement.id, ORG]),
    ).rejects.toThrow(/append-only/i);

    // Overdraw: the trigger rejects a negative movement beyond lot stock.
    await expect(
      sql(
        `INSERT INTO movements
         (id, org_id, lot_id, product_id, type, quantity_milli, unit_cost_centavos, reason, note, reference, occurred_at, created_by, idempotency_key, created_at)
         VALUES ($1, $2, $3, $4, 'issue', -1001, 5000, NULL, NULL, NULL, $5, 'Admin', $6, $5)`,
        [randomUUID(), ORG, lotId, first.id, now(), `schema-overdraw-${randomUUID()}`],
      ),
    ).rejects.toThrow(/insufficient_stock/);

    // Lot/product integrity: a lot cannot back another product's movement.
    await expect(
      sql(
        `INSERT INTO movements
         (id, org_id, lot_id, product_id, type, quantity_milli, unit_cost_centavos, reason, note, reference, occurred_at, created_by, idempotency_key, created_at)
         VALUES ($1, $2, $3, $4, 'issue', -100, 5000, NULL, NULL, NULL, $5, 'Admin', $6, $5)`,
        [randomUUID(), ORG, lotId, second.id, now(), `schema-mismatch-${randomUUID()}`],
      ),
    ).rejects.toThrow(/lot_product_mismatch/);

    // Auth linkage: a profile cannot exist without its Supabase auth user.
    const at = now();
    await expect(
      sql(
        `INSERT INTO users (id, username, name, created_at, updated_at)
         VALUES ($1, 'ghost-profile', 'Ghost', $2, $2)`,
        [randomUUID(), at],
      ),
    ).rejects.toThrow(/users_id_fkey/);
  });

  it("reconciles the stock views with the append-only ledger", async () => {
    const product = await createProduct(ORG, {
      sku: "SCHEMA-STOCK",
      name: "Schema stock",
      category: "Test",
      unit: "kg",
      reorderPointMilli: 1000,
    });
    const lotA = await createMovement(ORG, {
      type: "receive",
      productId: product.id,
      quantityMilli: 4000,
      unitCostCentavos: 2000,
      lot: { lotCode: "LOT-A" },
      idempotencyKey: "schema-stock-a",
    });
    const lotB = await createMovement(ORG, {
      type: "receive",
      productId: product.id,
      quantityMilli: 2000,
      unitCostCentavos: 5000,
      lot: { lotCode: "LOT-B" },
      idempotencyKey: "schema-stock-b",
    });
    await createMovement(ORG, {
      type: "issue",
      productId: product.id,
      lotId: lotA.movement.lotId ?? undefined,
      quantityMilli: 1500,
      idempotencyKey: "schema-stock-issue",
    });
    await createMovement(ORG, {
      type: "waste",
      productId: product.id,
      lotId: lotB.movement.lotId ?? undefined,
      quantityMilli: 500,
      reason: "spoilage",
      idempotencyKey: "schema-stock-waste",
    });

    const productRows = await sql<{
      stock_milli: number;
      value_centavos: number;
      lot_count: number;
      status: string;
    }>(
      `SELECT stock_milli::int AS stock_milli, value_centavos, lot_count::int AS lot_count, status
       FROM v_product_stock WHERE id = $1 AND org_id = $2`,
      [product.id, ORG],
    );
    expect(productRows[0]).toEqual({
      stock_milli: 4000,
      value_centavos: 12500,
      lot_count: 2,
      status: "ok",
    });

    const lotRows = await sql<{ lot_code: string; stock_milli: number }>(
      `SELECT lot_code, stock_milli::int AS stock_milli
       FROM v_lot_stock WHERE product_id = $1 AND org_id = $2 ORDER BY lot_code`,
      [product.id, ORG],
    );
    expect(lotRows).toEqual([
      { lot_code: "LOT-A", stock_milli: 2500 },
      { lot_code: "LOT-B", stock_milli: 1500 },
    ]);

    // The product view is exactly the per-lot view summed.
    const lotTotalRows = await sql<{ n: number }>(
      `SELECT COALESCE(SUM(stock_milli), 0)::int AS n
       FROM v_lot_stock WHERE product_id = $1 AND org_id = $2`,
      [product.id, ORG],
    );
    expect(lotTotalRows[0]?.n).toBe(productRows[0]?.stock_milli);

    // And the ledger is exactly the view: quantity and centavo value.
    const ledgerRows = await sql<{ stock_milli: number; value_centavos: number }>(
      `SELECT COALESCE(SUM(quantity_milli), 0)::int AS stock_milli,
              floor((COALESCE(SUM(quantity_milli * unit_cost_centavos), 0) + 500) / 1000)::int AS value_centavos
       FROM movements WHERE product_id = $1 AND org_id = $2`,
      [product.id, ORG],
    );
    expect(ledgerRows[0]).toEqual({
      stock_milli: productRows[0]?.stock_milli,
      value_centavos: productRows[0]?.value_centavos,
    });

    const negative = await sql<{ lot_id: string }>(
      "SELECT lot_id FROM v_lot_stock WHERE org_id = $1 AND stock_milli < 0",
      [ORG],
    );
    expect(negative).toEqual([]);
  });
});
