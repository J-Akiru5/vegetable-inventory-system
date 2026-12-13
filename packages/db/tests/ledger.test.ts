import { randomUUID } from "node:crypto";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { closeTestDb, resetDb, sql } from "./helpers/test-db";

const {
  AppError,
  closeDatabase,
  DEFAULT_ORG_ID,
  createMovement,
  createProduct,
  getDashboard,
  getProduct,
  getReports,
  listMovementsPage,
  listProducts,
  listProductsPage,
  paginationMeta,
  syncMovements,
  updateProduct,
  updateSettings,
} = await import("../src/index");

type Product = Awaited<ReturnType<typeof createProduct>>;
type MovementResult = Awaited<ReturnType<typeof createMovement>>;
type AppErrorInstance = InstanceType<typeof AppError>;

const ORG = DEFAULT_ORG_ID;

let productSeq = 0;

async function makeProduct(): Promise<Product> {
  productSeq += 1;
  return createProduct(ORG, {
    sku: `TEST-${productSeq}`,
    name: `Test vegetable ${productSeq}`,
    category: "Test category",
    unit: "kg",
    reorderPointMilli: 1000,
    shelfLifeDays: 10,
    defaultCostCentavos: 5000,
  });
}

interface ReceiveOptions {
  cost?: number;
  lotCode?: string;
  expiresAt?: string;
  occurredAt?: string;
  key?: string;
}

async function receive(
  productId: string,
  quantityMilli: number,
  options: ReceiveOptions = {},
): Promise<MovementResult> {
  return createMovement(ORG, {
    type: "receive",
    productId,
    quantityMilli,
    unitCostCentavos: options.cost ?? 5000,
    lot: {
      lotCode: options.lotCode ?? `LOT-${randomUUID().slice(0, 8)}`,
      expiresAt: options.expiresAt,
    },
    occurredAt: options.occurredAt,
    idempotencyKey: options.key ?? `receive-${randomUUID()}`,
  });
}

async function captureError(fn: () => Promise<unknown>): Promise<AppErrorInstance> {
  try {
    await fn();
  } catch (error) {
    if (error instanceof AppError) return error;
    throw error;
  }
  throw new Error("Expected an AppError");
}

async function stockOf(
  productId: string,
): Promise<{ stockMilli: number; valueCentavos: number; status: string }> {
  const rows = await sql<{ stock_milli: number; value_centavos: number; status: string }>(
    `SELECT stock_milli::int AS stock_milli, value_centavos, status
     FROM v_product_stock WHERE id = $1 AND org_id = $2`,
    [productId, ORG],
  );
  const row = rows[0];
  if (!row) throw new Error(`No stock projection for product ${productId}`);
  return {
    stockMilli: row.stock_milli,
    valueCentavos: row.value_centavos,
    status: row.status,
  };
}

async function countRows(table: "movements" | "lots"): Promise<number> {
  const rows = await sql<{ n: number }>(`SELECT COUNT(*)::int AS n FROM ${table}`);
  return rows[0]?.n ?? 0;
}

beforeEach(async () => {
  await resetDb();
});

afterAll(async () => {
  await closeDatabase();
  await closeTestDb();
});

describe("ledger projection", () => {
  it("derives stock from movements and values it at lot cost", async () => {
    const product = await makeProduct();
    const received = await receive(product.id, 10000, {
      lotCode: "LOT-MAIN",
      expiresAt: "2027-01-31T00:00:00.000Z",
      key: "stock-receive",
    });
    const lotId = received.movement.lotId;
    expect(lotId).toBeTruthy();

    await createMovement(ORG, {
      type: "issue",
      productId: product.id,
      lotId: lotId ?? undefined,
      quantityMilli: 3000,
      idempotencyKey: "stock-issue",
    });
    await createMovement(ORG, {
      type: "waste",
      productId: product.id,
      lotId: lotId ?? undefined,
      quantityMilli: 500,
      reason: "trim",
      idempotencyKey: "stock-waste",
    });
    await createMovement(ORG, {
      type: "return",
      productId: product.id,
      lotId: lotId ?? undefined,
      quantityMilli: 1000,
      idempotencyKey: "stock-return",
    });
    await createMovement(ORG, {
      type: "adjust",
      direction: "out",
      productId: product.id,
      lotId: lotId ?? undefined,
      quantityMilli: 200,
      reason: "count correction",
      idempotencyKey: "stock-adjust-out",
    });
    await createMovement(ORG, {
      type: "adjust",
      direction: "in",
      productId: product.id,
      quantityMilli: 300,
      reason: "count correction",
      idempotencyKey: "stock-adjust-in",
    });

    const summaryRows = await sql<{
      stock_milli: number;
      value_centavos: number;
      lot_count: number;
    }>(
      `SELECT stock_milli::int AS stock_milli, value_centavos, lot_count::int AS lot_count
       FROM v_product_stock WHERE id = $1 AND org_id = $2`,
      [product.id, ORG],
    );
    const summary = summaryRows[0];
    const ledgerRows = await sql<{ n: number }>(
      `SELECT COALESCE(SUM(quantity_milli), 0)::int AS n
       FROM movements WHERE product_id = $1 AND org_id = $2`,
      [product.id, ORG],
    );
    const ledger = ledgerRows[0];

    expect(summary?.stock_milli).toBe(7600);
    expect(summary?.value_centavos).toBe(38000);
    expect(summary?.lot_count).toBe(2);
    expect(ledger?.n).toBe(summary?.stock_milli);

    const lotRows = await sql<{ lot_id: string; stock_milli: number; ledger: number }>(
      `SELECT v.lot_id, v.stock_milli::int AS stock_milli,
              COALESCE((SELECT SUM(m.quantity_milli) FROM movements m WHERE m.lot_id = v.lot_id), 0)::int AS ledger
       FROM v_lot_stock v WHERE v.product_id = $1 AND v.org_id = $2`,
      [product.id, ORG],
    );
    expect(lotRows).toHaveLength(2);
    for (const row of lotRows) {
      expect(row.stock_milli).toBe(row.ledger);
    }

    // The adjustment-in without a lot created its own adjustment lot.
    const adjustmentLot = (await getProduct(ORG, product.id)).lots.find((lot) =>
      lot.lotCode.startsWith("ADJ-"),
    );
    expect(adjustmentLot).toBeDefined();
    expect(adjustmentLot?.stockMilli).toBe(300);
    expect(adjustmentLot?.unitCostCentavos).toBe(5000);

    // No table stores a stock column: the only source is the ledger.
    const columnRows = await sql<{ table_name: string; column_name: string }>(
      `SELECT table_name, column_name FROM information_schema.columns
       WHERE table_schema = 'public' AND table_name IN ('products', 'lots')`,
    );
    const columnsOf = (table: string): string[] =>
      columnRows.filter((row) => row.table_name === table).map((row) => row.column_name);
    expect(columnsOf("products")).not.toContain("stock_milli");
    expect(columnsOf("lots")).not.toContain("stock_milli");

    const issueCostRows = await sql<{ unit_cost_centavos: number }>(
      `SELECT unit_cost_centavos FROM movements
       WHERE idempotency_key = 'stock-issue' AND org_id = $1`,
      [ORG],
    );
    expect(issueCostRows[0]?.unit_cost_centavos).toBe(5000);
  });
});

describe("overdraw protection", () => {
  it("rejects a single-lot overdraw and keeps the ledger unchanged", async () => {
    const product = await makeProduct();
    const received = await receive(product.id, 1000, { lotCode: "LOT-SMALL", key: "over-receive" });
    const lotId = received.movement.lotId ?? "";

    const explicit = await captureError(() =>
      createMovement(ORG, {
        type: "issue",
        productId: product.id,
        lotId,
        quantityMilli: 1001,
        idempotencyKey: "over-explicit",
      }),
    );
    expect(explicit.code).toBe("insufficient_stock");
    expect(explicit.details).toEqual({ availableMilli: 1000 });

    const fefo = await captureError(() =>
      createMovement(ORG, {
        type: "issue",
        productId: product.id,
        quantityMilli: 1001,
        idempotencyKey: "over-fefo",
      }),
    );
    expect(fefo.code).toBe("insufficient_stock");
    expect(fefo.details).toEqual({
      requiredMilli: 1001,
      largestLotMilli: 1000,
      availableMilli: 1000,
    });

    expect(await countRows("movements")).toBe(1);
    expect((await stockOf(product.id)).stockMilli).toBe(1000);

    await createMovement(ORG, {
      type: "issue",
      productId: product.id,
      lotId,
      quantityMilli: 1000,
      idempotencyKey: "over-exact",
    });
    expect((await stockOf(product.id)).stockMilli).toBe(0);

    const empty = await captureError(() =>
      createMovement(ORG, {
        type: "issue",
        productId: product.id,
        lotId,
        quantityMilli: 1,
        idempotencyKey: "over-empty",
      }),
    );
    expect(empty.code).toBe("insufficient_stock");
    expect(empty.details).toEqual({ availableMilli: 0 });
  });

  it("rejects a direct SQL overdraw at the schema level", async () => {
    const product = await makeProduct();
    const received = await receive(product.id, 1000, {
      lotCode: "LOT-DIRECT",
      key: "direct-receive",
    });
    const now = new Date().toISOString();

    await expect(
      sql(
        `INSERT INTO movements
         (id, org_id, lot_id, product_id, type, quantity_milli, unit_cost_centavos, reason, note, reference, occurred_at, created_by, idempotency_key, created_at)
         VALUES ($1, $2, $3, $4, 'issue', -2000, 5000, NULL, NULL, NULL, $5, 'Admin', $6, $7)`,
        [
          randomUUID(),
          ORG,
          received.movement.lotId,
          product.id,
          now,
          `direct-${randomUUID()}`,
          now,
        ],
      ),
    ).rejects.toThrow(/insufficient_stock/);

    expect((await stockOf(product.id)).stockMilli).toBe(1000);
  });
});

describe("idempotent movement creation", () => {
  it("returns the original movement for a repeated payload and rejects a changed one", async () => {
    const product = await makeProduct();
    const payload = {
      type: "receive" as const,
      productId: product.id,
      quantityMilli: 5000,
      unitCostCentavos: 4000,
      lot: { lotCode: "LOT-DUP" },
      occurredAt: "2026-12-01T08:00:00.000Z",
      idempotencyKey: "duplicate-key",
    };

    const first = await createMovement(ORG, payload);
    expect(first.duplicate).toBeUndefined();

    const second = await createMovement(ORG, payload);
    expect(second.duplicate).toBe(true);
    expect(second.movement.id).toBe(first.movement.id);
    expect(second.movement.quantityMilli).toBe(5000);

    const reuse = await captureError(() =>
      createMovement(ORG, { ...payload, quantityMilli: 4000 }),
    );
    expect(reuse.code).toBe("idempotency_reuse");
    expect(reuse.status).toBe(409);

    // Reuse is detected before payload validation, so a different payload is
    // reported as a conflict rather than as invalid input.
    const invalidReuse = await captureError(() =>
      createMovement(ORG, { ...payload, quantityMilli: 0 }),
    );
    expect(invalidReuse.code).toBe("idempotency_reuse");

    expect(await countRows("movements")).toBe(1);
    expect(await countRows("lots")).toBe(1);
    expect((await stockOf(product.id)).stockMilli).toBe(5000);
  });
});

describe("offline sync", () => {
  it("reports duplicates and key reuse without posting twice", async () => {
    const product = await makeProduct();
    const input = {
      type: "receive" as const,
      productId: product.id,
      quantityMilli: 1000,
      unitCostCentavos: 5000,
      lot: { lotCode: "LOT-SYNC" },
      idempotencyKey: "sync-key",
    };

    const first = await createMovement(ORG, input);
    const results = await syncMovements(ORG, [input, { ...input, quantityMilli: 500 }]);

    expect(results).toHaveLength(2);
    expect(results[0]?.status).toBe("duplicate");
    expect(results[0]?.movement?.id).toBe(first.movement.id);
    expect(results[1]?.status).toBe("conflict");
    expect(results[1]?.message).toMatch(/idempotency/i);

    expect(await countRows("movements")).toBe(1);
    expect((await stockOf(product.id)).stockMilli).toBe(1000);
  });
});

describe("FEFO allocation", () => {
  it("issues from the earliest-expiring lot that can cover the quantity", async () => {
    const product = await makeProduct();
    const late = await receive(product.id, 5000, {
      cost: 4000,
      lotCode: "LOT-LATE",
      expiresAt: "2030-01-10T00:00:00.000Z",
      occurredAt: "2026-12-01T08:00:00.000Z",
      key: "fefo-late",
    });
    const early = await receive(product.id, 2000, {
      cost: 3000,
      lotCode: "LOT-EARLY",
      expiresAt: "2027-01-10T00:00:00.000Z",
      occurredAt: "2026-12-02T08:00:00.000Z",
      key: "fefo-early",
    });

    const issued = await createMovement(ORG, {
      type: "issue",
      productId: product.id,
      quantityMilli: 1500,
      occurredAt: "2026-12-03T09:00:00.000Z",
      idempotencyKey: "fefo-issue-1",
    });

    expect(issued.movement.lotId).toBe(early.movement.lotId);
    expect(issued.movement.unitCostCentavos).toBe(3000);
    expect(issued.movement.lotId).not.toBe(late.movement.lotId);
  });

  it("allocates one lot at a time and reports the total available when no lot can cover", async () => {
    const product = await makeProduct();
    const early = await receive(product.id, 1000, {
      cost: 5000,
      lotCode: "LOT-TINY",
      expiresAt: "2027-01-10T00:00:00.000Z",
      key: "fefo-tiny",
    });
    const late = await receive(product.id, 5000, {
      cost: 5000,
      lotCode: "LOT-BULK",
      expiresAt: "2030-01-10T00:00:00.000Z",
      key: "fefo-bulk",
    });

    // FEFO order would prefer the tiny lot, but a movement cannot split lots,
    // so the earliest lot that can cover the whole quantity wins.
    const issued = await createMovement(ORG, {
      type: "issue",
      productId: product.id,
      quantityMilli: 2000,
      idempotencyKey: "fefo-single-lot",
    });
    expect(issued.movement.lotId).toBe(late.movement.lotId);

    const earlyStock = (await getProduct(ORG, product.id)).lots.find(
      (lot) => lot.id === early.movement.lotId,
    );
    expect(earlyStock?.stockMilli).toBe(1000);
    expect((await stockOf(product.id)).stockMilli).toBe(4000);

    const error = await captureError(() =>
      createMovement(ORG, {
        type: "issue",
        productId: product.id,
        quantityMilli: 4000,
        idempotencyKey: "fefo-no-single-lot",
      }),
    );
    expect(error.code).toBe("insufficient_stock");
    expect(error.details).toEqual({
      requiredMilli: 4000,
      largestLotMilli: 3000,
      availableMilli: 4000,
    });
    expect((await stockOf(product.id)).stockMilli).toBe(4000);
  });

  it("puts lots with no expiry behind dated lots", async () => {
    const product = await makeProduct();
    const undated = await receive(product.id, 5000, {
      lotCode: "LOT-UNDATED",
      key: "fefo-undated",
    });
    const dated = await receive(product.id, 5000, {
      lotCode: "LOT-DATED",
      expiresAt: "2030-01-10T00:00:00.000Z",
      key: "fefo-dated",
    });

    const issued = await createMovement(ORG, {
      type: "issue",
      productId: product.id,
      quantityMilli: 1000,
      idempotencyKey: "fefo-undated-issue",
    });
    expect(issued.movement.lotId).toBe(dated.movement.lotId);
    expect(issued.movement.lotId).not.toBe(undated.movement.lotId);
  });
});

describe("movement validation", () => {
  it("requires reasons, lots and costs before writing anything", async () => {
    const product = await makeProduct();
    const received = await receive(product.id, 5000, {
      lotCode: "LOT-VALID",
      key: "valid-receive",
    });
    const lotId = received.movement.lotId ?? "";

    const cases: Array<{ name: string; input: Parameters<typeof createMovement>[1] }> = [
      {
        name: "waste without a reason",
        input: {
          type: "waste",
          productId: product.id,
          lotId,
          quantityMilli: 100,
          idempotencyKey: "invalid-waste",
        },
      },
      {
        name: "waste with a blank reason",
        input: {
          type: "waste",
          productId: product.id,
          lotId,
          quantityMilli: 100,
          reason: "   ",
          idempotencyKey: "invalid-waste-blank",
        },
      },
      {
        name: "adjust without a reason",
        input: {
          type: "adjust",
          direction: "out",
          productId: product.id,
          lotId,
          quantityMilli: 100,
          idempotencyKey: "invalid-adjust",
        },
      },
      {
        name: "adjust without a direction",
        input: {
          type: "adjust",
          productId: product.id,
          lotId,
          quantityMilli: 100,
          reason: "count correction",
          idempotencyKey: "invalid-adjust-no-direction",
        },
      },
      {
        name: "receive without a lot",
        input: {
          type: "receive",
          productId: product.id,
          quantityMilli: 1000,
          unitCostCentavos: 5000,
          idempotencyKey: "invalid-receive-no-lot",
        },
      },
      {
        name: "receive without a cost",
        input: {
          type: "receive",
          productId: product.id,
          quantityMilli: 1000,
          lot: { lotCode: "LOT-NO-COST" },
          idempotencyKey: "invalid-receive-no-cost",
        },
      },
      {
        name: "receive into an existing lot without a cost",
        input: {
          type: "receive",
          productId: product.id,
          lotId,
          quantityMilli: 1000,
          idempotencyKey: "invalid-receive-existing-no-cost",
        },
      },
      {
        name: "return without a lot",
        input: {
          type: "return",
          productId: product.id,
          quantityMilli: 1000,
          idempotencyKey: "invalid-return-no-lot",
        },
      },
      {
        name: "direction on a non-adjust movement",
        input: {
          type: "issue",
          direction: "out",
          productId: product.id,
          lotId,
          quantityMilli: 100,
          idempotencyKey: "invalid-direction",
        },
      },
      {
        name: "fractional quantity",
        input: {
          type: "issue",
          productId: product.id,
          lotId,
          quantityMilli: 1.5,
          idempotencyKey: "invalid-fraction",
        },
      },
    ];

    for (const testCase of cases) {
      const error = await captureError(() => createMovement(ORG, testCase.input));
      expect(error.code, testCase.name).toBe("invalid_input");
    }

    expect(await countRows("movements")).toBe(1);
    expect((await stockOf(product.id)).stockMilli).toBe(5000);

    const validAdjust = await createMovement(ORG, {
      type: "adjust",
      direction: "out",
      productId: product.id,
      lotId,
      quantityMilli: 100,
      reason: "trim loss",
      idempotencyKey: "valid-adjust",
    });
    expect(validAdjust.movement.quantityMilli).toBe(-100);
    expect(validAdjust.movement.reason).toBe("trim loss");
    expect((await stockOf(product.id)).stockMilli).toBe(4900);
  });

  it("keeps the movements table append-only and reason-checked", async () => {
    const product = await makeProduct();
    const received = await receive(product.id, 5000, {
      lotCode: "LOT-IMMUTABLE",
      key: "immutable",
    });
    const now = new Date().toISOString();

    await expect(
      sql(
        `INSERT INTO movements
         (id, org_id, lot_id, product_id, type, quantity_milli, unit_cost_centavos, reason, note, reference, occurred_at, created_by, idempotency_key, created_at)
         VALUES ($1, $2, $3, $4, 'waste', -100, 5000, NULL, NULL, NULL, $5, 'Admin', $6, $7)`,
        [
          randomUUID(),
          ORG,
          received.movement.lotId,
          product.id,
          now,
          `no-reason-${randomUUID()}`,
          now,
        ],
      ),
    ).rejects.toThrow(/constraint/i);

    await expect(
      sql("UPDATE movements SET quantity_milli = 1 WHERE id = $1 AND org_id = $2", [
        received.movement.id,
        ORG,
      ]),
    ).rejects.toThrow(/append-only/i);

    await expect(
      sql("DELETE FROM movements WHERE id = $1 AND org_id = $2", [received.movement.id, ORG]),
    ).rejects.toThrow(/append-only/i);

    expect((await stockOf(product.id)).stockMilli).toBe(5000);
  });
});

describe("dashboard and report money", () => {
  it("reports centavos consistently without double division or missing lot cost", async () => {
    const product = await makeProduct();
    const received = await receive(product.id, 2500, {
      cost: 6500,
      lotCode: "LOT-MONEY",
      key: "money-receive",
    });
    const lotId = received.movement.lotId ?? "";

    const issued = await createMovement(ORG, {
      type: "issue",
      productId: product.id,
      lotId,
      quantityMilli: 1000,
      idempotencyKey: "money-issue",
    });
    const wasted = await createMovement(ORG, {
      type: "waste",
      productId: product.id,
      lotId,
      quantityMilli: 500,
      reason: "spoilage",
      idempotencyKey: "money-waste",
    });

    expect(issued.movement.unitCostCentavos).toBe(6500);
    expect(wasted.movement.unitCostCentavos).toBe(6500);

    expect((await stockOf(product.id)).stockMilli).toBe(1000);
    expect((await stockOf(product.id)).valueCentavos).toBe(6500);

    const productDetail = (await getProduct(ORG, product.id)).product;
    expect(productDetail.valueCentavos).toBe(6500);

    const dashboard = await getDashboard(ORG);
    expect(dashboard.kpis.inventoryValueCentavos).toBe(6500);
    expect(dashboard.kpis.waste7dCentavos).toBe(3250);
    expect(dashboard.categoryBreakdown).toEqual([
      { category: "Test category", valueCentavos: 6500 },
    ]);

    const report = await getReports(ORG, 7);
    expect(report.days).toBe(7);
    expect(report.totals.receivedCentavos).toBe(16250);
    expect(report.totals.issuedCentavos).toBe(6500);
    expect(report.totals.wastedCentavos).toBe(3250);
    expect(report.wasteByReason).toEqual([
      { reason: "spoilage", quantityMilli: 500, valueCentavos: 3250 },
    ]);
    expect(report.topWasteProducts).toEqual([
      {
        productId: product.id,
        name: product.name,
        quantityMilli: 500,
        valueCentavos: 3250,
      },
    ]);
    expect(report.valueByCategory).toEqual([{ category: "Test category", valueCentavos: 6500 }]);
  });
});

describe("client cost trust", () => {
  it("ignores a client cost on an outbound movement", async () => {
    const product = await makeProduct();
    await receive(product.id, 1000, { cost: 5000, lotCode: "LOT-COST", key: "cost-receive" });

    const issued = await createMovement(ORG, {
      type: "issue",
      productId: product.id,
      quantityMilli: 100,
      unitCostCentavos: 1,
      idempotencyKey: "cost-issue",
    });

    expect(issued.movement.unitCostCentavos).toBe(5000);
  });
});

describe("settings validation", () => {
  it("rejects invalid numeric values instead of silently coercing", async () => {
    await expect(updateSettings(ORG, { expiryWarningDays: "abc" })).rejects.toThrow(AppError);
    await expect(updateSettings(ORG, { expiryWarningDays: "0" })).rejects.toThrow(AppError);
    await expect(updateSettings(ORG, { lowStockDefaultMilli: "-1" })).rejects.toThrow(AppError);
    await expect(updateSettings(ORG, { currency: "peso" })).rejects.toThrow(AppError);
  });

  it("accepts and normalizes valid values", async () => {
    const settings = await updateSettings(ORG, {
      storeName: "  Test Stall  ",
      currency: "php",
      expiryWarningDays: "5",
    });
    expect(settings.storeName).toBe("Test Stall");
    expect(settings.currency).toBe("PHP");
    expect(settings.expiryWarningDays).toBe("5");
  });
});

describe("pagination", () => {
  it("pages movements newest-first with stable ordering, totals and filters", async () => {
    const product = await makeProduct();
    for (let day = 1; day <= 7; day += 1) {
      await receive(product.id, 1000, {
        occurredAt: `2026-12-0${day}T08:00:00.000Z`,
        key: `page-receive-${day}`,
      });
    }
    await createMovement(ORG, {
      type: "issue",
      productId: product.id,
      quantityMilli: 1000,
      occurredAt: "2026-11-30T08:00:00.000Z",
      idempotencyKey: "page-issue",
    });

    const first = await listMovementsPage(ORG, {}, { page: 1, pageSize: 2 });
    expect(first.total).toBe(8);
    expect(first.page).toBe(1);
    expect(first.pageSize).toBe(2);
    expect(first.items).toHaveLength(2);
    expect(first.items.map((movement) => movement.occurredAt)).toEqual([
      "2026-12-07T08:00:00.000Z",
      "2026-12-06T08:00:00.000Z",
    ]);

    const repeated = await listMovementsPage(ORG, {}, { page: 1, pageSize: 2 });
    expect(repeated.items.map((movement) => movement.id)).toEqual(
      first.items.map((movement) => movement.id),
    );

    const second = await listMovementsPage(ORG, {}, { page: 2, pageSize: 2 });
    expect(second.items).toHaveLength(2);
    expect(second.items.some((movement) => first.items.some((row) => row.id === movement.id))).toBe(
      false,
    );
    expect(second.items[0]?.occurredAt).toBe("2026-12-05T08:00:00.000Z");

    const meta = paginationMeta(first.total, first.page, first.pageSize);
    expect(meta).toMatchObject({
      page: 1,
      pageSize: 2,
      total: 8,
      totalPages: 4,
      from: 1,
      to: 2,
      hasPrevious: false,
      hasNext: true,
    });

    const last = await listMovementsPage(ORG, {}, { page: 4, pageSize: 2 });
    expect(last.items).toHaveLength(2);
    expect(last.items[1]?.occurredAt).toBe("2026-11-30T08:00:00.000Z");

    const beyond = await listMovementsPage(ORG, {}, { page: 9, pageSize: 2 });
    expect(beyond.items).toEqual([]);
    expect(beyond.total).toBe(8);
    expect(paginationMeta(beyond.total, beyond.page, beyond.pageSize)).toMatchObject({
      totalPages: 4,
      from: 0,
      to: 0,
      hasPrevious: true,
      hasNext: false,
    });

    const receives = await listMovementsPage(ORG, { type: "receive" }, { page: 1, pageSize: 3 });
    expect(receives.total).toBe(7);
    expect(receives.items).toHaveLength(3);
    const receivesLast = await listMovementsPage(
      ORG,
      { type: "receive" },
      { page: 3, pageSize: 3 },
    );
    expect(receivesLast.total).toBe(7);
    expect(receivesLast.items).toHaveLength(1);

    const empty = await listMovementsPage(ORG, { type: "waste" }, { page: 1, pageSize: 25 });
    expect(empty.total).toBe(0);
    expect(empty.items).toEqual([]);
    expect(paginationMeta(empty.total, empty.page, empty.pageSize)).toMatchObject({
      totalPages: 0,
      from: 0,
      to: 0,
      hasPrevious: false,
      hasNext: false,
    });

    expect(
      await captureError(() => listMovementsPage(ORG, {}, { page: 0, pageSize: 25 })),
    ).toMatchObject({ code: "invalid_input" });
    expect(
      await captureError(() => listMovementsPage(ORG, {}, { page: 1, pageSize: 101 })),
    ).toMatchObject({ code: "invalid_input" });
  });

  it("pages products by name with filtered totals and categories", async () => {
    const names = ["PAGE Alpha", "PAGE Bravo", "PAGE Charlie", "PAGE Delta", "PAGE Echo"];
    for (const [index, name] of names.entries()) {
      await createProduct(ORG, {
        sku: `PAGE-${index}`,
        name,
        category: "Test category",
        unit: "kg",
      });
    }

    const all = await listProducts(ORG, { q: "PAGE" });
    expect(all).toHaveLength(5);

    const first = await listProductsPage(ORG, { q: "PAGE" }, { page: 1, pageSize: 2 });
    expect(first.total).toBe(5);
    expect(first.items).toHaveLength(2);
    expect(first.items[0]?.name).toBe("PAGE Alpha");
    expect(first.categories).toContain("Test category");
    expect(first.filteredValueCentavos).toBe(0);

    const second = await listProductsPage(ORG, { q: "PAGE" }, { page: 2, pageSize: 2 });
    const third = await listProductsPage(ORG, { q: "PAGE" }, { page: 3, pageSize: 2 });
    expect([...first.items, ...second.items, ...third.items].map((product) => product.id)).toEqual(
      all.map((product) => product.id),
    );
    expect(second.items).toHaveLength(2);
    expect(third.items).toHaveLength(1);

    const beyond = await listProductsPage(ORG, { q: "PAGE" }, { page: 9, pageSize: 2 });
    expect(beyond.total).toBe(5);
    expect(beyond.items).toEqual([]);
    expect(beyond.categories).toContain("Test category");

    const none = await listProductsPage(ORG, { q: "PAGE nothing" }, { page: 1, pageSize: 2 });
    expect(none.total).toBe(0);
    expect(none.items).toEqual([]);

    expect(
      await captureError(() => listProductsPage(ORG, {}, { page: 1, pageSize: 0 })),
    ).toMatchObject({ code: "invalid_input" });
  });
});

describe("catalog barcode", () => {
  it("creates, finds, updates and protects a unique barcode", async () => {
    const product = await createProduct(ORG, {
      sku: "VEG-BAR-1",
      barcode: "4800000000901",
      name: "Barcode test",
      category: "Test category",
      unit: "kg",
      reorderPointMilli: 1000,
    });
    expect(product.barcode).toBe("4800000000901");
    expect((await listProducts(ORG, { q: "4800000000901" })).map((entry) => entry.id)).toContain(
      product.id,
    );

    await expect(
      createProduct(ORG, {
        sku: "VEG-BAR-2",
        barcode: "4800000000901",
        name: "Duplicate barcode",
        category: "Test category",
        unit: "kg",
      }),
    ).rejects.toThrow(AppError);

    const updated = await updateProduct(ORG, product.id, { barcode: "4800000000902" });
    expect(updated.barcode).toBe("4800000000902");
    expect((await listProducts(ORG, { q: "4800000000902" })).map((entry) => entry.id)).toContain(
      product.id,
    );
  });
});
