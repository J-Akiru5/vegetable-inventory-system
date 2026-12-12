import {
  addMember,
  createMovement,
  DEFAULT_ADMIN_USER_ID,
  DEFAULT_ORG_ID,
  DEFAULT_SUPERADMIN_USER_ID,
  getDb,
  hashPin,
  migrate,
  nowIso,
  updateOrganization,
} from "./index";

const ORG = DEFAULT_ORG_ID;
const ORG_TAGUM = "org-tagum";
const USER_MANAGER = "user-manager";
const USER_STAFF = "user-staff";
const USER_VIEWER = "user-viewer";

interface SeedUser {
  id: string;
  username: string;
  name: string;
  email: string;
  pin: string;
}

const seedUsers: SeedUser[] = [
  {
    id: DEFAULT_ADMIN_USER_ID,
    username: "admin",
    name: "Maria Santos",
    email: "maria@jaro-green.local",
    pin: "2468",
  },
  {
    id: USER_MANAGER,
    username: "manager",
    name: "Lito Bautista",
    email: "lito@jaro-green.local",
    pin: "7531",
  },
  {
    id: USER_STAFF,
    username: "staff",
    name: "Jun Dela Cruz",
    email: "jun@jaro-green.local",
    pin: "1357",
  },
  {
    id: USER_VIEWER,
    username: "viewer",
    name: "Ana Reyes",
    email: "ana@jaro-green.local",
    pin: "8642",
  },
  {
    id: DEFAULT_SUPERADMIN_USER_ID,
    username: "superadmin",
    name: "Platform Steward",
    email: "steward@platform.local",
    pin: "9999",
  },
];

function upsertSeedUser(user: SeedUser): string {
  const db = getDb();
  const existing = db.prepare("SELECT id FROM users WHERE username = ?").get(user.username) as
    | { id: string }
    | undefined;
  const hashed = hashPin(user.pin);
  if (existing) {
    db.prepare(
      `UPDATE users SET name = ?, email = ?, pin_salt = ?, pin_hash = ?, is_active = 1, updated_at = ?
       WHERE id = ?`,
    ).run(user.name, user.email, hashed.salt, hashed.hash, nowIso(), existing.id);
    return existing.id;
  }
  const at = nowIso();
  db.prepare(
    `INSERT INTO users (id, username, email, name, pin_salt, pin_hash, is_active, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, 1, ?, ?)`,
  ).run(user.id, user.username, user.email, user.name, hashed.salt, hashed.hash, at, at);
  return user.id;
}

interface SeedProduct {
  id: string;
  sku: string;
  barcode: string;
  name: string;
  category: string;
  unit: "kg" | "g" | "piece" | "crate" | "bunch";
  reorderPointMilli: number;
  shelfLifeDays: number;
  costCentavos: number;
}

const products: SeedProduct[] = [
  {
    id: "p-kangkong",
    sku: "VEG-001",
    barcode: "4800000000101",
    name: "Kangkong",
    category: "Leafy greens",
    unit: "bunch",
    reorderPointMilli: 8000,
    shelfLifeDays: 3,
    costCentavos: 1500,
  },
  {
    id: "p-pechay",
    sku: "VEG-002",
    barcode: "4800000000102",
    name: "Pechay",
    category: "Leafy greens",
    unit: "bunch",
    reorderPointMilli: 4000,
    shelfLifeDays: 4,
    costCentavos: 1200,
  },
  {
    id: "p-tomato",
    sku: "VEG-003",
    barcode: "4800000000103",
    name: "Tomatoes",
    category: "Fruit vegetables",
    unit: "kg",
    reorderPointMilli: 5000,
    shelfLifeDays: 7,
    costCentavos: 6500,
  },
  {
    id: "p-onion",
    sku: "VEG-004",
    barcode: "4800000000104",
    name: "Red onions",
    category: "Roots & bulbs",
    unit: "kg",
    reorderPointMilli: 4000,
    shelfLifeDays: 30,
    costCentavos: 9000,
  },
  {
    id: "p-garlic",
    sku: "VEG-005",
    barcode: "4800000000105",
    name: "Garlic",
    category: "Aromatics",
    unit: "kg",
    reorderPointMilli: 2000,
    shelfLifeDays: 45,
    costCentavos: 14000,
  },
  {
    id: "p-carrot",
    sku: "VEG-006",
    barcode: "4800000000106",
    name: "Carrots",
    category: "Roots & bulbs",
    unit: "kg",
    reorderPointMilli: 4000,
    shelfLifeDays: 21,
    costCentavos: 7000,
  },
  {
    id: "p-cabbage",
    sku: "VEG-007",
    barcode: "4800000000107",
    name: "Cabbage",
    category: "Leafy greens",
    unit: "piece",
    reorderPointMilli: 5000,
    shelfLifeDays: 14,
    costCentavos: 4500,
  },
  {
    id: "p-eggplant",
    sku: "VEG-008",
    barcode: "4800000000108",
    name: "Eggplant",
    category: "Fruit vegetables",
    unit: "kg",
    reorderPointMilli: 4000,
    shelfLifeDays: 6,
    costCentavos: 5500,
  },
  {
    id: "p-okra",
    sku: "VEG-009",
    barcode: "4800000000109",
    name: "Okra",
    category: "Fruit vegetables",
    unit: "kg",
    reorderPointMilli: 3000,
    shelfLifeDays: 4,
    costCentavos: 6000,
  },
  {
    id: "p-chili",
    sku: "VEG-010",
    barcode: "4800000000110",
    name: "Red chili",
    category: "Aromatics",
    unit: "kg",
    reorderPointMilli: 1500,
    shelfLifeDays: 10,
    costCentavos: 12000,
  },
  {
    id: "p-potato",
    sku: "VEG-011",
    barcode: "4800000000111",
    name: "Potatoes",
    category: "Roots & bulbs",
    unit: "kg",
    reorderPointMilli: 6000,
    shelfLifeDays: 30,
    costCentavos: 5500,
  },
  {
    id: "p-ginger",
    sku: "VEG-012",
    barcode: "4800000000112",
    name: "Ginger",
    category: "Aromatics",
    unit: "kg",
    reorderPointMilli: 2000,
    shelfLifeDays: 30,
    costCentavos: 11000,
  },
];

const suppliers = [
  {
    id: "sup-baguio",
    name: "Baguio Greens Cooperative",
    contactName: "Marites Domingo",
    phone: "0917 555 0142",
  },
  {
    id: "sup-iloilo",
    name: "Iloilo Farm Gate",
    contactName: "Jomar Salazar",
    phone: "0918 555 0231",
  },
  {
    id: "sup-jaro",
    name: "Jaro Public Market",
    contactName: "Nena Villanueva",
    phone: "0995 555 0107",
  },
] as const;

interface SeedEvent {
  type: "issue" | "waste" | "return" | "adjust";
  quantityMilli: number;
  daysAgo: number;
  hour: number;
  direction?: "in" | "out";
  reason?: string;
  note?: string;
}

interface SeedLot {
  id: string;
  productId: string;
  supplierId: string | null;
  lotCode: string;
  receivedDaysAgo: number;
  receivedHour: number;
  expiresInDays: number | null;
  quantityMilli: number;
  costCentavos: number;
  events: SeedEvent[];
}

// Two weeks of activity: lots arrive, get sold, spoil, are returned or adjusted.
const lots: SeedLot[] = [
  {
    id: "lot-kangkong-1209",
    productId: "p-kangkong",
    supplierId: "sup-jaro",
    lotCode: "KAN-1209-A",
    receivedDaysAgo: 3,
    receivedHour: 6,
    expiresInDays: 1,
    quantityMilli: 14000,
    costCentavos: 1500,
    events: [
      { type: "issue", quantityMilli: 5000, daysAgo: 2, hour: 10 },
      { type: "waste", quantityMilli: 1800, daysAgo: 1, hour: 16, reason: "trim" },
    ],
  },
  {
    id: "lot-pechay-1209",
    productId: "p-pechay",
    supplierId: "sup-baguio",
    lotCode: "PEC-1209-A",
    receivedDaysAgo: 3,
    receivedHour: 6,
    expiresInDays: 2,
    quantityMilli: 8000,
    costCentavos: 1200,
    events: [
      { type: "issue", quantityMilli: 3000, daysAgo: 2, hour: 10 },
      { type: "waste", quantityMilli: 900, daysAgo: 1, hour: 16, reason: "spoilage" },
    ],
  },
  {
    id: "lot-tomato-1206",
    productId: "p-tomato",
    supplierId: "sup-iloilo",
    lotCode: "TOM-1206-A",
    receivedDaysAgo: 6,
    receivedHour: 5,
    expiresInDays: 2,
    quantityMilli: 12000,
    costCentavos: 6200,
    events: [
      { type: "issue", quantityMilli: 6000, daysAgo: 5, hour: 9 },
      { type: "waste", quantityMilli: 1200, daysAgo: 4, hour: 17, reason: "spoilage" },
      { type: "return", quantityMilli: 1000, daysAgo: 3, hour: 11, note: "Customer return" },
    ],
  },
  {
    id: "lot-tomato-1210",
    productId: "p-tomato",
    supplierId: "sup-iloilo",
    lotCode: "TOM-1210-A",
    receivedDaysAgo: 2,
    receivedHour: 5,
    expiresInDays: 7,
    quantityMilli: 10000,
    costCentavos: 6800,
    events: [{ type: "issue", quantityMilli: 2500, daysAgo: 1, hour: 9 }],
  },
  {
    id: "lot-onion-1201",
    productId: "p-onion",
    supplierId: "sup-baguio",
    lotCode: "ONI-1201-A",
    receivedDaysAgo: 11,
    receivedHour: 6,
    expiresInDays: 18,
    quantityMilli: 25000,
    costCentavos: 9000,
    events: [
      { type: "issue", quantityMilli: 8000, daysAgo: 9, hour: 10 },
      {
        type: "adjust",
        direction: "out",
        quantityMilli: 750,
        daysAgo: 7,
        hour: 15,
        reason: "moisture loss",
      },
    ],
  },
  {
    id: "lot-garlic-1200",
    productId: "p-garlic",
    supplierId: "sup-baguio",
    lotCode: "GAR-1200-A",
    receivedDaysAgo: 14,
    receivedHour: 6,
    expiresInDays: 30,
    quantityMilli: 10000,
    costCentavos: 14000,
    events: [
      { type: "issue", quantityMilli: 3500, daysAgo: 12, hour: 10 },
      { type: "waste", quantityMilli: 500, daysAgo: 10, hour: 15, reason: "sprouting" },
    ],
  },
  {
    id: "lot-carrot-1204",
    productId: "p-carrot",
    supplierId: "sup-iloilo",
    lotCode: "CAR-1204-A",
    receivedDaysAgo: 8,
    receivedHour: 6,
    expiresInDays: 13,
    quantityMilli: 12000,
    costCentavos: 7000,
    events: [
      { type: "issue", quantityMilli: 4000, daysAgo: 6, hour: 10 },
      { type: "waste", quantityMilli: 500, daysAgo: 5, hour: 16, reason: "damage" },
    ],
  },
  {
    id: "lot-cabbage-1205",
    productId: "p-cabbage",
    supplierId: "sup-baguio",
    lotCode: "CAB-1205-A",
    receivedDaysAgo: 7,
    receivedHour: 6,
    expiresInDays: 7,
    quantityMilli: 12000,
    costCentavos: 4500,
    events: [{ type: "issue", quantityMilli: 3000, daysAgo: 5, hour: 11 }],
  },
  {
    id: "lot-eggplant-1209",
    productId: "p-eggplant",
    supplierId: "sup-jaro",
    lotCode: "EGG-1209-A",
    receivedDaysAgo: 3,
    receivedHour: 6,
    expiresInDays: 2,
    quantityMilli: 9000,
    costCentavos: 5500,
    events: [
      { type: "issue", quantityMilli: 2500, daysAgo: 2, hour: 11 },
      { type: "waste", quantityMilli: 700, daysAgo: 1, hour: 16, reason: "trim" },
    ],
  },
  {
    id: "lot-okra-1210",
    productId: "p-okra",
    supplierId: "sup-jaro",
    lotCode: "OKR-1210-A",
    receivedDaysAgo: 2,
    receivedHour: 6,
    expiresInDays: 2,
    quantityMilli: 6000,
    costCentavos: 6000,
    events: [
      { type: "issue", quantityMilli: 2000, daysAgo: 1, hour: 9 },
      { type: "waste", quantityMilli: 1500, daysAgo: 1, hour: 16, reason: "spoilage" },
    ],
  },
  {
    id: "lot-chili-1207",
    productId: "p-chili",
    supplierId: "sup-iloilo",
    lotCode: "CHI-1207-A",
    receivedDaysAgo: 5,
    receivedHour: 6,
    expiresInDays: 5,
    quantityMilli: 4000,
    costCentavos: 12000,
    events: [{ type: "issue", quantityMilli: 1200, daysAgo: 4, hour: 10 }],
  },
  {
    id: "lot-potato-1200",
    productId: "p-potato",
    supplierId: "sup-baguio",
    lotCode: "POT-1200-A",
    receivedDaysAgo: 13,
    receivedHour: 6,
    expiresInDays: 18,
    quantityMilli: 20000,
    costCentavos: 5500,
    events: [
      { type: "issue", quantityMilli: 6000, daysAgo: 11, hour: 9 },
      {
        type: "adjust",
        direction: "out",
        quantityMilli: 750,
        daysAgo: 8,
        hour: 14,
        reason: "trim loss",
      },
    ],
  },
  {
    id: "lot-potato-adjustment",
    productId: "p-potato",
    supplierId: null,
    lotCode: "POT-ADJ-A",
    receivedDaysAgo: 2,
    receivedHour: 14,
    expiresInDays: null,
    quantityMilli: 0,
    costCentavos: 5500,
    events: [
      {
        type: "adjust",
        direction: "in",
        quantityMilli: 1000,
        daysAgo: 2,
        hour: 14,
        reason: "count correction",
        note: "Physical count found an extra crate",
      },
    ],
  },
  {
    id: "lot-ginger-1204",
    productId: "p-ginger",
    supplierId: "sup-iloilo",
    lotCode: "GIN-1204-A",
    receivedDaysAgo: 8,
    receivedHour: 6,
    expiresInDays: 15,
    quantityMilli: 6000,
    costCentavos: 11000,
    events: [
      { type: "issue", quantityMilli: 1800, daysAgo: 6, hour: 10 },
      { type: "waste", quantityMilli: 300, daysAgo: 4, hour: 15, reason: "trim" },
    ],
  },
];

function isoDaysAgo(days: number, hour: number, minute = 0): string {
  const date = new Date();
  date.setDate(date.getDate() - days);
  date.setHours(hour, minute, 0, 0);
  return date.toISOString();
}

function isoDaysAhead(days: number, hour = 18): string {
  const date = new Date();
  date.setDate(date.getDate() + days);
  date.setHours(hour, 0, 0, 0);
  return date.toISOString();
}

function referenceFor(event: SeedEvent, lotCode: string, index: number): string {
  switch (event.type) {
    case "issue":
      return `SALE-${lotCode}-${index + 1}`;
    case "waste":
      return `WASTE-${lotCode}-${index + 1}`;
    case "return":
      return `RET-${lotCode}`;
    case "adjust":
      return `ADJ-${lotCode}`;
  }
}

export interface SeedSummary {
  products: number;
  suppliers: number;
  lots: number;
  movements: number;
}

/**
 * Populate an empty database with deterministic demo data. Refuses to touch a
 * database that already has products; use `pnpm db:reset` to rebuild it.
 */
function ensureSeedOrg(id: string, name: string, slug: string): void {
  const db = getDb();
  const existing = db.prepare("SELECT id FROM organizations WHERE id = ?").get(id) as
    | { id: string }
    | undefined;
  if (!existing) {
    const at = nowIso();
    db.prepare(
      `INSERT INTO organizations (id, name, slug, status, plan, created_at, updated_at)
       VALUES (?, ?, ?, 'active', 'market', ?, ?)`,
    ).run(id, name, slug, at, at);
  }
  const settings = db.prepare(
    "INSERT OR IGNORE INTO settings (org_id, key, value) VALUES (?, ?, ?)",
  );
  settings.run(id, "storeName", name);
  settings.run(id, "currency", "PHP");
  settings.run(id, "lowStockDefaultMilli", "2000");
  settings.run(id, "expiryWarningDays", "3");
}

function seedTagumOrg(): void {
  const db = getDb();
  ensureSeedOrg(ORG_TAGUM, "Tagum Veggie Corner", "tagum-veggie");

  const supplierId = "t2-sup-tagum";
  db.prepare(
    "INSERT OR IGNORE INTO suppliers (id, org_id, name, contact_name, phone, notes, is_active, created_at) VALUES (?, ?, ?, ?, ?, NULL, 1, ?)",
  ).run(
    supplierId,
    ORG_TAGUM,
    "Tagum Farmers Market",
    "Nestor Abad",
    "0917 555 0318",
    isoDaysAgo(20, 7),
  );

  const tagumProducts = [
    {
      id: "t2-p-pechay",
      sku: "VEG-001",
      barcode: "4900000000101",
      name: "Pechay",
      category: "Leafy greens",
      unit: "bunch",
      reorder: 3000,
      shelf: 4,
      cost: 1300,
    },
    {
      id: "t2-p-ampalaya",
      sku: "VEG-002",
      barcode: "4900000000102",
      name: "Ampalaya",
      category: "Fruit vegetables",
      unit: "kg",
      reorder: 4000,
      shelf: 6,
      cost: 7000,
    },
    {
      id: "t2-p-squash",
      sku: "VEG-003",
      barcode: "4900000000103",
      name: "Squash",
      category: "Fruit vegetables",
      unit: "kg",
      reorder: 5000,
      shelf: 14,
      cost: 5000,
    },
    {
      id: "t2-p-malunggay",
      sku: "VEG-004",
      barcode: "4900000000104",
      name: "Malunggay",
      category: "Leafy greens",
      unit: "bunch",
      reorder: 2000,
      shelf: 2,
      cost: 1000,
    },
  ] as const;

  const insertProduct = db.prepare(
    `INSERT INTO products
     (id, org_id, sku, barcode, name, category, unit, reorder_point_milli, shelf_life_days, default_cost_centavos, is_active, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?)`,
  );
  for (const product of tagumProducts) {
    insertProduct.run(
      product.id,
      ORG_TAGUM,
      product.sku,
      product.barcode,
      product.name,
      product.category,
      product.unit,
      product.reorder,
      product.shelf,
      product.cost,
      isoDaysAgo(30, 8),
      isoDaysAgo(30, 8),
    );
  }

  const tagumLots = [
    {
      id: "t2-lot-pechay",
      productId: "t2-p-pechay",
      lotCode: "PEC-0101-A",
      receivedDaysAgo: 2,
      expiresInDays: 2,
      quantityMilli: 8000,
      costCentavos: 1300,
      events: [
        { type: "issue" as const, quantityMilli: 3000, daysAgo: 1, hour: 9 },
        {
          type: "waste" as const,
          quantityMilli: 500,
          daysAgo: 1,
          hour: 16,
          reason: "trim",
        },
      ],
    },
    {
      id: "t2-lot-ampalaya",
      productId: "t2-p-ampalaya",
      lotCode: "AMP-0102-A",
      receivedDaysAgo: 4,
      expiresInDays: 3,
      quantityMilli: 10000,
      costCentavos: 7000,
      events: [{ type: "issue" as const, quantityMilli: 4000, daysAgo: 2, hour: 10 }],
    },
    {
      id: "t2-lot-squash",
      productId: "t2-p-squash",
      lotCode: "SQU-0103-A",
      receivedDaysAgo: 8,
      expiresInDays: 10,
      quantityMilli: 14000,
      costCentavos: 5000,
      events: [{ type: "issue" as const, quantityMilli: 3000, daysAgo: 5, hour: 11 }],
    },
    {
      id: "t2-lot-malunggay",
      productId: "t2-p-malunggay",
      lotCode: "MAL-0104-A",
      receivedDaysAgo: 1,
      expiresInDays: 1,
      quantityMilli: 3000,
      costCentavos: 1000,
      events: [
        { type: "issue" as const, quantityMilli: 2000, daysAgo: 0, hour: 8 },
        {
          type: "waste" as const,
          quantityMilli: 500,
          daysAgo: 0,
          hour: 12,
          reason: "wilting",
        },
      ],
    },
  ];

  const insertLot = db.prepare(
    `INSERT INTO lots
     (id, org_id, product_id, supplier_id, lot_code, received_at, expires_at, unit_cost_centavos, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  );

  for (const lot of tagumLots) {
    const receivedAt = isoDaysAgo(lot.receivedDaysAgo, 6);
    const expiresAt = isoDaysAhead(lot.expiresInDays);
    insertLot.run(
      lot.id,
      ORG_TAGUM,
      lot.productId,
      supplierId,
      lot.lotCode,
      receivedAt,
      expiresAt,
      lot.costCentavos,
      receivedAt,
    );
    createMovement(ORG_TAGUM, {
      type: "receive",
      productId: lot.productId,
      lotId: lot.id,
      quantityMilli: lot.quantityMilli,
      unitCostCentavos: lot.costCentavos,
      occurredAt: receivedAt,
      reference: `DR-${lot.lotCode}`,
      idempotencyKey: `seed-tagum-receive-${lot.lotCode}`,
    });
    lot.events.forEach((event, index) => {
      createMovement(ORG_TAGUM, {
        type: event.type,
        productId: lot.productId,
        lotId: lot.id,
        quantityMilli: event.quantityMilli,
        reason: event.reason,
        occurredAt: isoDaysAgo(event.daysAgo, event.hour),
        reference: `${event.type.toUpperCase()}-${lot.lotCode}-${index + 1}`,
        idempotencyKey: `seed-tagum-${event.type}-${lot.lotCode}-${index + 1}`,
      });
    });
  }

  db.prepare(
    "INSERT INTO settings (org_id, key, value) VALUES (?, 'storeName', 'Tagum Veggie Corner') ON CONFLICT(org_id, key) DO UPDATE SET value = excluded.value",
  ).run(ORG_TAGUM);
}

export function seedDatabase(): SeedSummary {
  migrate();
  const db = getDb();
  const existing = db.prepare("SELECT COUNT(*) AS n FROM products").get() as { n: number };
  if (Number(existing.n) > 0) {
    throw new Error("Database is not empty. Run `pnpm db:reset` to rebuild the demo data.");
  }

  ensureSeedOrg(ORG, "Jaro Green Stall", "jaro-green");
  updateOrganization(ORG, { name: "Jaro Green Stall", slug: "jaro-green", plan: "market" });

  const users = new Map<string, string>();
  for (const user of seedUsers) {
    users.set(user.username, upsertSeedUser(user));
  }
  const userId = (username: string): string => {
    const id = users.get(username);
    if (!id) throw new Error(`Seed user ${username} was not created`);
    return id;
  };
  addMember(ORG, userId("admin"), "owner");
  addMember(ORG, userId("manager"), "manager");
  addMember(ORG, userId("staff"), "staff");
  addMember(ORG, userId("viewer"), "viewer");

  const insertSupplier = db.prepare(
    "INSERT INTO suppliers (id, org_id, name, contact_name, phone, notes, is_active, created_at) VALUES (?, ?, ?, ?, ?, NULL, 1, ?)",
  );
  for (const supplier of suppliers) {
    insertSupplier.run(
      supplier.id,
      ORG,
      supplier.name,
      supplier.contactName,
      supplier.phone,
      isoDaysAgo(30, 8),
    );
  }

  const insertProduct = db.prepare(
    `INSERT INTO products
     (id, org_id, sku, barcode, name, category, unit, reorder_point_milli, shelf_life_days, default_cost_centavos, is_active, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?)`,
  );
  for (const product of products) {
    insertProduct.run(
      product.id,
      ORG,
      product.sku,
      product.barcode,
      product.name,
      product.category,
      product.unit,
      product.reorderPointMilli,
      product.shelfLifeDays,
      product.costCentavos,
      isoDaysAgo(45, 8),
      isoDaysAgo(45, 8),
    );
  }

  const insertLot = db.prepare(
    `INSERT INTO lots
     (id, org_id, product_id, supplier_id, lot_code, received_at, expires_at, unit_cost_centavos, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  );

  for (const lot of lots) {
    const receivedAt = isoDaysAgo(lot.receivedDaysAgo, lot.receivedHour);
    const expiresAt = lot.expiresInDays === null ? null : isoDaysAhead(lot.expiresInDays);
    insertLot.run(
      lot.id,
      ORG,
      lot.productId,
      lot.supplierId,
      lot.lotCode,
      receivedAt,
      expiresAt,
      lot.costCentavos,
      receivedAt,
    );

    if (lot.quantityMilli > 0) {
      createMovement(ORG, {
        type: "receive",
        productId: lot.productId,
        lotId: lot.id,
        quantityMilli: lot.quantityMilli,
        unitCostCentavos: lot.costCentavos,
        occurredAt: receivedAt,
        reference: `DR-${lot.lotCode}`,
        idempotencyKey: `seed-receive-${lot.lotCode}`,
      });
    }

    lot.events.forEach((event, index) => {
      createMovement(ORG, {
        type: event.type,
        productId: lot.productId,
        lotId: lot.id,
        quantityMilli: event.quantityMilli,
        direction: event.direction,
        reason: event.reason,
        note: event.note,
        occurredAt: isoDaysAgo(event.daysAgo, event.hour),
        reference: referenceFor(event, lot.lotCode, index),
        idempotencyKey: `seed-${event.type}-${lot.lotCode}-${index + 1}`,
      });
    });
  }

  db.prepare(
    "INSERT INTO settings (org_id, key, value) VALUES (?, 'storeName', 'Jaro Green Stall') ON CONFLICT(org_id, key) DO UPDATE SET value = excluded.value",
  ).run(ORG);

  seedTagumOrg();
  addMember(ORG_TAGUM, userId("admin"), "admin");
  addMember(ORG_TAGUM, userId("manager"), "owner");
  addMember(ORG_TAGUM, userId("staff"), "staff");

  const count = (table: string) =>
    Number((db.prepare(`SELECT COUNT(*) AS n FROM ${table}`).get() as { n: number }).n);
  return {
    products: count("products"),
    suppliers: count("suppliers"),
    lots: count("lots"),
    movements: count("movements"),
  };
}

if (process.argv[1]?.endsWith("seed.ts")) {
  const summary = seedDatabase();
  console.log(
    `database seeded: ${summary.products} products, ${summary.suppliers} suppliers, ${summary.lots} lots, ${summary.movements} movements`,
  );
}
