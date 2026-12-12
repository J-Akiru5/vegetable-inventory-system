import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeEach, describe, expect, it } from "vitest";

const tempDir = mkdtempSync(join(tmpdir(), "vis-db-seed-"));
process.env.DATABASE_PATH = join(tempDir, "seed.db");

const {
  closeDatabase,
  DEFAULT_ORG_ID,
  getCatalog,
  getDashboard,
  getDb,
  getReports,
  listProducts,
  resetDatabase,
} = await import("../src/index");
const ORG = DEFAULT_ORG_ID;
const { seedDatabase } = await import("../src/seed");

function count(table: string): number {
  return Number((getDb().prepare(`SELECT COUNT(*) AS n FROM ${table}`).get() as { n: number }).n);
}

function productSnapshot(): Array<Record<string, unknown>> {
  const rows = getDb()
    .prepare(
      "SELECT id, stock_milli, value_centavos, lot_count, status FROM v_product_stock ORDER BY id",
    )
    .all() as Array<Record<string, unknown>>;
  return rows.map((row) => ({ ...row }));
}

function lotSnapshot(): Array<Record<string, unknown>> {
  const rows = getDb()
    .prepare(
      "SELECT lot_code, supplier_id, stock_milli, unit_cost_centavos FROM v_lot_stock ORDER BY lot_code",
    )
    .all() as Array<Record<string, unknown>>;
  return rows.map((row) => ({ ...row }));
}

beforeEach(() => {
  resetDatabase();
});

afterAll(() => {
  closeDatabase();
  rmSync(tempDir, { recursive: true, force: true });
});

describe("demo seed", () => {
  it("builds two organizations and two weeks of ledger activity", () => {
    expect(count("products")).toBe(0);
    const summary = seedDatabase();
    expect(summary).toEqual({ products: 16, suppliers: 4, lots: 18, movements: 48 });

    expect(count("products")).toBe(16);
    expect(count("suppliers")).toBe(4);
    expect(count("lots")).toBe(18);
    expect(count("movements")).toBe(48);

    const db = getDb();

    // The projection is the ledger, everywhere.
    const mismatches = db
      .prepare(
        `SELECT p.id FROM v_product_stock p
         WHERE p.stock_milli <> (
           SELECT COALESCE(SUM(m.quantity_milli), 0) FROM movements m WHERE m.product_id = p.id
         )`,
      )
      .all();
    expect(mismatches).toEqual([]);

    const negativeLots = db
      .prepare("SELECT lot_id, stock_milli FROM v_lot_stock WHERE stock_milli < 0")
      .all();
    expect(negativeLots).toEqual([]);

    const missingCosts = db
      .prepare("SELECT COUNT(*) AS n FROM movements WHERE unit_cost_centavos IS NULL")
      .get() as { n: number };
    expect(missingCosts.n).toBe(0);

    const missingLots = db
      .prepare(
        "SELECT COUNT(*) AS n FROM movements WHERE type IN ('receive','issue','waste','return') AND lot_id IS NULL",
      )
      .get() as { n: number };
    expect(missingLots.n).toBe(0);

    const integrity = db.prepare("PRAGMA integrity_check").get() as {
      integrity_check: string;
    };
    expect(integrity.integrity_check).toBe("ok");
    expect(db.prepare("PRAGMA foreign_key_check").all()).toEqual([]);

    // Two weeks of movements, ending recently.
    const span = db
      .prepare("SELECT MIN(occurred_at) AS first, MAX(occurred_at) AS last FROM movements")
      .get() as { first: string; last: string };
    const firstDaysAgo = (Date.now() - Date.parse(span.first)) / 86_400_000;
    const lastDaysAgo = (Date.now() - Date.parse(span.last)) / 86_400_000;
    expect(firstDaysAgo).toBeGreaterThanOrEqual(12);
    expect(lastDaysAgo).toBeLessThan(2);

    const typeCounts = db
      .prepare("SELECT type, COUNT(*) AS n FROM movements GROUP BY type")
      .all() as Array<{ type: string; n: number }>;
    const byType = Object.fromEntries(typeCounts.map((row) => [row.type, Number(row.n)]));
    expect(byType).toMatchObject({
      receive: 17,
      issue: 17,
      waste: 10,
      adjust: 3,
      return: 1,
    });

    // Low and expiring stock is present for the dashboard.
    const low = listProducts(ORG, { status: "low" });
    expect(low.map((product) => product.name)).toEqual(
      expect.arrayContaining(["Kangkong", "Okra"]),
    );

    const expiring = db
      .prepare(
        `SELECT lot_id FROM v_lot_stock
         WHERE org_id = ? AND stock_milli > 0 AND expires_at IS NOT NULL AND expires_at <= ?`,
      )
      .all(ORG, new Date(Date.now() + 3 * 86_400_000).toISOString()) as Array<{ lot_id: string }>;
    expect(expiring.length).toBeGreaterThanOrEqual(3);

    const dashboard = getDashboard(ORG);
    expect(dashboard.kpis.lowStockCount).toBe(2);
    expect(dashboard.kpis.expiringCount).toBe(expiring.length);
    expect(dashboard.kpis.inventoryValueCentavos).toBeGreaterThan(0);
    expect(dashboard.kpis.waste7dCentavos).toBeGreaterThan(0);
    expect(dashboard.kpis.movementCount7d).toBeGreaterThan(0);
    expect(dashboard.categoryBreakdown.reduce((sum, row) => sum + row.valueCentavos, 0)).toBe(
      dashboard.kpis.inventoryValueCentavos,
    );
    expect(dashboard.expiring.map((lot) => lot.stockMilli).every((stock) => stock > 0)).toBe(true);

    const report = getReports(ORG, 7);
    expect(report.totals.receivedCentavos).toBeGreaterThan(0);
    expect(report.totals.issuedCentavos).toBeGreaterThan(0);
    expect(report.totals.wastedCentavos).toBeGreaterThan(0);
    expect(report.wasteByReason.length).toBeGreaterThan(0);
    expect(report.topWasteProducts.length).toBeGreaterThan(0);

    // Seeded waste is valued, not zero: every reason and top-product row has
    // a positive centavo value, and the reason groups add up to the total.
    expect(report.wasteByReason.every((row) => row.valueCentavos > 0)).toBe(true);
    expect(report.topWasteProducts.every((row) => row.valueCentavos > 0)).toBe(true);
    expect(report.wasteByReason.reduce((sum, row) => sum + row.valueCentavos, 0)).toBe(
      report.totals.wastedCentavos,
    );
    expect(report.totals.wastedCentavos).toBe(dashboard.kpis.waste7dCentavos);

    const catalog = getCatalog(ORG);
    expect(catalog.products).toHaveLength(12);
    expect(catalog.suppliers).toHaveLength(3);
    expect(catalog.lots.length).toBeGreaterThan(0);
    expect(catalog.version.length).toBeGreaterThan(0);
  });

  it("refuses to overwrite a non-empty database", () => {
    seedDatabase();
    expect(() => seedDatabase()).toThrow(/not empty/i);
    expect(count("products")).toBe(16);
    expect(count("movements")).toBe(48);
  });

  it("produces the same stock and lots every time it runs from empty", () => {
    const firstSummary = seedDatabase();
    const firstProducts = productSnapshot();
    const firstLots = lotSnapshot();

    resetDatabase();
    const secondSummary = seedDatabase();

    expect(secondSummary).toEqual(firstSummary);
    expect(productSnapshot()).toEqual(firstProducts);
    expect(lotSnapshot()).toEqual(firstLots);
  });
});
