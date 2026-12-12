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

`0.1.0` is the first release. `package.json` (root + packages), `VERSION`, and `CHANGELOG.md` must agree.
`pnpm release:check` enforces it. Tags and GitHub Releases are owner-published.
