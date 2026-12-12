# API contract — v0.1.0 (frozen)

All routes are under `apps/web/app/api`. JSON in, JSON out. All timestamps are ISO-8601 UTC strings.
All quantities are integer **milli-units** (1 kg = 1000, 1 piece = 1000). All money is integer **centavos**.

## Envelope and errors

Success: the resource JSON directly.
Error: `{ "error": { "code": "string", "message": "string", "details"?: unknown } }` with an HTTP status.
Codes: `unauthorized`, `invalid_input`, `not_found`, `insufficient_stock`, `conflict`, `idempotency_reuse`, `server_error`.

## Auth

`POST /api/auth/login` `{ pin: string }` → `{ ok: true, user: { name: "Admin" } }` and sets `vis_session` cookie (HttpOnly, SameSite=Lax, 7 days).
`POST /api/auth/logout` → `{ ok: true }`, clears cookie.
`GET /api/auth/session` → `{ authenticated: boolean }`.

All other routes require a valid session and return `401` otherwise.

## Shared types

```ts
type Unit = "kg" | "g" | "piece" | "crate" | "bunch";
type MovementType = "receive" | "issue" | "waste" | "adjust" | "return";
type StockStatus = "ok" | "low" | "out";

interface Product {
  id: string;
  sku: string;
  name: string;
  category: string;
  unit: Unit;
  reorderPointMilli: number;
  shelfLifeDays: number;
  defaultCostCentavos: number;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
  stockMilli: number;
  valueCentavos: number;
  lotCount: number;
  nearestExpiry: string | null;
  status: StockStatus;
}

interface Lot {
  id: string;
  productId: string;
  supplierId: string | null;
  supplierName: string | null;
  lotCode: string;
  receivedAt: string;
  expiresAt: string | null;
  unitCostCentavos: number;
  stockMilli: number;
  valueCentavos: number;
}

interface Movement {
  id: string;
  lotId: string | null;
  productId: string;
  productName: string;
  type: MovementType;
  quantityMilli: number; // signed as stored
  unitCostCentavos: number | null;
  reason: string | null;
  note: string | null;
  reference: string | null;
  occurredAt: string;
  createdBy: string;
  createdAt: string;
  idempotencyKey: string;
}

interface Supplier {
  id: string;
  name: string;
  contactName: string | null;
  phone: string | null;
  notes: string | null;
  isActive: boolean;
  createdAt: string;
  lotCount?: number;
}
```

## Dashboard

`GET /api/dashboard` →

```ts
{
  kpis: {
    inventoryValueCentavos: number;
    lowStockCount: number;
    expiringCount: number;      // expires within 3 days
    waste7dCentavos: number;
    movementCount7d: number;
  };
  lowStock: Product[];
  expiring: Lot[];
  recentMovements: Movement[];
  categoryBreakdown: { category: string; valueCentavos: number }[];
  generatedAt: string;
}
```

## Products

`GET /api/products?q=&category=&status=` → `{ products: Product[] }`

- `q` matches name or SKU, case-insensitive.
- `status` is `all` (default), `low`, `out`, `ok`.
- `category` exact match.

`GET /api/products/:id` → `{ product: Product; lots: Lot[]; movements: Movement[] }`

`POST /api/products` body `{ sku, name, category, unit, reorderPointMilli?, shelfLifeDays?, defaultCostCentavos? }` → `{ product: Product }` (201).

`PATCH /api/products/:id` body partial of the same → `{ product: Product }`.

## Suppliers

`GET /api/suppliers` → `{ suppliers: Supplier[] }`
`POST /api/suppliers` body `{ name, contactName?, phone?, notes? }` → `{ supplier: Supplier }` (201).

## Movements

`GET /api/movements?type=&productId=&from=&to=&limit=` → `{ movements: Movement[] }`

- default `limit` 100, max 500, newest first.

`POST /api/movements` body:

```ts
{
  type: MovementType;
  productId: string;
  lotId?: string;              // required for receive when no lot payload
  lot?: { lotCode: string; supplierId?: string; expiresAt?: string };
  quantityMilli: number;       // positive
  direction?: "in" | "out";    // only for adjust; default "out"
  unitCostCentavos?: number;   // required for receive
  reason?: string;             // required for waste; required for adjust
  note?: string;
  reference?: string;
  occurredAt?: string;         // defaults to now
  idempotencyKey: string;      // client UUID
}
```

Rules:

- `receive` is positive, requires a lot (existing or `lot` payload) and `unitCostCentavos`.
- `issue` and `waste` are negative. If `lotId` is absent, allocate FEFO across lots with stock.
- `adjust` uses `direction` (`in` positive, `out` negative) and requires `reason`.
- `return` is positive and requires a lot.
- Insufficient stock returns `409 insufficient_stock` with `details: { availableMilli }`.
- Reusing an idempotency key with the same payload returns the original movement with 200 and `duplicate: true`.
  Reusing it with a different payload returns `409 idempotency_reuse`.

Response: `{ movement: Movement; duplicate?: boolean }` (201 or 200).

## Sync

`POST /api/sync` body `{ movements: MovementInput[] }` (max 50). Each item is the same shape as `POST /api/movements`.
Response:

```ts
{
  results: Array<{
    idempotencyKey: string;
    status: "synced" | "duplicate" | "conflict" | "error";
    movement?: Movement;
    message?: string;
  }>;
  serverTime: string;
}
```

The route processes items in order, each in its own transaction. One failure does not roll back the others.

## Catalog snapshot (offline)

`GET /api/catalog` →

```ts
{
  products: Product[];
  lots: Lot[];
  suppliers: Supplier[];
  settings: Record<string, string>;
  serverTime: string;
  version: string; // ISO timestamp of the newest product/movement change
}
```

## Reports

`GET /api/reports?days=7` (1–90, default 7) →

```ts
{
  days: number;
  wasteByReason: {
    reason: string;
    quantityMilli: number;
    valueCentavos: number;
  }
  [];
  valueByCategory: {
    category: string;
    valueCentavos: number;
  }
  [];
  movementTrend: {
    date: string;
    receivedMilli: number;
    issuedMilli: number;
    wastedMilli: number;
  }
  [];
  topWasteProducts: {
    productId: string;
    name: string;
    quantityMilli: number;
    valueCentavos: number;
  }
  [];
  totals: {
    receivedCentavos: number;
    wastedCentavos: number;
    issuedCentavos: number;
  }
  generatedAt: string;
}
```

## Settings

`GET /api/settings` → `{ settings: Record<string, string> }`
`PUT /api/settings` body `{ settings: Record<string, string> }` → `{ settings: Record<string, string> }`
Allowed keys: `storeName`, `currency`, `lowStockDefaultMilli`, `expiryWarningDays`.

## Health

`GET /api/health` → `{ ok: true, version: "0.1.0", db: "ok", time: string }` (no auth).
