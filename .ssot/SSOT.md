# SSOT — Vegetable Inventory System

**Version:** 0.2.0
**Phase:** Build
**Date:** 2026-12-12
**Orchestrator:** OpenCode (DeepSeek V4.1 Flash 1017)
**Repo:** `J-Akiru5/vegetable-inventory-system` (private)
**Branches:** `main` (release, `ec1bec2`), `develop` (integration, `2cf86f7`), `feat/supabase-migration` (`8c9245c`), `ssot` (this branch)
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
- Vitest for unit/DB/API tests; Playwright (headless Chrome) for visual QA.
- Username/email + PIN auth with an HMAC-signed cookie, DB-revalidated membership and platform authority.
- Organizations, memberships, RBAC permissions, per-membership overrides and platform admins.
- English, Tagalog and Hiligaynon dictionaries; light/dark/system themes.
- Server-side AI proxy with encrypted provider keys and a local ledger-grounded fallback.

## 3. Invariants

1. Stock is the sum of `movements.quantity_milli` per lot. There is no editable stock column.
2. `movements` is append-only. Corrections are compensating movements.
3. Quantity is integer thousandths of the product unit. Money is integer centavos. No floats.
4. A waste or adjust movement requires a reason. A receive requires a lot and a unit cost.
5. The API is idempotent for movement creation via `idempotencyKey`.
6. The client never trusts a cached stock number as truth; it queues events and shows the server result.
7. A queued offline movement survives reload and syncs exactly once and only into its own organization.
8. Every operational row carries `org_id`; repository functions require an explicit organization.
9. API authorization is permission-based and fails closed; a platform admin is not a tenant role.
10. AI provider keys are encrypted at rest and never returned to the browser.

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
| VIS-018 | Theme system: light, dark, system, chart tokens | orchestrator | #15 | done |
| VIS-019 | i18n: English, Tagalog, Hiligaynon dictionaries + switcher | orchestrator | #15 | done |
| VIS-020 | Tenancy schema: organizations, memberships, per-org rows | orchestrator | #14 | done |
| VIS-021 | RBAC: roles, permissions, guards, last-owner protection | orchestrator | #14 | done |
| VIS-022 | Session: username/PIN, org switch, DB revalidation | orchestrator | #14 | done |
| VIS-023 | Super-admin portal: orgs, users, audit | orchestrator | #16 | done |
| VIS-024 | AI assistant: encrypted key config, providers, local fallback | orchestrator | #17 | done |
| VIS-025 | Tenant-scoped offline cache and outbox | orchestrator | #14 | done |
| VIS-026 | Migration from v0.1.0 data and 0.2.0 version alignment | orchestrator | #18 | done |
| VIS-027 | 0.2.0 QA: dark/Tagalog/Hiligaynon screenshots, migration proof | orchestrator | #18 | done |
| VIS-028 | Per-member permission overrides with last-owner lockout guard | orchestrator | #14 | done |
| VIS-029 | Security hardening: env fallback removal, URL safety, throttling, attach guard, migration fix | orchestrator | #14 | done |
| VIS-030 | UI audit fixes: focus, mobile overflow, contrast, aria-live, permission links, theme state | orchestrator | #15 | done |
| VIS-031 | Organization audit trail at `/settings/audit` | orchestrator | #14 | done |
| VIS-032 | Self-service PIN change and owner/admin member PIN reset | orchestrator | #14 | done |
| VIS-033 | EN/TL/HIL dictionary parity test and final localization | orchestrator | #15 | done |
| VIS-034 | Platform attach/detach of existing accounts across organizations | orchestrator | #14 | done |
| VIS-035 | Session-generation revocation on PIN change (schema v3) | orchestrator | #14 | done |
| VIS-036 | Accessibility: larger type, AA contrast, flush 2px dashboard board | orchestrator | #20 | done |
| VIS-037 | Global assistant dock with guided navigation and point-at actions | orchestrator | #21 | done |
| VIS-038 | Server-side pagination for ledger, inventory, audit and platform lists | orchestrator | #22 | done |
| VIS-039 | Public advertisement landing page and public routing | orchestrator | #23 | done |
| VIS-040 | Supabase Auth + Postgres RLS migration (schema/auth/data verified; app integrated, QA pending) | orchestrator | #24 | in progress |
| VIS-041 | Async Postgres repository layer | db subagent | #24 | complete (dabea1c, merged) |
| VIS-042 | Supabase Auth email/password and sessions | auth subagent | #24 | complete (11e5767, merged) |
| VIS-043 | Dexie offline cache/outbox under Supabase Auth | offline subagent | #24 | complete (ee085de, merged) |
| VIS-044 | Vercel production config and env validation | deploy subagent | #24 | complete (1abdc0e, merged) |
| VIS-045 | Offline auth-session persistence | offline-auth subagent | #24 | complete (745150d, merged) |
| VIS-046 | Postgres CI and developer workflow | ci subagent | #24 | complete (6d8d7e9, merged) |
| VIS-048 | Material 3 mobile experience + Hiligaynon phone default | mobile subagent | #24 | complete (merged, QA passed) |
| VIS-049 | Brand research, naming and logo direction | brand subagent | #24 | complete (502467b, merged; Matuod recommendation) |
| VIS-050 | Receipt/stock-slip documents with A4 + 80mm PDF | documents subagent | #25 | complete (4e2a2d5, merged) |
| VIS-051 | Validated CSV/XLSX import and export | data-transfer subagent | #25 | complete (3b7494e, merged) |
| VIS-047 | Postgres test suite (33 DB + 17 route tests) | test subagent | #24 | complete (f31e4ee, merged) |

## 6. API contract

The authoritative contract is [`contracts/api.md`](contracts/api.md). It is current for v0.2.0 and includes
tenancy, session, member, AI and platform routes. Change it only by appending a decision in this file and notifying all agents.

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
| D9 | Explicit `orgId` on repository functions | Compile-time pressure beats an implicit request-scoped tenant; no unscoped query can slip through. |
| D10 | Sessions re-read membership and org status | Suspension and role changes take effect immediately; the cookie carries only identity and active org. |
| D11 | Platform admin is a separate table | A tenant owner can never promote themselves into the super-admin console. |
| D12 | Client-side dictionary provider, not locale-prefixed routes | The app is a local SPA-like shell; avoids restructuring every route and URL. |
| D13 | Server-side AI proxy | The browser never receives a provider key; the server resolves org then platform providers. |
| D14 | Deterministic local assistant fallback | The assistant is useful before a key exists and remains honest about not being a provider answer. |
| D15 | Tenant-scoped offline key prefixes and outbox `orgId` | Prevents cached or queued data from one organization appearing in another. |
| D16 | No AI env-variable fallback | A tenant-controlled provider URL could otherwise exfiltrate `APP_SECRET`; keys must be stored encrypted. |
| D17 | HTTPS for public AI base URLs; block metadata hosts | Limits SSRF from tenant-supplied provider URLs; localhost/private HTTP remains for local gateways. |
| D18 | Login throttling and failed-login audit | A 4-digit local PIN needs rate limiting; five failures per client/account per five minutes. |
| D19 | Never auto-attach a global account to another tenant | Prevents username/email collision hijacks; only restore a revoked member of the same organization. |
| D20 | `APP_SECRET` fails closed | The old known default permitted session forgery; `pnpm setup` writes a random secret to `apps/web/.env.local`. |
| D21 | Session generation in the signed token | A PIN change increments `users.session_version`; old tokens fail DB revalidation. The active device gets a fresh cookie. |
| D22 | Assistant dock action protocol | Server returns only whitelisted `navigate`/`highlight` actions; the client never executes arbitrary URLs, selectors or JS. |
| D23 | Server-side pagination | List routes use bounded 25/50/100 pages and return a shared `pagination` object. Complete-set selectors use `all=1`; the offline catalog stays complete. |
| D24 | Public `/welcome` surface | Signed-out `/` redirects to the public advertisement page; protected routes still redirect to `/login?next=...` with a safe local path. |
| D25 | Supabase Auth + Postgres RLS target | Owner-selected migration: Supabase Auth + RLS, keep Dexie offline cache/outbox, migrate current SQLite data. Blocked on credential rotation and the staff auth-method decision; issue #24. |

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

## 8b. 0.2.0 platform increment

- **Demo accounts:** `admin` / `2468` (owner of Jaro Green Stall, admin of Tagum Veggie Corner),
  `manager` / `7531`, `staff` / `1357`, `viewer` / `8642`, `superadmin` / `9999`.
- **Organizations:** Jaro Green Stall (12 products) and Tagum Veggie Corner (4 products) are seeded with separate
  ledgers and memberships.
- **Roles:** `owner`, `admin`, `manager`, `staff`, `viewer`; permission defaults plus per-membership grant/revoke.
- **Tenant scope:** products, suppliers, lots, movements, settings, idempotency keys, audit entries, AI providers,
  offline cache and outbox all carry an organization.
- **Theme:** light, dark and system; CSS variables drive Tailwind and Recharts, with a pre-paint script and cookie.
- **Languages:** English, Tagalog (`tl`) and Hiligaynon (`hil`). Product categories, dates, statuses, navigation,
  dashboard, settings, assistant and super-admin chrome are translated; user-entered product names remain as stored.
- **Assistant:** `/assistant`; provider chain is organization rows then platform rows. Supported adapters: OpenAI,
  OpenAI-compatible, Google Gemini, Anthropic and OpenCode Go. Keys use AES-256-GCM with `AI_SECRET_KEY` or
  `APP_SECRET` as the local fallback. With no key or a failed provider, the server answers from the ledger.
- **Super admin:** `/superadmin`, guarded server-side and by API authorization. Manages organizations, users,
  platform AI providers and the audit trail.
- **Migration:** a v0.1.0 database is upgraded in place: old tables are copied under `org-jaro`, a bootstrap owner
  is created from `APP_PIN`, views are recreated with `org_id`, and the old tables are dropped. Verified with a
  temporary v0.1.0 database (product, lot, movement, setting preserved; stock projection 5000).
- **Version:** `0.2.0` in root/package manifests, `VERSION`, image content and health.
- **Release:** annotated tag `v0.2.0` on `ec1bec2`; GitHub Release published at
  `https://github.com/J-Akiru5/vegetable-inventory-system/releases/tag/v0.2.0` with source archive SHA256
  `0ec41831b8dffd07ff78afd7f705fe8ac6290ca2e306e661517689539c31b93c`. Main CI run `48985062920` succeeded.

## 9. Blockers

- **Supabase migration (#24):** the Postgres schema and RLS baseline are applied to the development project. The pooler password pasted into chat must still be
  rotated; the new `SUPABASE_DB_URL` belongs only in gitignored `apps/web/.env.local`. The staff auth method
  (email/password, phone OTP, or synthetic email + PIN) must be chosen before Supabase Auth can replace the
  current PIN login. The service-role key and Maam Mary trial email/password are needed for auth users. Production migrations and `main` deployment remain separate owner decisions.
- Resource level is amber/red during heavy work; schedule builds deliberately.

## 10. Agent journal rule

Every agent appends to `.ssot/journal/<agent>.md` in its own branch after work, and comments on its issue. The
orchestrator merges the journal into `ssot` and updates this file. Never edit this file from a feature branch.
