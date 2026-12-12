import { randomUUID } from "node:crypto";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeEach, describe, expect, it } from "vitest";

const tempDir = mkdtempSync(join(tmpdir(), "vis-db-ledger-"));
process.env.DATABASE_PATH = join(tempDir, "ledger.db");

const {
  AppError,
  closeDatabase,
  DEFAULT_ORG_ID,
  createMovement,
  createProduct,
  getDashboard,
  getDb,
  getProduct,
  getReports,
  listMovementsPage,
  listProducts,
  listProductsPage,
  paginationMeta,
  resetDatabase,
  syncMovements,
  updateProduct,
  updateSettings,
} = await import("../src/index");

type Product = Awaited<ReturnType<typeof createProduct>>;
type MovementResult = ReturnType<typeof createMovement>;
type AppErrorInstance = InstanceType<typeof AppError>;

const ORG = DEFAULT_ORG_ID;

let productSeq = 0;

function makeProduct(): Product {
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

function receive(
  productId: string,
  quantityMilli: number,
  options: ReceiveOptions = {},
): MovementResult {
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

function captureError(fn: () => unknown): AppErrorInstance {
  try {
    fn();
  } catch (error) {
    if (error instanceof AppError) return error;
    throw error;
  }
  throw new Error("Expected an AppError");
}

function stockOf(productId: string): {
  stockMilli: number;
  valueCentavos: number;
  status: string;
} {
  return getDb()
    .prepare(
      "SELECT stock_milli AS stockMilli, value_centavos AS valueCentavos, status FROM v_product_stock WHERE id = ?",
    )
    .get(productId) as { stockMilli: number; valueCentavos: number; status: string };
}

beforeEach(() => {
  resetDatabase();
});

afterAll(() => {
  closeDatabase();
  rmSync(tempDir, { recursive: true, force: true });
});

describe("ledger projection", () => {
  it("derives stock from movements and values it at lot cost", () => {
    const product = makeProduct();
    const received = receive(product.id, 10000, {
      lotCode: "LOT-MAIN",
      expiresAt: "2027-01-31T00:00:00.000Z",
      key: "stock-receive",
    });
    const lotId = received.movement.lotId;
    expect(lotId).toBeTruthy();

    createMovement(ORG, {
      type: "issue",
      productId: product.id,
      lotId: lotId ?? undefined,
      quantityMilli: 3000,
      idempotencyKey: "stock-issue",
    });
    createMovement(ORG, {
      type: "waste",
      productId: product.id,
      lotId: lotId ?? undefined,
      quantityMilli: 500,
      reason: "trim",
      idempotencyKey: "stock-waste",
    });
    createMovement(ORG, {
      type: "return",
      productId: product.id,
      lotId: lotId ?? undefined,
      quantityMilli: 1000,
      idempotencyKey: "stock-return",
    });
    createMovement(ORG, {
      type: "adjust",
      direction: "out",
      productId: product.id,
      lotId: lotId ?? undefined,
      quantityMilli: 200,
      reason: "count correction",
      idempotencyKey: "stock-adjust-out",
    });
    createMovement(ORG, {
      type: "adjust",
      direction: "in",
      productId: product.id,
      quantityMilli: 300,
      reason: "count correction",
      idempotencyKey: "stock-adjust-in",
    });

    const db = getDb();
    const summary = db
      .prepare("SELECT stock_milli, value_centavos, lot_count FROM v_product_stock WHERE id = ?")
      .get(product.id) as {
      stock_milli: number;
      value_centavos: number;
      lot_count: number;
    };
    const ledger = db
      .prepare("SELECT COALESCE(SUM(quantity_milli), 0) AS n FROM movements WHERE product_id = ?")
      .get(product.id) as { n: number };

    expect(summary.stock_milli).toBe(7600);
    expect(summary.value_centavos).toBe(38000);
    expect(summary.lot_count).toBe(2);
    expect(ledger.n).toBe(summary.stock_milli);

    const lotRows = db
      .prepare(
        `SELECT v.lot_id, v.stock_milli,
                COALESCE((SELECT SUM(m.quantity_milli) FROM movements m WHERE m.lot_id = v.lot_id), 0) AS ledger
         FROM v_lot_stock v WHERE v.product_id = ?`,
      )
      .all(product.id) as Array<{ lot_id: string; stock_milli: number; ledger: number }>;
    expect(lotRows).toHaveLength(2);
    for (const row of lotRows) {
      expect(row.stock_milli).toBe(row.ledger);
    }

    // The adjustment-in without a lot created its own adjustment lot.
    const adjustmentLot = getProduct(ORG, product.id).lots.find((lot) =>
      lot.lotCode.startsWith("ADJ-"),
    );
    expect(adjustmentLot).toBeDefined();
    expect(adjustmentLot?.stockMilli).toBe(300);
    expect(adjustmentLot?.unitCostCentavos).toBe(5000);

    // No table stores a stock column: the only source is the ledger.
    const productColumns = (
      db.prepare("SELECT name FROM pragma_table_info('products')").all() as Array<{ name: string }>
    ).map((row) => row.name);
    const lotColumns = (
      db.prepare("SELECT name FROM pragma_table_info('lots')").all() as Array<{ name: string }>
    ).map((row) => row.name);
    expect(productColumns).not.toContain("stock_milli");
    expect(lotColumns).not.toContain("stock_milli");

    const issueCost = db
      .prepare("SELECT unit_cost_centavos FROM movements WHERE idempotency_key = 'stock-issue'")
      .get() as { unit_cost_centavos: number };
    expect(issueCost.unit_cost_centavos).toBe(5000);
  });
});

describe("overdraw protection", () => {
  it("rejects a single-lot overdraw and keeps the ledger unchanged", () => {
    const product = makeProduct();
    const received = receive(product.id, 1000, { lotCode: "LOT-SMALL", key: "over-receive" });
    const lotId = received.movement.lotId ?? "";

    const explicit = captureError(() =>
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

    const fefo = captureError(() =>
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

    const db = getDb();
    const count = db.prepare("SELECT COUNT(*) AS n FROM movements").get() as { n: number };
    expect(count.n).toBe(1);
    expect(stockOf(product.id).stockMilli).toBe(1000);

    createMovement(ORG, {
      type: "issue",
      productId: product.id,
      lotId,
      quantityMilli: 1000,
      idempotencyKey: "over-exact",
    });
    expect(stockOf(product.id).stockMilli).toBe(0);

    const empty = captureError(() =>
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

  it("rejects a direct SQL overdraw at the schema level", () => {
    const product = makeProduct();
    const received = receive(product.id, 1000, { lotCode: "LOT-DIRECT", key: "direct-receive" });
    const db = getDb();
    const now = new Date().toISOString();

    expect(() =>
      db
        .prepare(
          `INSERT INTO movements
           (id, lot_id, product_id, type, quantity_milli, unit_cost_centavos, reason, note, reference, occurred_at, created_by, idempotency_key, created_at)
           VALUES (?, ?, ?, 'issue', -2000, 5000, NULL, NULL, NULL, ?, 'Admin', ?, ?)`,
        )
        .run(randomUUID(), received.movement.lotId, product.id, now, `direct-${randomUUID()}`, now),
    ).toThrow(/insufficient_stock/);

    expect(stockOf(product.id).stockMilli).toBe(1000);
  });
});

describe("idempotent movement creation", () => {
  it("returns the original movement for a repeated payload and rejects a changed one", () => {
    const product = makeProduct();
    const payload = {
      type: "receive" as const,
      productId: product.id,
      quantityMilli: 5000,
      unitCostCentavos: 4000,
      lot: { lotCode: "LOT-DUP" },
      occurredAt: "2026-12-01T08:00:00.000Z",
      idempotencyKey: "duplicate-key",
    };

    const first = createMovement(ORG, payload);
    expect(first.duplicate).toBeUndefined();

    const second = createMovement(ORG, payload);
    expect(second.duplicate).toBe(true);
    expect(second.movement.id).toBe(first.movement.id);
    expect(second.movement.quantityMilli).toBe(5000);

    const reuse = captureError(() => createMovement(ORG, { ...payload, quantityMilli: 4000 }));
    expect(reuse.code).toBe("idempotency_reuse");
    expect(reuse.status).toBe(409);

    // Reuse is detected before payload validation, so a different payload is
    // reported as a conflict rather than as invalid input.
    const invalidReuse = captureError(() => createMovement(ORG, { ...payload, quantityMilli: 0 }));
    expect(invalidReuse.code).toBe("idempotency_reuse");

    const db = getDb();
    expect((db.prepare("SELECT COUNT(*) AS n FROM movements").get() as { n: number }).n).toBe(1);
    expect((db.prepare("SELECT COUNT(*) AS n FROM lots").get() as { n: number }).n).toBe(1);
    expect(stockOf(product.id).stockMilli).toBe(5000);
  });
});

describe("offline sync", () => {
  it("reports duplicates and key reuse without posting twice", () => {
    const product = makeProduct();
    const input = {
      type: "receive" as const,
      productId: product.id,
      quantityMilli: 1000,
      unitCostCentavos: 5000,
      lot: { lotCode: "LOT-SYNC" },
      idempotencyKey: "sync-key",
    };

    const first = createMovement(ORG, input);
    const results = syncMovements(ORG, [input, { ...input, quantityMilli: 500 }]);

    expect(results).toHaveLength(2);
    expect(results[0]?.status).toBe("duplicate");
    expect(results[0]?.movement?.id).toBe(first.movement.id);
    expect(results[1]?.status).toBe("conflict");
    expect(results[1]?.message).toMatch(/idempotency/i);

    const db = getDb();
    expect((db.prepare("SELECT COUNT(*) AS n FROM movements").get() as { n: number }).n).toBe(1);
    expect(stockOf(product.id).stockMilli).toBe(1000);
  });
});

describe("FEFO allocation", () => {
  it("issues from the earliest-expiring lot that can cover the quantity", () => {
    const product = makeProduct();
    const late = receive(product.id, 5000, {
      cost: 4000,
      lotCode: "LOT-LATE",
      expiresAt: "2030-01-10T00:00:00.000Z",
      occurredAt: "2026-12-01T08:00:00.000Z",
      key: "fefo-late",
    });
    const early = receive(product.id, 2000, {
      cost: 3000,
      lotCode: "LOT-EARLY",
      expiresAt: "2027-01-10T00:00:00.000Z",
      occurredAt: "2026-12-02T08:00:00.000Z",
      key: "fefo-early",
    });

    const issued = createMovement(ORG, {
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

  it("allocates one lot at a time and reports the total available when no lot can cover", () => {
    const product = makeProduct();
    const early = receive(product.id, 1000, {
      cost: 5000,
      lotCode: "LOT-TINY",
      expiresAt: "2027-01-10T00:00:00.000Z",
      key: "fefo-tiny",
    });
    const late = receive(product.id, 5000, {
      cost: 5000,
      lotCode: "LOT-BULK",
      expiresAt: "2030-01-10T00:00:00.000Z",
      key: "fefo-bulk",
    });

    // FEFO order would prefer the tiny lot, but a movement cannot split lots,
    // so the earliest lot that can cover the whole quantity wins.
    const issued = createMovement(ORG, {
      type: "issue",
      productId: product.id,
      quantityMilli: 2000,
      idempotencyKey: "fefo-single-lot",
    });
    expect(issued.movement.lotId).toBe(late.movement.lotId);

    const earlyStock = getProduct(ORG, product.id).lots.find(
      (lot) => lot.id === early.movement.lotId,
    );
    expect(earlyStock?.stockMilli).toBe(1000);
    expect(stockOf(product.id).stockMilli).toBe(4000);

    const error = captureError(() =>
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
    expect(stockOf(product.id).stockMilli).toBe(4000);
  });

  it("puts lots with no expiry behind dated lots", () => {
    const product = makeProduct();
    const undated = receive(product.id, 5000, {
      lotCode: "LOT-UNDATED",
      key: "fefo-undated",
    });
    const dated = receive(product.id, 5000, {
      lotCode: "LOT-DATED",
      expiresAt: "2030-01-10T00:00:00.000Z",
      key: "fefo-dated",
    });

    const issued = createMovement(ORG, {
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
  it("requires reasons, lots and costs before writing anything", () => {
    const product = makeProduct();
    const received = receive(product.id, 5000, { lotCode: "LOT-VALID", key: "valid-receive" });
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
      const error = captureError(() => createMovement(ORG, testCase.input));
      expect(error.code, testCase.name).toBe("invalid_input");
    }

    const db = getDb();
    expect((db.prepare("SELECT COUNT(*) AS n FROM movements").get() as { n: number }).n).toBe(1);
    expect(stockOf(product.id).stockMilli).toBe(5000);

    const validAdjust = createMovement(ORG, {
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
    expect(stockOf(product.id).stockMilli).toBe(4900);
  });

  it("keeps the movements table append-only and reason-checked", () => {
    const product = makeProduct();
    const received = receive(product.id, 5000, { lotCode: "LOT-IMMUTABLE", key: "immutable" });
    const db = getDb();
    const now = new Date().toISOString();

    expect(() =>
      db
        .prepare(
          `INSERT INTO movements
           (id, org_id, lot_id, product_id, type, quantity_milli, unit_cost_centavos, reason, note, reference, occurred_at, created_by, idempotency_key, created_at)
           VALUES (?, ?, ?, ?, 'waste', -100, 5000, NULL, NULL, NULL, ?, 'Admin', ?, ?)`,
        )
        .run(
          randomUUID(),
          ORG,
          received.movement.lotId,
          product.id,
          now,
          `no-reason-${randomUUID()}`,
          now,
        ),
    ).toThrow(/constraint/i);

    expect(() =>
      db.prepare("UPDATE movements SET quantity_milli = 1 WHERE id = ?").run(received.movement.id),
    ).toThrow(/append-only/i);

    expect(() =>
      db.prepare("DELETE FROM movements WHERE id = ?").run(received.movement.id),
    ).toThrow(/append-only/i);

    expect(stockOf(product.id).stockMilli).toBe(5000);
  });
});

describe("dashboard and report money", () => {
  it("reports centavos consistently without double division or missing lot cost", () => {
    const product = makeProduct();
    const received = receive(product.id, 2500, {
      cost: 6500,
      lotCode: "LOT-MONEY",
      key: "money-receive",
    });
    const lotId = received.movement.lotId ?? "";

    const issued = createMovement(ORG, {
      type: "issue",
      productId: product.id,
      lotId,
      quantityMilli: 1000,
      idempotencyKey: "money-issue",
    });
    const wasted = createMovement(ORG, {
      type: "waste",
      productId: product.id,
      lotId,
      quantityMilli: 500,
      reason: "spoilage",
      idempotencyKey: "money-waste",
    });

    expect(issued.movement.unitCostCentavos).toBe(6500);
    expect(wasted.movement.unitCostCentavos).toBe(6500);

    expect(stockOf(product.id).stockMilli).toBe(1000);
    expect(stockOf(product.id).valueCentavos).toBe(6500);

    const productDetail = getProduct(ORG, product.id).product;
    expect(productDetail.valueCentavos).toBe(6500);

    const dashboard = getDashboard(ORG);
    expect(dashboard.kpis.inventoryValueCentavos).toBe(6500);
    expect(dashboard.kpis.waste7dCentavos).toBe(3250);
    expect(dashboard.categoryBreakdown).toEqual([
      { category: "Test category", valueCentavos: 6500 },
    ]);

    const report = getReports(ORG, 7);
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
  it("ignores a client cost on an outbound movement", () => {
    const product = makeProduct();
    receive(product.id, 1000, { cost: 5000, lotCode: "LOT-COST", key: "cost-receive" });

    const issued = createMovement(ORG, {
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
  it("rejects invalid numeric values instead of silently coercing", () => {
    expect(() => updateSettings(ORG, { expiryWarningDays: "abc" })).toThrow(AppError);
    expect(() => updateSettings(ORG, { expiryWarningDays: "0" })).toThrow(AppError);
    expect(() => updateSettings(ORG, { lowStockDefaultMilli: "-1" })).toThrow(AppError);
    expect(() => updateSettings(ORG, { currency: "peso" })).toThrow(AppError);
  });

  it("accepts and normalizes valid values", () => {
    const settings = updateSettings(ORG, {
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
  it("pages movements newest-first with stable ordering, totals and filters", () => {
    const product = makeProduct();
    for (let day = 1; day <= 7; day += 1) {
      receive(product.id, 1000, {
        occurredAt: `2026-12-0${day}T08:00:00.000Z`,
        key: `page-receive-${day}`,
      });
    }
    createMovement(ORG, {
      type: "issue",
      productId: product.id,
      quantityMilli: 1000,
      occurredAt: "2026-11-30T08:00:00.000Z",
      idempotencyKey: "page-issue",
    });

    const first = listMovementsPage(ORG, {}, { page: 1, pageSize: 2 });
    expect(first.total).toBe(8);
    expect(first.page).toBe(1);
    expect(first.pageSize).toBe(2);
    expect(first.items).toHaveLength(2);
    expect(first.items.map((movement) => movement.occurredAt)).toEqual([
      "2026-12-07T08:00:00.000Z",
      "2026-12-06T08:00:00.000Z",
    ]);

    const repeated = listMovementsPage(ORG, {}, { page: 1, pageSize: 2 });
    expect(repeated.items.map((movement) => movement.id)).toEqual(
      first.items.map((movement) => movement.id),
    );

    const second = listMovementsPage(ORG, {}, { page: 2, pageSize: 2 });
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

    const last = listMovementsPage(ORG, {}, { page: 4, pageSize: 2 });
    expect(last.items).toHaveLength(2);
    expect(last.items[1]?.occurredAt).toBe("2026-11-30T08:00:00.000Z");

    const beyond = listMovementsPage(ORG, {}, { page: 9, pageSize: 2 });
    expect(beyond.items).toEqual([]);
    expect(beyond.total).toBe(8);
    expect(paginationMeta(beyond.total, beyond.page, beyond.pageSize)).toMatchObject({
      totalPages: 4,
      from: 0,
      to: 0,
      hasPrevious: true,
      hasNext: false,
    });

    const receives = listMovementsPage(ORG, { type: "receive" }, { page: 1, pageSize: 3 });
    expect(receives.total).toBe(7);
    expect(receives.items).toHaveLength(3);
    const receivesLast = listMovementsPage(ORG, { type: "receive" }, { page: 3, pageSize: 3 });
    expect(receivesLast.total).toBe(7);
    expect(receivesLast.items).toHaveLength(1);

    const empty = listMovementsPage(ORG, { type: "waste" }, { page: 1, pageSize: 25 });
    expect(empty.total).toBe(0);
    expect(empty.items).toEqual([]);
    expect(paginationMeta(empty.total, empty.page, empty.pageSize)).toMatchObject({
      totalPages: 0,
      from: 0,
      to: 0,
      hasPrevious: false,
      hasNext: false,
    });

    expect(captureError(() => listMovementsPage(ORG, {}, { page: 0, pageSize: 25 }))).toMatchObject(
      { code: "invalid_input" },
    );
    expect(
      captureError(() => listMovementsPage(ORG, {}, { page: 1, pageSize: 101 })),
    ).toMatchObject({ code: "invalid_input" });
  });

  it("pages products by name with filtered totals and categories", () => {
    const names = ["PAGE Alpha", "PAGE Bravo", "PAGE Charlie", "PAGE Delta", "PAGE Echo"];
    for (const [index, name] of names.entries()) {
      createProduct(ORG, {
        sku: `PAGE-${index}`,
        name,
        category: "Test category",
        unit: "kg",
      });
    }

    const all = listProducts(ORG, { q: "PAGE" });
    expect(all).toHaveLength(5);

    const first = listProductsPage(ORG, { q: "PAGE" }, { page: 1, pageSize: 2 });
    expect(first.total).toBe(5);
    expect(first.items).toHaveLength(2);
    expect(first.items[0]?.name).toBe("PAGE Alpha");
    expect(first.categories).toContain("Test category");
    expect(first.filteredValueCentavos).toBe(0);

    const second = listProductsPage(ORG, { q: "PAGE" }, { page: 2, pageSize: 2 });
    const third = listProductsPage(ORG, { q: "PAGE" }, { page: 3, pageSize: 2 });
    expect([...first.items, ...second.items, ...third.items].map((product) => product.id)).toEqual(
      all.map((product) => product.id),
    );
    expect(second.items).toHaveLength(2);
    expect(third.items).toHaveLength(1);

    const beyond = listProductsPage(ORG, { q: "PAGE" }, { page: 9, pageSize: 2 });
    expect(beyond.total).toBe(5);
    expect(beyond.items).toEqual([]);
    expect(beyond.categories).toContain("Test category");

    const none = listProductsPage(ORG, { q: "PAGE nothing" }, { page: 1, pageSize: 2 });
    expect(none.total).toBe(0);
    expect(none.items).toEqual([]);

    expect(captureError(() => listProductsPage(ORG, {}, { page: 1, pageSize: 0 }))).toMatchObject({
      code: "invalid_input",
    });
  });
});

describe("catalog barcode", () => {
  it("creates, finds, updates and protects a unique barcode", () => {
    const product = createProduct(ORG, {
      sku: "VEG-BAR-1",
      barcode: "4800000000901",
      name: "Barcode test",
      category: "Test category",
      unit: "kg",
      reorderPointMilli: 1000,
    });
    expect(product.barcode).toBe("4800000000901");
    expect(listProducts(ORG, { q: "4800000000901" }).map((entry) => entry.id)).toContain(
      product.id,
    );

    expect(() =>
      createProduct(ORG, {
        sku: "VEG-BAR-2",
        barcode: "4800000000901",
        name: "Duplicate barcode",
        category: "Test category",
        unit: "kg",
      }),
    ).toThrow(AppError);

    const updated = updateProduct(ORG, product.id, { barcode: "4800000000902" });
    expect(updated.barcode).toBe("4800000000902");
    expect(listProducts(ORG, { q: "4800000000902" }).map((entry) => entry.id)).toContain(
      product.id,
    );
  });
});
