# SSOT — Vegetable Inventory System

**Version:** 0.1.0
**Phase:** Build
**Date:** 2026-12-12
**Orchestrator:** OpenCode (DeepSeek V4.1 Flash 1017)
**Repo:** `J-Akiru5/vegetable-inventory-system` (private)
**Branches:** `main` (release, `8e28004`), `develop` (integration, `8f7a15a`), `ssot` (this branch), `feat/database`, `feat/backend`, `feat/frontend`
**Staging:** intentionally absent.

## 1. Product in one paragraph

A local-first inventory ledger for a small vegetable stall. Staff receive crates, record spoilage, issue stock, and
see what is left and what it is worth. Phone first with a bottom navigation bar; desktop uses a fixed left sidebar.
Everything runs locally: Next.js monolith, SQLite, IndexedDB cache, no cloud.

## 2. Stack

- Next.js 16 App Router, React 19, TypeScript, pnpm, Turborepo.
- Tailwind CSS 3 with CSS variables; `packages/ui` primitives.
- GSAP for restrained motion; `prefers-reduced-motion` respected.
- SQLite via Node's built-in `node:sqlite`; SQL migrations and integer quantities/money.
- Dexie for the offline cache and outbox; custom service worker for the PWA shell.
- Vitest for unit/DB tests; Playwright is out of scope for v0.1.0.
- Local PIN auth with an HMAC-signed cookie; no external auth.

## 3. Invariants

1. Stock is the sum of `movements.quantity_milli` per lot. There is no editable stock column.
2. `movements` is append-only. Corrections are compensating movements.
3. Quantity is integer thousandths of the product unit. Money is integer centavos. No floats.
4. A waste or adjust movement requires a reason. A receive requires a lot and a unit cost.
5. The API is idempotent for movement creation via `idempotencyKey`.
6. The client never trusts a cached stock number as truth; it queues events and shows the server result.
7. A queued offline movement survives reload and syncs exactly once.

## 4. Agent workspaces

| Agent | Worktree | Branch | Issue |
|---|---|---|---|
| database | `C:\Users\Lenovo\Dev\vegetable-inventory-system-wt-database` | `feat/database` | #3 |
| backend | `C:\Users\Lenovo\Dev\vegetable-inventory-system-wt-backend` | `feat/backend` | #4, #5 |
| frontend | `C:\Users\Lenovo\Dev\vegetable-inventory-system-wt-frontend` | `feat/frontend` | #6, #7, #8 |
| orchestrator | `C:\Users\Lenovo\Dev\vegetable-inventory-system` | `develop` | #1, #9 |

## 5. Task board

| ID | Task | Owner | Issue | Status |
|---|---|---|---|---|
| VIS-001 | Bootstrap repo, v0.1.0, SSOT, branches, issues | orchestrator | #2 | done |
| VIS-002 | Database schema, views, migrations, seed | database | #3 | done |
| VIS-003 | DB repositories and DB tests | database | #3 | done |
| VIS-004 | PIN auth, session, API middleware | backend | #4 | done |
| VIS-005 | Read APIs: dashboard, products, suppliers, movements, reports, settings, catalog | backend | #4 | done |
| VIS-006 | Movement API, idempotency, offline sync endpoint | backend | #5 | done |
| VIS-007 | App shell: desktop sidebar, mobile bottom nav, sync status | frontend | #6 | done |
| VIS-008 | Dashboard page + GSAP counters | frontend | #6 | done |
| VIS-009 | Inventory list and product detail | frontend | #7 | done |
| VIS-010 | Receive stock flow | frontend | #7 | done |
| VIS-011 | Issue / waste / adjust flow | frontend | #7 | done |
| VIS-012 | Movements ledger | frontend | #7 | done |
| VIS-013 | Suppliers and reports | frontend | #7 | done |
| VIS-014 | Settings and login polish | frontend | #7 | done |
| VIS-015 | Offline cache, outbox, PWA, service worker | frontend | #8 | done |
| VIS-016 | Design QA, mobile/desktop screenshots, a11y | orchestrator | #9 | done |
| VIS-017 | Integration, tests, docs, release prep | orchestrator | #9 | done |

## 6. API contract

The authoritative contract is [`contracts/api.md`](contracts/api.md). It is frozen for v0.1.0. Change it only by
appending a decision in this file and notifying all agents.

## 7. Design contract

The authoritative design is [`design/DESIGN.md`](design/DESIGN.md) and the root `DESIGN.md`. Palette, type, layout,
and motion rules are not suggestions. Frontend changes that alter them need an SSOT entry.

## 8. Decisions

| # | Decision | Why |
|---|---|---|
| D1 | SQLite, not Supabase, for v0.1.0 | Fully local, no Docker/cloud dependency; the product is a single-stall ledger. |
| D2 | Integer thousandths / centavos | Avoids float drift; SQLite has no decimal type. |
| D3 | Ledger, no stock column | Every number traceable; corrections are movements. |
| D4 | Next.js monolith | One deployable, one repo, local API routes; no microservices. |
| D5 | Dexie outbox, not background sync API | Works across browsers; explicit queue the user can see. |
| D6 | Desktop sidebar, mobile bottom nav | Matches the two real usage scenes; requested explicitly. |
| D7 | Generic product name | Naming is deferred; avoid branding work now. |
| D8 | No staging branch | `develop` is integration, `main` is release. |

## 8a. Contract amendments (2026-12-12, post-audit)

The read-only API audit found semantic gaps; the contract was clarified, not broadened:

1. **FEFO is single-lot.** If no single lot covers the quantity, the API returns `409` with
   `requiredMilli`, `largestLotMilli`, and `availableMilli`. Split-lot allocation is deferred.
2. **Cost authority.** `unitCostCentavos` is honored only for `receive` and an inbound `adjust`.
   Outbound movements use the lot's recorded cost, so a client cannot rewrite valuation.
3. **`direction` is adjust-only** and is rejected on other movement types by the HTTP schema.
4. **Settings are validated by value:** store name length, three-letter currency, non-negative
   `lowStockDefaultMilli`, `expiryWarningDays` 1–365. Invalid values are `400 invalid_input`.
5. **Date filters** accept ISO timestamps or `YYYY-MM-DD`; date-only `to` includes the day.
6. **Product detail** returns the latest 100 movements; `PATCH` accepts `isActive`.
7. **Catalog snapshot** includes only lots with positive stock.
8. **Catalog management:** products carry an optional unique `barcode`; `GET /api/products?q=` matches
   name, SKU or barcode. `POST/PATCH /api/products` accept it. Reorder worklist and CSV exports are
   client-side projections, not new API contracts.

## 9. Blockers

- None at dispatch. Resource level is amber; avoid parallel heavy builds.

## 10. Agent journal rule

Every agent appends to `.ssot/journal/<agent>.md` in its own branch after work, and comments on its issue. The
orchestrator merges the journal into `ssot` and updates this file. Never edit this file from a feature branch.
