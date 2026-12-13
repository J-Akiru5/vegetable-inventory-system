import {
  alignImport,
  type CsvRecord,
  emptyImportContext,
  formatMilli,
  type ImportContext,
  type ImportLotRef,
  importHeaders,
  parseScaled,
  planImport,
} from "@vis/db";
import { describe, expect, it } from "vitest";

function records(
  kind: Parameters<typeof importHeaders>[0],
  rows: string[][],
  extraHeaders: string[] = [],
): CsvRecord[] {
  return [
    { rowNumber: 1, values: [...importHeaders(kind), ...extraHeaders] },
    ...rows.map((values, index) => ({
      rowNumber: index + 2,
      values: [...values, ...extraHeaders.map(() => "")],
    })),
  ];
}

function baseContext(): ImportContext {
  const context = emptyImportContext();
  context.productsBySku.set("veg-001", {
    id: "product-1",
    sku: "VEG-001",
    name: "Pechay",
    unit: "kg",
    defaultCostCentavos: 4500,
    barcode: null,
  });
  context.suppliersByName.set("jaro vegetable trading", {
    id: "supplier-1",
    name: "Jaro Vegetable Trading",
  });
  return context;
}

function lot(stockMilli: number, lotCode = "L-0412"): ImportLotRef {
  return {
    id: "lot-1",
    productId: "product-1",
    productSku: "VEG-001",
    productName: "Pechay",
    unit: "kg",
    lotCode,
    stockMilli,
    unitCostCentavos: 4500,
  };
}

const productRow = ["1", "VEG-001", "", "Pechay", "Leafy", "kg", "2000", "3", "4500", "1"];
const openingRow = [
  "1",
  "VEG-001",
  "L-0412",
  "2026-12-13",
  "2026-12-16",
  "2500",
  "4500",
  "Jaro Vegetable Trading",
  "Opening balance",
];

describe("header and schema version", () => {
  it("accepts the versioned header and plans a new product", () => {
    const aligned = alignImport("products", records("products", [productRow]));
    const plan = planImport(aligned, emptyImportContext(), { jobId: "imp_test" });
    expect(aligned.schemaVersion).toBe(1);
    expect(plan.headerIssues).toEqual([]);
    expect(plan.counts).toEqual({ rows: 1, valid: 1, warnings: 0, errors: 0 });
    expect(plan.actions).toEqual({ create: 1, update: 0, skip: 0 });
    expect(plan.blocking).toBe(false);
  });

  it("reports a missing required column and blocks every row", () => {
    const aligned = alignImport("products", [
      { rowNumber: 1, values: ["schema_version", "sku"] },
      { rowNumber: 2, values: ["1", "VEG-001"] },
    ]);
    const plan = planImport(aligned, baseContext(), { jobId: "imp_test" });
    expect(plan.headerIssues.some((entry) => entry.code === "missing_column")).toBe(true);
    expect(plan.blocking).toBe(true);
    expect(plan.counts).toEqual({ rows: 1, valid: 0, warnings: 0, errors: 1 });
  });

  it("rejects an unsupported schema version on the row that carries it", () => {
    const row = [...productRow];
    row[0] = "2";
    const plan = planImport(alignImport("products", records("products", [row])), baseContext(), {
      jobId: "imp_test",
    });
    const issue = plan.issues.find((entry) => entry.code === "unsupported_schema_version");
    expect(issue?.severity).toBe("error");
    expect(issue?.row).toBe(2);
    expect(issue?.column).toBe("schema_version");
  });

  it("warns about an unknown column without dropping the row", () => {
    const aligned = alignImport("products", records("products", [productRow], ["extra"]));
    const plan = planImport(aligned, baseContext(), { jobId: "imp_test" });
    expect(plan.headerIssues.some((entry) => entry.code === "unknown_column")).toBe(true);
    expect(plan.blocking).toBe(false);
    expect(plan.counts.valid).toBe(1);
  });
});

describe("duplicate detection", () => {
  it("rejects a duplicate SKU inside the file", () => {
    const second = [...productRow];
    second[3] = "Pechay duplicate";
    const plan = planImport(
      alignImport("products", records("products", [productRow, second])),
      baseContext(),
      { jobId: "imp_test" },
    );
    const issue = plan.issues.find((entry) => entry.code === "duplicate_sku");
    expect(issue?.row).toBe(3);
    expect(plan.counts.errors).toBe(1);
    expect(plan.counts.valid).toBe(1);
  });

  it("warns and updates when the SKU already exists", () => {
    const plan = planImport(
      alignImport("products", records("products", [productRow])),
      baseContext(),
      { jobId: "imp_test" },
    );
    expect(plan.rows[0]?.action).toBe("update");
    expect(plan.rows[0]?.issues.some((entry) => entry.code === "existing_sku")).toBe(true);
    expect(plan.counts.warnings).toBe(1);
    expect(plan.actions).toEqual({ create: 0, update: 1, skip: 0 });
  });

  it("rejects a duplicate supplier name inside the file", () => {
    const supplier = ["1", "Jaro Vegetable Trading", "Nena", "0917", "", "1"];
    const plan = planImport(
      alignImport("suppliers", records("suppliers", [supplier, supplier])),
      baseContext(),
      { jobId: "imp_test" },
    );
    expect(plan.issues.some((entry) => entry.code === "duplicate_supplier")).toBe(true);
    expect(plan.counts.errors).toBe(1);
  });

  it("rejects a duplicate lot and an existing lot", () => {
    const context = baseContext();
    const duplicate = planImport(
      alignImport("opening_stock", records("opening_stock", [openingRow, openingRow])),
      context,
      { jobId: "imp_test" },
    );
    expect(duplicate.issues.some((entry) => entry.code === "duplicate_lot")).toBe(true);

    context.lotsByKey.set("veg-001\u0000l-0412", lot(0));
    context.lotsById.set("lot-1", lot(0));
    const existing = planImport(
      alignImport("opening_stock", records("opening_stock", [openingRow])),
      context,
      { jobId: "imp_test" },
    );
    expect(existing.issues.some((entry) => entry.code === "lot_exists")).toBe(true);
  });
});

describe("opening stock planning", () => {
  it("creates a lot plan with integer quantity and cost", () => {
    const plan = planImport(
      alignImport("opening_stock", records("opening_stock", [openingRow])),
      baseContext(),
      { jobId: "imp_test" },
    );
    expect(plan.rows[0]?.action).toBe("create");
    expect(plan.rows[0]?.data).toMatchObject({
      productSku: "VEG-001",
      lotCode: "L-0412",
      quantityMilli: 2500,
      unitCostCentavos: 4500,
      supplierName: "Jaro Vegetable Trading",
    });
    expect(plan.counts).toEqual({ rows: 1, valid: 1, warnings: 0, errors: 0 });
  });

  it("rejects an unknown product, an unknown supplier and a backwards expiry", () => {
    const badSku = [...openingRow];
    badSku[1] = "VEG-999";
    const badSupplier = [...openingRow];
    badSupplier[7] = "Nobody";
    const badExpiry = [...openingRow];
    badExpiry[4] = "2026-12-01";
    const plan = planImport(
      alignImport("opening_stock", records("opening_stock", [badSku, badSupplier, badExpiry])),
      baseContext(),
      { jobId: "imp_test" },
    );
    expect(plan.issues.find((entry) => entry.code === "unknown_sku")?.row).toBe(2);
    expect(plan.issues.find((entry) => entry.code === "unknown_supplier")?.row).toBe(3);
    expect(plan.issues.find((entry) => entry.code === "expiry_before_received")?.row).toBe(4);
    expect(plan.counts.errors).toBe(3);
  });
});

describe("movement simulation", () => {
  function movementRow(overrides: string[] = []): string[] {
    const row = [
      "1",
      "2026-12-13T09:00:00+08:00",
      "issue",
      "VEG-001",
      "L-0412",
      "-600",
      "",
      "",
      "",
      "",
      "",
    ];
    overrides.forEach((value, index) => {
      if (value !== undefined) row[index] = value;
    });
    return row;
  }

  it("rejects an overdraw with the running balance", () => {
    const context = baseContext();
    context.lotsByKey.set("veg-001\u0000l-0412", lot(1000));
    context.lotsById.set("lot-1", lot(1000));
    const second = movementRow();
    second[1] = "2026-12-13T10:00:00+08:00";
    const plan = planImport(
      alignImport("movements", records("movements", [movementRow(), second])),
      context,
      { jobId: "imp_test" },
    );
    expect(plan.rows[0]?.action).toBe("create");
    const issue = plan.issues.find((entry) => entry.code === "insufficient_stock");
    expect(issue?.row).toBe(3);
    expect(issue?.severity).toBe("error");
    expect(issue?.message).toContain(formatMilli(400));
    expect(issue?.message).toContain(formatMilli(-200));
    expect(issue?.suggestion).toMatch(/reduce|receive/i);
    expect(plan.counts.errors).toBe(1);
    expect(plan.counts.valid).toBe(1);
  });

  it("lets an earlier receive in the same file fund a later issue", () => {
    const context = baseContext();
    context.lotsByKey.set("veg-001\u0000l-0412", lot(0));
    context.lotsById.set("lot-1", lot(0));
    const receive = [
      "1",
      "2026-12-13T08:00:00+08:00",
      "receive",
      "VEG-001",
      "L-0412",
      "500",
      "",
      "",
      "",
      "",
      "",
    ];
    const issue = movementRow([
      "1",
      "2026-12-13T09:00:00+08:00",
      "issue",
      "VEG-001",
      "L-0412",
      "-500",
      "",
      "",
      "",
      "",
      "",
    ]);
    const plan = planImport(
      alignImport("movements", records("movements", [issue, receive])),
      context,
      { jobId: "imp_test" },
    );
    expect(plan.counts.errors).toBe(0);
    expect(plan.actions.create).toBe(2);
  });

  it("rejects a sign that contradicts the movement type", () => {
    const plan = planImport(
      alignImport(
        "movements",
        records("movements", [
          movementRow([
            "1",
            "2026-12-13T09:00:00+08:00",
            "issue",
            "VEG-001",
            "L-0412",
            "600",
            "",
            "",
            "",
            "",
            "",
          ]),
        ]),
      ),
      baseContext(),
      { jobId: "imp_test" },
    );
    expect(plan.issues.some((entry) => entry.code === "invalid_sign")).toBe(true);
  });

  it("skips an already-stored idempotency key and warns", () => {
    const context = baseContext();
    context.lotsByKey.set("veg-001\u0000l-0412", lot(5000));
    context.lotsById.set("lot-1", lot(5000));
    context.movementKeys.add("import:job1:2");
    const row = movementRow();
    row[10] = "import:job1:2";
    const plan = planImport(alignImport("movements", records("movements", [row])), context, {
      jobId: "imp_other",
    });
    expect(plan.rows[0]?.action).toBe("skip");
    expect(plan.rows[0]?.issues.some((entry) => entry.code === "duplicate_movement")).toBe(true);
    expect(plan.actions).toEqual({ create: 0, update: 0, skip: 1 });
  });

  it("rejects the same idempotency key twice in one file", () => {
    const context = baseContext();
    context.lotsByKey.set("veg-001\u0000l-0412", lot(5000));
    context.lotsById.set("lot-1", lot(5000));
    const first = movementRow();
    first[10] = "same-key";
    const second = movementRow();
    second[10] = "same-key";
    const plan = planImport(
      alignImport("movements", records("movements", [first, second])),
      context,
      { jobId: "imp_test" },
    );
    const issue = plan.issues.find((entry) => entry.code === "duplicate_idempotency_key");
    expect(issue?.row).toBe(3);
  });
});

describe("value parsing", () => {
  it("scales decimals exactly and rejects floats that lose precision", () => {
    expect(parseScaled("2500", 3)).toBe(2500);
    expect(parseScaled("2.5", 3)).toBe(2500);
    expect(parseScaled("2.500", 3)).toBe(2500);
    expect(parseScaled("-2.5", 3, { allowNegative: true })).toBe(-2500);
    expect(parseScaled("1.234", 3)).toBe(1234);
    expect(parseScaled("1.2345", 3)).toBeNull();
    expect(parseScaled("45.00", 2)).toBe(4500);
    expect(parseScaled("45.001", 2)).toBeNull();
    expect(parseScaled("1e3", 3)).toBeNull();
    expect(parseScaled("-45", 2)).toBeNull();
  });

  it("formats milli values without floats", () => {
    expect(formatMilli(2500)).toBe("2.5");
    expect(formatMilli(400)).toBe("0.4");
    expect(formatMilli(-200)).toBe("-0.2");
    expect(formatMilli(1000)).toBe("1");
  });
});
