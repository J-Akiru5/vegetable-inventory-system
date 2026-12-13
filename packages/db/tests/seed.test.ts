import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { closeTestDb, resetDb, sql } from "./helpers/test-db";

/**
 * The deterministic demo seed was retired with the Postgres cutover (it needed
 * Supabase Auth users the package must not create). Its coverage is replaced
 * here by a small fixture built from the repository API: two organizations with
 * independent ledgers, checked through the dashboard, report and catalog
 * projections.
 */
const {
  closeDatabase,
  createMovement,
  createOrganization,
  createProduct,
  createSupplier,
  DEFAULT_ORG_ID,
  getCatalog,
  getDashboard,
  getReports,
} = await import("../src/index");

const ORG = DEFAULT_ORG_ID;

beforeEach(async () => {
  await resetDb();
});

afterAll(async () => {
  await closeDatabase();
  await closeTestDb();
});

describe("two-organization fixture", () => {
  it("projects each organization's dashboard, reports and catalog from its own ledger", async () => {
    const second = await createOrganization({ name: "Second Stall", slug: "second-stall" });

    const jaroSupplier = await createSupplier(ORG, { name: "Jaro Farms" });
    const secondSupplier = await createSupplier(second.id, { name: "Second Farms" });

    const kangkong = await createProduct(ORG, {
      sku: "FIX-KANGKONG",
      name: "Kangkong",
      category: "Leafy greens",
      unit: "bunch",
      reorderPointMilli: 3000,
      defaultCostCentavos: 1500,
    });
    const okra = await createProduct(second.id, {
      sku: "FIX-OKRA",
      name: "Okra",
      category: "Fruit vegetables",
      unit: "kg",
      reorderPointMilli: 1000,
      defaultCostCentavos: 3000,
    });

    const jaroReceive = await createMovement(ORG, {
      type: "receive",
      productId: kangkong.id,
      quantityMilli: 5000,
      unitCostCentavos: 2000,
      lot: { lotCode: "JARO-K1", supplierId: jaroSupplier.id },
      idempotencyKey: "fixture-jaro-receive",
    });
    await createMovement(ORG, {
      type: "issue",
      productId: kangkong.id,
      lotId: jaroReceive.movement.lotId ?? undefined,
      quantityMilli: 2000,
      idempotencyKey: "fixture-jaro-issue",
    });
    await createMovement(ORG, {
      type: "waste",
      productId: kangkong.id,
      lotId: jaroReceive.movement.lotId ?? undefined,
      quantityMilli: 500,
      reason: "spoilage",
      idempotencyKey: "fixture-jaro-waste",
    });

    const secondReceive = await createMovement(second.id, {
      type: "receive",
      productId: okra.id,
      quantityMilli: 3000,
      unitCostCentavos: 4000,
      lot: { lotCode: "SECOND-O1", supplierId: secondSupplier.id },
      idempotencyKey: "fixture-second-receive",
    });
    await createMovement(second.id, {
      type: "issue",
      productId: okra.id,
      lotId: secondReceive.movement.lotId ?? undefined,
      quantityMilli: 500,
      idempotencyKey: "fixture-second-issue",
    });

    // Every product projection is its own ledger, for both organizations.
    const mismatches = await sql<{ id: string }>(
      `SELECT p.id FROM v_product_stock p
       WHERE p.stock_milli <> (
         SELECT COALESCE(SUM(m.quantity_milli), 0) FROM movements m
         WHERE m.product_id = p.id AND m.org_id = p.org_id
       )`,
    );
    expect(mismatches).toEqual([]);

    const jaroDashboard = await getDashboard(ORG);
    expect(jaroDashboard.kpis.inventoryValueCentavos).toBe(5000);
    expect(jaroDashboard.kpis.lowStockCount).toBe(1);
    expect(jaroDashboard.kpis.waste7dCentavos).toBe(1000);
    expect(jaroDashboard.kpis.movementCount7d).toBe(3);
    expect(jaroDashboard.categoryBreakdown).toEqual([
      { category: "Leafy greens", valueCentavos: 5000 },
    ]);
    expect(jaroDashboard.lowStock.map((product) => product.id)).toEqual([kangkong.id]);

    const secondDashboard = await getDashboard(second.id);
    expect(secondDashboard.kpis.inventoryValueCentavos).toBe(10000);
    expect(secondDashboard.kpis.lowStockCount).toBe(0);
    expect(secondDashboard.kpis.waste7dCentavos).toBe(0);
    expect(secondDashboard.kpis.movementCount7d).toBe(2);
    expect(secondDashboard.categoryBreakdown).toEqual([
      { category: "Fruit vegetables", valueCentavos: 10000 },
    ]);
    expect(secondDashboard.lowStock).toEqual([]);

    const jaroReport = await getReports(ORG, 7);
    expect(jaroReport.totals).toEqual({
      receivedCentavos: 10000,
      wastedCentavos: 1000,
      issuedCentavos: 4000,
    });
    expect(jaroReport.wasteByReason).toEqual([
      { reason: "spoilage", quantityMilli: 500, valueCentavos: 1000 },
    ]);
    expect(jaroReport.valueByCategory).toEqual([
      { category: "Leafy greens", valueCentavos: 5000 },
    ]);
    expect(jaroReport.topWasteProducts).toEqual([
      { productId: kangkong.id, name: "Kangkong", quantityMilli: 500, valueCentavos: 1000 },
    ]);

    const secondReport = await getReports(second.id, 7);
    expect(secondReport.totals).toEqual({
      receivedCentavos: 12000,
      wastedCentavos: 0,
      issuedCentavos: 2000,
    });
    expect(secondReport.wasteByReason).toEqual([]);
    expect(secondReport.topWasteProducts).toEqual([]);
    expect(secondReport.valueByCategory).toEqual([
      { category: "Fruit vegetables", valueCentavos: 10000 },
    ]);

    const jaroCatalog = await getCatalog(ORG);
    expect(jaroCatalog.products.map((product) => product.sku)).toEqual(["FIX-KANGKONG"]);
    expect(jaroCatalog.lots.map((lot) => lot.lotCode)).toEqual(["JARO-K1"]);
    expect(jaroCatalog.lots[0]?.supplierName).toBe("Jaro Farms");
    expect(jaroCatalog.suppliers.map((supplier) => supplier.name)).toEqual(["Jaro Farms"]);
    expect(jaroCatalog.version.length).toBeGreaterThan(0);

    const secondCatalog = await getCatalog(second.id);
    expect(secondCatalog.products.map((product) => product.sku)).toEqual(["FIX-OKRA"]);
    expect(secondCatalog.lots.map((lot) => lot.lotCode)).toEqual(["SECOND-O1"]);
    expect(secondCatalog.lots[0]?.supplierName).toBe("Second Farms");
    expect(secondCatalog.suppliers.map((supplier) => supplier.name)).toEqual(["Second Farms"]);
    expect(secondCatalog.version.length).toBeGreaterThan(0);

    const counts = await sql<{ org_id: string; products: number; movements: number }>(
      `SELECT o.id AS org_id,
              (SELECT COUNT(*)::int FROM products p WHERE p.org_id = o.id) AS products,
              (SELECT COUNT(*)::int FROM movements m WHERE m.org_id = o.id) AS movements
       FROM organizations o`,
    );
    const byOrg = new Map(counts.map((row) => [row.org_id, row]));
    expect(byOrg.get(ORG)).toEqual({ org_id: ORG, products: 1, movements: 3 });
    expect(byOrg.get(second.id)).toEqual({ org_id: second.id, products: 1, movements: 2 });
  });
});
