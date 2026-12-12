import { createMovement, getDb, migrate } from "./index";

const products = [
  ["p-kangkong", "VEG-001", "Kangkong", "Leafy greens", "bunch", 8000, 3, 1500],
  ["p-pechay", "VEG-002", "Pechay", "Leafy greens", "bunch", 4000, 4, 1200],
  ["p-tomato", "VEG-003", "Tomatoes", "Fruit vegetables", "kg", 5000, 7, 6500],
  ["p-onion", "VEG-004", "Red onions", "Roots & bulbs", "kg", 4000, 30, 9000],
  ["p-garlic", "VEG-005", "Garlic", "Aromatics", "kg", 2000, 45, 14000],
  ["p-carrot", "VEG-006", "Carrots", "Roots & bulbs", "kg", 4000, 21, 7000],
  ["p-cabbage", "VEG-007", "Cabbage", "Leafy greens", "piece", 5000, 14, 4500],
  ["p-eggplant", "VEG-008", "Eggplant", "Fruit vegetables", "kg", 4000, 6, 5500],
  ["p-okra", "VEG-009", "Okra", "Fruit vegetables", "kg", 3000, 4, 6000],
  ["p-chili", "VEG-010", "Red chili", "Aromatics", "kg", 1500, 10, 12000],
  ["p-potato", "VEG-011", "Potatoes", "Roots & bulbs", "kg", 6000, 30, 5500],
  ["p-ginger", "VEG-012", "Ginger", "Aromatics", "kg", 2000, 30, 11000],
] as const;

const suppliers = [
  ["sup-baguio", "Baguio Greens Cooperative", "Marites Domingo", "0917 555 0142"],
  ["sup-iloilo", "Iloilo Farm Gate", "Jomar Salazar", "0918 555 0231"],
  ["sup-jaro", "Jaro Public Market", "Nena Villanueva", "0995 555 0107"],
] as const;

interface SeedLot {
  productId: string;
  supplierId: string;
  lotCode: string;
  receivedDaysAgo: number;
  expiresInDays: number;
  quantityMilli: number;
  costCentavos: number;
  issueMilli?: number;
  wasteMilli?: number;
  wasteReason?: string;
}

const lots: SeedLot[] = [
  {
    productId: "p-kangkong",
    supplierId: "sup-jaro",
    lotCode: "KAN-1210-A",
    receivedDaysAgo: 2,
    expiresInDays: 1,
    quantityMilli: 14000,
    costCentavos: 1500,
    issueMilli: 5000,
    wasteMilli: 1800,
    wasteReason: "trim",
  },
  {
    productId: "p-pechay",
    supplierId: "sup-baguio",
    lotCode: "PEC-1210-A",
    receivedDaysAgo: 2,
    expiresInDays: 2,
    quantityMilli: 8000,
    costCentavos: 1200,
    issueMilli: 3000,
    wasteMilli: 900,
    wasteReason: "spoilage",
  },
  {
    productId: "p-tomato",
    supplierId: "sup-iloilo",
    lotCode: "TOM-1209-A",
    receivedDaysAgo: 3,
    expiresInDays: 1,
    quantityMilli: 20000,
    costCentavos: 6500,
    issueMilli: 9000,
    wasteMilli: 2200,
    wasteReason: "spoilage",
  },
  {
    productId: "p-onion",
    supplierId: "sup-baguio",
    lotCode: "ONI-1205-A",
    receivedDaysAgo: 7,
    expiresInDays: 21,
    quantityMilli: 25000,
    costCentavos: 9000,
    issueMilli: 8000,
  },
  {
    productId: "p-garlic",
    supplierId: "sup-baguio",
    lotCode: "GAR-1201-A",
    receivedDaysAgo: 11,
    expiresInDays: 33,
    quantityMilli: 10000,
    costCentavos: 14000,
    issueMilli: 3500,
  },
  {
    productId: "p-carrot",
    supplierId: "sup-iloilo",
    lotCode: "CAR-1207-A",
    receivedDaysAgo: 5,
    expiresInDays: 16,
    quantityMilli: 12000,
    costCentavos: 7000,
    issueMilli: 4000,
    wasteMilli: 500,
    wasteReason: "damage",
  },
  {
    productId: "p-cabbage",
    supplierId: "sup-baguio",
    lotCode: "CAB-1208-A",
    receivedDaysAgo: 4,
    expiresInDays: 10,
    quantityMilli: 12000,
    costCentavos: 4500,
    issueMilli: 3000,
  },
  {
    productId: "p-eggplant",
    supplierId: "sup-jaro",
    lotCode: "EGG-1210-A",
    receivedDaysAgo: 2,
    expiresInDays: 4,
    quantityMilli: 9000,
    costCentavos: 5500,
    issueMilli: 2500,
    wasteMilli: 700,
    wasteReason: "trim",
  },
  {
    productId: "p-okra",
    supplierId: "sup-jaro",
    lotCode: "OKR-1210-A",
    receivedDaysAgo: 2,
    expiresInDays: 2,
    quantityMilli: 6000,
    costCentavos: 6000,
    issueMilli: 2000,
    wasteMilli: 1500,
    wasteReason: "spoilage",
  },
  {
    productId: "p-chili",
    supplierId: "sup-iloilo",
    lotCode: "CHI-1208-A",
    receivedDaysAgo: 4,
    expiresInDays: 6,
    quantityMilli: 4000,
    costCentavos: 12000,
    issueMilli: 1200,
  },
  {
    productId: "p-potato",
    supplierId: "sup-baguio",
    lotCode: "POT-1203-A",
    receivedDaysAgo: 9,
    expiresInDays: 21,
    quantityMilli: 20000,
    costCentavos: 5500,
    issueMilli: 6000,
  },
  {
    productId: "p-ginger",
    supplierId: "sup-iloilo",
    lotCode: "GIN-1205-A",
    receivedDaysAgo: 7,
    expiresInDays: 23,
    quantityMilli: 6000,
    costCentavos: 11000,
    issueMilli: 1800,
    wasteMilli: 300,
    wasteReason: "trim",
  },
];

function isoDaysAgo(days: number, hour = 6): string {
  const date = new Date();
  date.setDate(date.getDate() - days);
  date.setHours(hour, 0, 0, 0);
  return date.toISOString();
}

function isoDaysAhead(days: number): string {
  const date = new Date();
  date.setDate(date.getDate() + days);
  date.setHours(18, 0, 0, 0);
  return date.toISOString();
}

export function seedDatabase(): void {
  migrate();
  const db = getDb();
  db.exec(`
    DELETE FROM movements;
    DELETE FROM lots;
    DELETE FROM products;
    DELETE FROM suppliers;
    DELETE FROM idempotency_keys;
    DELETE FROM audit_log;
  `);

  const insertSupplier = db.prepare(
    "INSERT INTO suppliers (id, name, contact_name, phone, notes, is_active, created_at) VALUES (?, ?, ?, ?, NULL, 1, ?)",
  );
  for (const [id, name, contact, phone] of suppliers) {
    insertSupplier.run(id, name, contact, phone, isoDaysAgo(30));
  }

  const insertProduct = db.prepare(
    `INSERT INTO products
     (id, sku, name, category, unit, reorder_point_milli, shelf_life_days, default_cost_centavos, is_active, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?)`,
  );
  for (const product of products) {
    insertProduct.run(...product, isoDaysAgo(45), isoDaysAgo(45));
  }

  for (const lot of lots) {
    const receivedAt = isoDaysAgo(lot.receivedDaysAgo);
    const expiresAt = isoDaysAhead(lot.expiresInDays);
    const received = createMovement({
      type: "receive",
      productId: lot.productId,
      quantityMilli: lot.quantityMilli,
      unitCostCentavos: lot.costCentavos,
      lot: {
        lotCode: lot.lotCode,
        supplierId: lot.supplierId,
        expiresAt,
      },
      occurredAt: receivedAt,
      reference: `DR-${lot.lotCode}`,
      idempotencyKey: `seed-receive-${lot.lotCode}`,
    });
    const lotId = received.movement.lotId;
    if (!lotId) continue;

    if (lot.issueMilli) {
      createMovement({
        type: "issue",
        productId: lot.productId,
        lotId,
        quantityMilli: lot.issueMilli,
        occurredAt: isoDaysAgo(Math.max(0, lot.receivedDaysAgo - 1), 10),
        reference: `SALE-${lot.lotCode}`,
        idempotencyKey: `seed-issue-${lot.lotCode}`,
      });
    }
    if (lot.wasteMilli) {
      createMovement({
        type: "waste",
        productId: lot.productId,
        lotId,
        quantityMilli: lot.wasteMilli,
        reason: lot.wasteReason ?? "spoilage",
        note: "Seed record for the spoilage ledger",
        occurredAt: isoDaysAgo(Math.max(0, lot.receivedDaysAgo - 1), 16),
        idempotencyKey: `seed-waste-${lot.lotCode}`,
      });
    }
  }

  db.prepare(
    "INSERT INTO settings (key, value) VALUES ('storeName', 'Vegetable Inventory') ON CONFLICT(key) DO UPDATE SET value = excluded.value",
  ).run();
}

if (process.argv[1]?.endsWith("seed.ts")) {
  seedDatabase();
  console.log("database seeded");
}
