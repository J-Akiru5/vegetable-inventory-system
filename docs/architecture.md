# Architecture

## Shape

```text
Browser (PWA)
  ├── React pages + GSAP motion
  ├── Dexie cache (catalog, dashboard, suppliers)
  └── Dexie outbox (queued movements)
        │  fetch /api/*
        ▼
Next.js route handlers
  ├── session guard (HMAC cookie)
  ├── zod validation
  ├── @vis/db repositories
  └── error envelope
        │
        ▼
SQLite (node:sqlite)
  ├── products / suppliers / lots
  ├── movements (append-only ledger)
  ├── settings / idempotency_keys / audit_log
  └── v_lot_stock / v_product_stock
```

## Boundaries

- `packages/db` owns all SQL and is the only code that opens the database. API routes call repository
  functions; they do not write SQL.
- `apps/web/app/api` owns HTTP concerns: auth, validation, status codes, serialization.
- `apps/web/app/(app)` and `components` own presentation and client state.
- `packages/ui` owns design primitives. Product-specific composition lives in the app.
- `lib/offline` owns Dexie and the outbox. It never mutates server state directly; it calls the API.

## Tenancy and authority

Every operational table carries `org_id`. Repository functions take the organization as an explicit first
argument; there is no implicit tenant fallback, so a missing scope is a compile error rather than an unscoped
query. The API derives the organization from the signed session, re-reads `users`, `memberships` and
`organizations` on every request, and then checks the route permission. Organization status gates access:
suspending an organization makes its memberships and permissions resolve to empty immediately.

The signed token also carries a session generation (`users.session_version`, schema v3). A PIN change
increments it, so every token issued before the change fails revalidation; the device that changed the PIN
receives a fresh cookie. Existing databases gain the column through an additive migration.

`platform_admins` is separate from `memberships`. A tenant owner cannot promote themselves; the super-admin
routes use `requirePlatformAdmin`, while tenant routes use `requireAuth(permission)`.

Offline data is tenant-scoped too: the catalog cache key and outbox rows carry the organization, and the
offline provider remounts when the active organization changes.

## Assistant

The assistant proxy lives in `apps/web/lib/ai`. It resolves organization provider rows first, then platform
rows, decrypts the configured key server-side, and calls the adapter. Keys must be stored through the console;
environment-variable fallback is deliberately disabled so a tenant-supplied base URL cannot exfiltrate server
secrets. Public base URLs must use HTTPS, with plain HTTP reserved for localhost/private gateways. If no key is
usable or every provider fails, the assistant answers from the current organization's dashboard/report data
with a deterministic local formatter. The browser receives only the reply and provider label, never the key.

## Stock

There is no stock column. `movements.quantity_milli` is signed and append-only. `v_lot_stock` sums per lot;
`v_product_stock` sums lots and values them at each lot's unit cost. An issue/waste picks a lot by FEFO
(`expires_at NULLS LAST, received_at, lot_id`) and refuses to go below zero in that lot.

## Idempotency

Every movement carries a client UUID. `idempotency_keys` stores the request hash and the serialized
movement. The same key and payload returns the original; the same key with a different payload is a
conflict. The offline outbox reuses the key on every retry, so a reload cannot double-count a movement.

## Offline replay

1. The user submits a movement.
2. The client writes it to `outbox` with `status = queued` and the current catalog snapshot.
3. If online, it flushes immediately; if offline, the queue survives reload.
4. On `online` or an interval, it posts `/api/sync` in batches.
5. Each result updates the local row: `synced`, `duplicate`, `conflict`, or `error`.
6. A conflict stays visible; it is never silently dropped or retried with a new key.

The cache is a read convenience. The server's lot stock is the truth.

## Money and units

- Quantity: integer thousandths of the product unit (`1 kg = 1000`, `1 piece = 1000`).
- Money: integer centavos (`PHP 12.50 = 1250`).
- UI formatting divides by 1000 or 100 only at the edge.
- SQL uses integer arithmetic; no `REAL` for stock or money.

## Versioning

`0.1.0` was the first release; `0.2.0` adds tenancy, RBAC, themes, localization and the assistant.
`package.json` (root + packages), `VERSION`, and `CHANGELOG.md` must agree.
`pnpm release:check` enforces it. Tags and GitHub Releases are owner-published.
