# SSOT — Vegetable Inventory System

**Version:** 0.1.0
**Phase:** Build
**Date:** 2026-12-12
**Orchestrator:** OpenCode (DeepSeek V4.1 Flash 1017)
**Repo:** `J-Akiru5/vegetable-inventory-system` (private)
**Branches:** `main` (release), `develop` (integration), `ssot` (this branch), `feat/database`, `feat/backend`, `feat/frontend`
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

## 4. Task board

| ID      | Task                                                                     | Owner        | Issue | Status |
| ------- | ------------------------------------------------------------------------ | ------------ | ----- | ------ |
| VIS-001 | Bootstrap repo, v0.1.0, SSOT, branches, issues                           | orchestrator | TBD   | done   |
| VIS-002 | Database schema, views, migrations, seed                                 | database     | TBD   | queued |
| VIS-003 | DB repositories and DB tests                                             | database     | TBD   | queued |
| VIS-004 | PIN auth, session, API middleware                                        | backend      | TBD   | queued |
| VIS-005 | API routes: dashboard, products, suppliers, movements, reports, settings | backend      | TBD   | queued |
| VIS-006 | Offline sync endpoint with idempotency                                   | backend      | TBD   | queued |
| VIS-007 | App shell: desktop sidebar, mobile bottom nav, sync status               | frontend     | TBD   | queued |
| VIS-008 | Dashboard page + GSAP counters                                           | frontend     | TBD   | queued |
| VIS-009 | Inventory list and product detail                                        | frontend     | TBD   | queued |
| VIS-010 | Receive stock flow                                                       | frontend     | TBD   | queued |
| VIS-011 | Issue / waste / adjust flow                                              | frontend     | TBD   | queued |
| VIS-012 | Movements ledger                                                         | frontend     | TBD   | queued |
| VIS-013 | Suppliers and reports                                                    | frontend     | TBD   | queued |
| VIS-014 | Settings and login                                                       | frontend     | TBD   | queued |
| VIS-015 | Offline cache, outbox, PWA, service worker                               | frontend     | TBD   | queued |
| VIS-016 | Design QA, mobile/desktop screenshots, a11y                              | orchestrator | TBD   | queued |
| VIS-017 | Integration, tests, docs, release prep                                   | orchestrator | TBD   | queued |

## 5. API contract

The authoritative contract is [`contracts/api.md`](contracts/api.md). It is frozen for v0.1.0. Change it only by
appending a decision in this file and notifying all agents.

## 6. Design contract

The authoritative design is [`design/DESIGN.md`](design/DESIGN.md) and the root `DESIGN.md`. Palette, type, layout,
and motion rules are not suggestions. Frontend changes that alter them need an SSOT entry.

## 7. Decisions

| #   | Decision                              | Why                                                                            |
| --- | ------------------------------------- | ------------------------------------------------------------------------------ |
| D1  | SQLite, not Supabase, for v0.1.0      | Fully local, no Docker/cloud dependency; the product is a single-stall ledger. |
| D2  | Integer thousandths / centavos        | Avoids float drift; SQLite has no decimal type.                                |
| D3  | Ledger, no stock column               | Every number traceable; corrections are movements.                             |
| D4  | Next.js monolith                      | One deployable, one repo, local API routes; no microservices.                  |
| D5  | Dexie outbox, not background sync API | Works across browsers; explicit queue the user can see.                        |
| D6  | Desktop sidebar, mobile bottom nav    | Matches the two real usage scenes; requested explicitly.                       |
| D7  | Generic product name                  | Naming is deferred; avoid branding work now.                                   |
| D8  | No staging branch                     | `develop` is integration, `main` is release.                                   |

## 8. Blockers

- None at bootstrap. Resource level is amber (2 GB free RAM); heavy installs run one at a time.

## 9. Agent journal rule

Every agent appends to `.ssot/journal/<agent>.md` in its own branch after work, and comments on its issue. The
orchestrator merges the journal into `ssot` and updates this file. Never edit this file from a feature branch.
