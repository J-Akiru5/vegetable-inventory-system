# API contract — v0.2.0

All routes are under `apps/web/app/api`. JSON in, JSON out. All timestamps are ISO-8601 UTC strings.
All quantities are integer **milli-units** (1 kg = 1000, 1 piece = 1000). All money is integer **centavos**.
Every operational read/write is scoped to the session's active organization. The organization comes from the
signed session and is revalidated against `memberships` and `organizations` on every request; it is never taken
from a request body.

## Envelope and errors

Success: the resource JSON directly.
Error: `{ "error": { "code": "string", "message": "string", "details"?: unknown } }` with an HTTP status.
Codes: `unauthorized`, `forbidden`, `ambiguous_login`, `too_many_attempts`, `invalid_input`, `not_found`,
`insufficient_stock`, `conflict`, `idempotency_reuse`, `provider_error`, `server_error`.

## Auth and session

`POST /api/auth/login` body `{ username?: string, pin: string, orgSlug?: string }`
→ `{ ok: true, session: SessionData, redirectTo: string }` and sets `vis_session` (HttpOnly, SameSite=Lax, 7 days).
- `username` accepts a username or email. When omitted, the PIN must identify exactly one active user; otherwise
  `409 ambiguous_login`.
- The first active membership is selected unless `orgSlug` is supplied. Platform-only users receive
  `org: null` and `redirectTo: "/superadmin"`.
- Five failures per client/account in five minutes return `429 too_many_attempts` with
  `details.retryAfterSeconds`. Failed attempts are audited.
- Public routes are `/welcome`, `/login` and `/offline`. A signed-out `/` redirects to `/welcome`; other
  protected paths redirect to `/login?next=...` with a safe local `next` value.

`POST /api/auth/logout` → `{ ok: true }`, clears the cookie.

`GET /api/auth/session` → `SessionData` or `{ authenticated: false }`.

`POST /api/auth/org` body `{ orgId: string }` → `{ ok: true, session: SessionData }`, rotates the cookie to that
membership. Returns `403` when the user is not an active member.

`PATCH /api/auth/profile` body `{ currentPin, newPin }` → `{ ok: true, session: SessionData }`, and sets a fresh
`vis_session` cookie. The current PIN is required; both values are 4–8 digits. A PIN change increments the
account's session generation, so every token issued before the change becomes invalid. The caller receives a
new token for the current device.

```ts
type MemberRole = "owner" | "admin" | "manager" | "staff" | "viewer";
type Permission =
  | "view_dashboard" | "view_inventory" | "view_movements" | "view_reports"
  | "record_movements" | "manage_catalog" | "manage_suppliers" | "manage_settings"
  | "manage_members" | "manage_ai" | "use_ai";

interface SessionData {
  authenticated: true;
  user: { id: string; name: string; username: string; email: string | null };
  org: {
    id: string; name: string; slug: string;
    status: "active" | "suspended" | "archived";
    plan: "stall" | "market" | "network";
    role: MemberRole | null;
  } | null;
  memberships: Array<{ orgId: string; orgName: string; orgSlug: string; orgStatus: string; role: MemberRole }>;
  permissions: Permission[];
  platformAdmin: boolean;
}
```

Tenant routes declare a permission: `view_dashboard`, `view_inventory`, `view_movements`, `view_reports`,
`record_movements`, `manage_catalog`, `manage_suppliers`, `manage_settings`, `manage_members`, `manage_ai`,
`use_ai`. A missing permission returns `403 forbidden`; a missing/invalid session returns `401 unauthorized`.

Role defaults:
- `owner` and `admin`: every permission.
- `manager`: reads, `record_movements`, `manage_catalog`, `manage_suppliers`, `use_ai`.
- `staff`: dashboard, inventory, movements, `record_movements`, `use_ai`.
- `viewer`: dashboard, inventory, movements, reports, `use_ai`.

Per-membership rows in `membership_permissions` may grant an extra permission or revoke one; a revoked row removes
it even from an owner.

## Shared types

```ts
type Unit = "kg" | "g" | "piece" | "crate" | "bunch";
type MovementType = "receive" | "issue" | "waste" | "adjust" | "return";
type StockStatus = "ok" | "low" | "out";

interface Product {
  id: string; sku: string; barcode: string | null; name: string; category: string; unit: Unit;
  reorderPointMilli: number; shelfLifeDays: number; defaultCostCentavos: number;
  isActive: boolean; createdAt: string; updatedAt: string;
  stockMilli: number; valueCentavos: number; lotCount: number;
  nearestExpiry: string | null; status: StockStatus;
}

interface Lot {
  id: string; productId: string; supplierId: string | null; supplierName: string | null;
  lotCode: string; receivedAt: string; expiresAt: string | null;
  unitCostCentavos: number; stockMilli: number; valueCentavos: number;
}

interface Movement {
  id: string; lotId: string | null; productId: string; productName: string;
  type: MovementType; quantityMilli: number; // signed as stored
  unitCostCentavos: number | null; reason: string | null; note: string | null;
  reference: string | null; occurredAt: string; createdBy: string; createdAt: string;
  idempotencyKey: string;
}

interface Supplier {
  id: string; name: string; contactName: string | null; phone: string | null;
  notes: string | null; isActive: boolean; createdAt: string;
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
    expiringCount: number;      // expires within expiryWarningDays (default 3)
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

`GET /api/products?q=&category=&status=&page=&pageSize=` → `{ products, pagination, categories, filteredValueCentavos }`
- `q` matches name, SKU or barcode, case-insensitive.
- `status` is `all` (default), `low`, `out`, `ok`.
- `category` exact match.
- `page` is 1-based; `pageSize` is 25, 50 or 100 (default 25). `all=1` returns the complete filtered active set
  for selectors and worklists.

`GET /api/products/:id` → `{ product: Product; lots: Lot[]; movements: Movement[] }`
- The detail route returns the latest 100 movements. Use `GET /api/movements?productId=` for more.

`POST /api/products` body `{ sku, barcode?, name, category, unit, reorderPointMilli?, shelfLifeDays?, defaultCostCentavos? }` → `{ product: Product }` (201).
- When `reorderPointMilli` is omitted, the `lowStockDefaultMilli` setting is used.
- `barcode` is optional and unique per organization; a duplicate returns `409 conflict`.

`PATCH /api/products/:id` body partial of the same, plus `isActive?: boolean` → `{ product: Product }`.

## Suppliers

`GET /api/suppliers` → `{ suppliers: Supplier[] }`
`POST /api/suppliers` body `{ name, contactName?, phone?, notes? }` → `{ supplier: Supplier }` (201).

## Movements

`GET /api/movements?type=&productId=&from=&to=&page=&pageSize=` → `{ movements, pagination }`
- `page` is 1-based; `pageSize` is 25, 50 or 100 (default 25). Stable order: `occurred_at DESC,
  created_at DESC, id DESC`.
- Legacy `limit` (1–500) remains for export callers.
- `from`/`to` accept an ISO timestamp or `YYYY-MM-DD`; date-only `to` includes the whole day.
- Malformed dates or an invalid page/pageSize return `400 invalid_input`.

`Pagination` is `{ page, pageSize, total, totalPages, from, to, hasPrevious, hasNext }`. A page beyond the
end returns an empty array with the real total and `from/to = 0`.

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
- `issue` and `waste` are negative. If `lotId` is absent, select a single FEFO lot with enough stock.
  If no single lot covers the quantity, return `409 insufficient_stock` with
  `details: { requiredMilli, largestLotMilli, availableMilli }`; the caller can choose a lot or split.
- `adjust` uses `direction` (`in` positive, `out` negative) and requires `reason`.
- `return` is positive and requires a lot.
- `unitCostCentavos` is authoritative only for `receive` and an inbound `adjust`. For issue, waste,
  return and outbound adjust, the lot's recorded cost is used so a client cannot rewrite valuation.
- `direction` is valid only for `adjust`.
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
  lots: Lot[];      // lots with stock_milli > 0 only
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
  wasteByReason: { reason: string; quantityMilli: number; valueCentavos: number }[];
  valueByCategory: { category: string; valueCentavos: number }[];
  movementTrend: { date: string; receivedMilli: number; issuedMilli: number; wastedMilli: number }[];
  topWasteProducts: { productId: string; name: string; quantityMilli: number; valueCentavos: number }[];
  totals: { receivedCentavos: number; wastedCentavos: number; issuedCentavos: number };
  generatedAt: string;
}
```

## Settings

`GET /api/settings` → `{ settings: Record<string, string> }`
`PUT /api/settings` body `{ settings: Record<string, string> }` → `{ settings: Record<string, string> }`
Allowed keys: `storeName`, `currency`, `lowStockDefaultMilli`, `expiryWarningDays`.
- `storeName`: 1–120 characters.
- `currency`: three-letter code, stored uppercase.
- `lowStockDefaultMilli`: non-negative integer.
- `expiryWarningDays`: integer 1–365.
Invalid values return `400 invalid_input`; unknown keys are ignored.

## Members

All routes require `manage_members`.

`GET /api/org/members` → `{ members: Member[] }`

```ts
interface Member {
  membershipId: string; userId: string; username: string; name: string;
  email: string | null; role: MemberRole; isActive: boolean;
  lastLoginAt: string | null; createdAt: string;
}
```

`POST /api/org/members` body `{ username, name, email?, pin, role }` → `{ member }` (201). Creates a user when the
username does not exist, then attaches the membership.

`PATCH /api/org/members` body `{ userId, role }` → `{ member }`. The last owner cannot be demoted.

`DELETE /api/org/members?userId=` → `{ ok: true }`. The last owner cannot be removed, and a user cannot remove their
own membership.

`POST /api/org/members/pin` body `{ userId, pin }` → `{ ok: true }`. Requires `manage_members`; rotates the
member's PIN and writes an audit entry.

`GET /api/org/members/permissions?userId=` → `{ permissions: MemberPermissionState }`.
`PATCH /api/org/members/permissions` body `{ userId, permission, state: "default" | "grant" | "revoke" }`
→ `{ permissions: MemberPermissionState }`.

```ts
interface MemberPermissionState {
  membershipId: string; userId: string; role: MemberRole;
  defaults: Permission[];
  overrides: Array<{ permission: Permission; state: "grant" | "revoke" }>;
  effective: Permission[];
}
```

`default` removes the override and restores the role default. The last owner cannot have `manage_members`
revoked.

## AI providers

Organization routes require `manage_ai`; platform routes require platform admin.

`GET /api/org/ai` → `{ organization: AiProviderConfig[], platform: AiProviderConfig[], secretStorage, catalog }`.
`POST /api/org/ai` and `PATCH /api/org/ai` accept `{ provider, label?, baseUrl?, model?, apiKey?, apiKeyEnv?,
enabled?, priority? }`; PATCH requires `id`. `DELETE /api/org/ai?id=` removes a row.
`POST /api/org/ai/test?id=` performs a small provider round-trip and returns `{ ok, reply, provider, model }`.

```ts
interface AiProviderConfig {
  id: string; orgId: string | null;
  provider: "openai" | "openai-compatible" | "gemini" | "anthropic" | "opencode-go";
  label: string; baseUrl: string | null; model: string | null; apiKeyEnv: string | null;
  hasKey: boolean; keyLast4: string | null; enabled: boolean; priority: number;
  params: Record<string, unknown>; createdAt: string; updatedAt: string;
}
```

Plaintext keys are never returned. `apiKey` is encrypted with AES-256-GCM before storage; `hasKey` and
`keyLast4` are the only key metadata exposed. Environment-variable fallback is not used: a provider needs a
stored key. Public provider URLs must use HTTPS; plain HTTP is accepted only for localhost/private gateways,
and cloud metadata hosts are rejected.

`POST /api/ai/chat` body `{ messages: Array<{ role: "user" | "assistant", content: string }>, locale?: "en" | "tl" | "hil" }`
→ `{ content, provider, model, local, fallbackReason, notice, actions }`. Requires `use_ai`. The server resolves
the organization's providers first, then platform providers, and falls back to a deterministic local,
data-grounded answer when no key is configured or every provider fails.
- `actions?: AssistantAction[]` contains only whitelisted `{ type: "navigate", path }` or
  `{ type: "highlight", target }` entries. External URLs, query strings, arbitrary selectors and unknown
  routes/targets are rejected server-side; normal text replies remain unchanged.

## Organization audit

`GET /api/org/audit?page=&pageSize=` requires `manage_settings` and returns
`{ entries, pagination }` scoped to the active organization. `limit` (1–200) remains for legacy callers;
page sizes are 25/50/100.

## Platform (super admin)

`POST /api/platform/memberships` body `{ userId, orgId, role }` → `{ member }`. Attaches an existing
account to an organization (or updates its role). Requires platform authority.

`DELETE /api/platform/memberships?userId=&orgId=` → `{ ok: true }`. Detaches the membership; the last
owner of an organization cannot be detached, and a platform admin cannot detach their own active
membership. Both operations write platform audit entries.

All routes require `platform_admins` authority, not a tenant role.

- `GET /api/platform/overview` → counts, organizations, recent audit.
- `GET /api/platform/orgs` → `{ organizations }`; `POST` creates; `PATCH` updates name/slug/status/plan.
- `GET /api/platform/users?page=&pageSize=` → `{ users, pagination }` with memberships and platform-admin flag;
  `all=1` returns the complete directory for the attach picker. `POST` creates a user and optional membership;
  `PATCH` updates name/email/PIN/active/platform-admin. Self-deactivation and self-demotion are refused.
- `GET /api/platform/audit?page=&pageSize=` → `{ entries, pagination }` for the platform audit trail.
- `GET /api/platform/ai?orgId=` lists platform defaults or an organization's rows; `POST`/`PATCH`/`DELETE` mirror
  the organization AI routes and accept `orgId` (null/empty = platform).
- `POST /api/platform/ai/test?id=&orgId=` tests a configured provider.

## Organization audit

`GET /api/org/audit?page=&pageSize=` requires `manage_settings` and returns
`{ entries, pagination }` scoped to the active organization. `limit` (1–200) remains for legacy callers;
page sizes are 25/50/100.

## Health

`GET /api/health` → `{ ok: true, version: "0.2.0", db: "ok", time: string }` (no auth).
