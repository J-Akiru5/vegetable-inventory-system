# Database agent journal

## 2026-12-12 12:40 — database

- **Task:** VIS-002 / VIS-003 (#3)
- **Branch:** `feat/database`
- **Worktree:** `C:\Users\Lenovo\Dev\vegetable-inventory-system-wt-database`
- **Commits:** `889bf19` (schema), `88f8f82` (repositories), `fc839d0` (seed), `2e1bd38` (tests)

### Done

- **Schema hardening**
  - Treated stock strictly as a projection over `movements`; no stock column exists in `products` or `lots`.
  - Added `STRICT` tables, non-empty text checks, sign/type checks, waste/adjust reason checks, receive lot+cost checks, and return lot checks.
  - Added append-only `UPDATE`/`DELETE` triggers on `movements`.
  - Added triggers that reject a movement whose lot belongs to another product and any negative lot balance.
  - Added FEFO indexes (`ix_lots_product_fefo`, `ix_lots_fefo_order`) plus supplier, category and period indexes.
  - Views are dropped/recreated on migrate so existing databases receive definition changes.
- **Repository fixes**
  - Dashboard/report money now values issue, waste, return and adjust movements from `movement.unit_cost_centavos` or the lot cost. Previously `wasteByReason`, `topWasteProducts` and report totals fell back to zero because issue/waste movements had no stored cost.
  - Movement costs are captured when the movement is written, so reports stay historical.
  - Idempotency lookup now runs inside the write transaction and before payload validation. Same key + same normalized payload returns the original movement with `duplicate: true`; same key + different payload returns `409 idempotency_reuse` even if the new payload is malformed.
  - FEFO picks the earliest-expiring lot that can cover the whole quantity (movements are single-lot), skips lots without stock, puts undated lots last, and returns `insufficient_stock` with the total `availableMilli` when no single lot can cover.
  - `adjust` in without a lot creates an adjustment lot; `adjust` out and issue/waste without a lot use FEFO.
  - Receive always requires a lot and `unitCostCentavos` (including when an existing `lotId` is supplied). Return requires a lot. Waste/adjust require a reason. Direction is only accepted on adjust.
  - Input integers are validated instead of silently truncated; `DATABASE_PATH` relative paths resolve against the repo root; `migrate` falls back to the workspace schema path if a bundler moves `index.ts`.
  - Added `closeDatabase()` for tests/CLI cleanup.
- **Seed**
  - Deterministic fixed product/supplier/lot ids and codes: 12 vegetables, 3 suppliers, 14 lots, 38 movements across two weeks.
  - Exercises receive, issue, waste, return, adjust-in and adjust-out.
  - Produces low stock (Kangkong, Okra) and lots expiring inside three days.
  - Only runs from an empty database; it refuses to overwrite existing data and tells the caller to run `pnpm db:reset`.
- **Tests**
  - Added `packages/db/tests/ledger.test.ts` and `packages/db/tests/seed.test.ts` using a temp `DATABASE_PATH` so dev data is never touched.
  - Covers ledger projection, per-lot projection, overdraw (repository + schema trigger), duplicate receive, idempotency reuse, offline sync statuses, FEFO earliest expiry/single-lot/undated ordering, required reason/lot/cost, append-only enforcement, dashboard/report centavos, and deterministic seed output.

### Checks run

- `pnpm --filter @vis/db typecheck` — pass.
- `pnpm --filter @vis/db test` — pass: 2 files, 14 tests.
- `pnpm --filter @vis/db reset` with a temp `DATABASE_PATH` — pass; seed summary 12 products, 3 suppliers, 14 lots, 38 movements.
- `pnpm --filter @vis/db migrate` then `seed` against a fresh temp database — pass; a second `seed` correctly refused with the non-empty message.
- `pnpm exec biome check packages/db/src/index.ts packages/db/src/seed.ts packages/db/tests` — no errors (only the repo-wide Biome config deprecation warning).

### Notes / next

- The API contract was not changed.
- `STRICT` applies to newly created tables. An existing dev database created before this commit keeps its non-strict definitions but still receives the new views, indexes and triggers via `migrate`. Run `pnpm db:reset` once to get the fully strict schema and deterministic demo data.
- `db:seed` is intentionally empty-database-only; `db:reset` is the rebuild path.
- No blockers. Ready for orchestrator integration into `develop`.

## 2026-12-12 12:42 — database (review follow-up)

- **Review point:** report waste value may use `COALESCE(unit_cost_centavos, 0)` while the dashboard joins lots.
- **Finding:** commit `88f8f82` already joined `lots` and used the movement → lot fallback in `wasteByReason`, `topWasteProducts` and report totals; the current report queries do not fall back to zero for lot-backed waste.
- **Change:** `429d9ce` makes the fallback identical everywhere: movement cost → lot cost → product default cost. The dashboard and every report waste query now share it.
- **Tests:** seeded-report assertions now require every `wasteByReason` and `topWasteProducts` row to have `valueCentavos > 0`, require reason-group values to sum to `totals.wastedCentavos`, and require `totals.wastedCentavos` to equal `dashboard.kpis.waste7dCentavos`.
- **Checks:** `pnpm --filter @vis/db typecheck` pass; `pnpm --filter @vis/db test` pass (2 files, 14 tests).
- **Commit:** `429d9ce`.
- **Blockers:** none.
