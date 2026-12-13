# Orchestrator journal

## 2026-12-12 — bootstrap and dispatch

- Bootstrap commit `8e28004` on `main` and `develop`; SSOT branch `57cd49c`; develop now includes
  versioning/CI/docs (`7950902`, `c8a2aba`).
- Issues #1–#9 created with `area:*`, `type:*`, `priority:*`, `v0.1.0` labels. #2 (bootstrap) closed.
- Worktrees created: `-wt-database` (#3), `-wt-backend` (#4/#5), `-wt-frontend` (#6/#7/#8).
  `node_modules` junctions point at the primary install; agents were told not to add dependencies.
- Login design baseline rendered at 1440×1000 and 500×900: Fraunces + Manrope + IBM Plex Mono loaded,
  forest/cream/celery palette holds, no horizontal overflow.
- `pnpm build` passes (32s). `pnpm release:check` passes for 0.1.0.
- Database seeded: 12 products, 3 suppliers, lots and two weeks of movements.
- Blocker: none. Next: collect agent branches, merge into develop, run DB/API/UI tests, capture QA.

## 2026-12-12 — integration and QA (orchestrator)

- Merged `feat/backend` (`35bad09`), `feat/database` (`41b44af`, follow-up `6c12b60`), `feat/frontend`
  (`0c1dcdb`, journal `d3e2b47`) into `develop`.
- Final `develop`: `d4b47c7` plus QA commit (screenshots, offline/PWA harnesses, mobile report fix).
- Full gate: `pnpm db:reset`, `pnpm test` (17 DB + 21 API), `pnpm typecheck`, `pnpm lint`,
  `pnpm build`, `pnpm release:check` — all pass.
- Visual QA: 18 captures at 390×844 and 1440×1000. Found and fixed a 3-column KPI overlap on mobile
  reports; verified sidebar on desktop and bottom nav on mobile.
- Offline QA: issue queued with the network off, IndexedDB outbox count 1, online sync drained to 0,
  stock 7.2 → 6.2 kg. Evidence in `docs/qa/` and `scripts/qa-offline.mjs`.
- PWA QA: production `next start`, service worker controlled, dashboard rendered after `setOffline`.
- Contract audit follow-up: single-lot FEFO details, cost authority, settings validation, date filters,
  product detail cap, catalog positive lots, `idempotent` replay — ratified in SSOT §8a.
- Issues #3, #4, #5 closed with evidence; #6–#8 closed after frontend integration; #9 remains for
  release handoff. Main promotion and tag are owner actions.


## 2026-12-12 — v0.1.0 complete on develop

- Final `develop`: `843298b`. Feature branches merged and preserved; `main` remains at the bootstrap
  commit `8e28004` because release promotion is an owner action.
- Issues #1, #3–#9 closed with evidence. #10 is the owner release handoff (promote + tag v0.1.0);
  #11 is the post-release hardening backlog.
- Gate: `pnpm db:reset`, 17 DB tests, 21 API tests, typecheck, lint, build, release check.
- Evidence: 18 screenshots in `docs/qa/`; `scripts/qa-offline.mjs` verifies queued issue → sync once;
  `scripts/qa-pwa.mjs` verifies production service worker + offline dashboard.
- No deployment, no tag, no main push.


- CI: GitHub Actions run 48934797086 passed on 843298b; final docs commit a522f5a triggers the same gate.

- Local port moved to 3100 because another app occupies 3000; screenshots and live login served at http://localhost:3100.

- Movement page chart added (recharts 3.11.3): daily row counts by type + mix bars. Issue #12 closed; develop 4f7d5a4. Screenshots refreshed at 390x844 and 1440x1000.

- Catalog increment (issue #13, develop 8f7a15a): Inter font, product barcode/create/edit, barcode search, reorder worklist, CSV exports. 18 DB tests. Live QA passed.

- 2026-12-12: v0.2.0 platform increment. Added multitenancy, RBAC, username/PIN sessions with DB revalidation, super-admin portal, AI assistant with encrypted provider keys and local fallback, light/dark/system themes, and EN/TL/HIL localization. Two demo organizations and five demo accounts seeded. Tenant-scoped offline cache/outbox. Legacy v0.1.0 migration verified in a temporary database. Tests: 25 DB + 28 API; typecheck, lint and build pass; dark/HIL, light/EN super-admin and mobile/TL captures in docs/qa.

- 2026-12-12: v0.2.0 integration verified on develop 89d4e29. CI run 48964157090 succeeded (migrate/seed, lint, typecheck, 25 DB + 29 API tests, release check, build).

- 2026-12-12: Security/UI hardening on develop f095da0. Per-member permission overrides, org audit trail, login throttling, private APP_SECRET setup, AI env-fallback removal, provider URL safety, cross-tenant attach guard, v0.1.0 migration fix, adjust-direction validation, revoked-membership fail-closed, theme/focus/contrast/mobile-header/a11y fixes. Tests 27 DB + 36 API. CI run 48967763384 succeeded.

- 2026-12-12: PIN lifecycle and final security/localization pass on develop 25c048c. Self-service PIN change (current PIN required), owner/admin member PIN reset, AI env fallback removed, domain-separated AI key derivation, 32-char APP_SECRET, exact private-host parsing, AI/settings/superadmin localization, QA settings capture. Tests 27 DB + 38 API; CI 48969166685 succeeded.

- 2026-12-12: Localization and platform membership increment on develop 7c04084. Full EN/TL/HIL dictionary parity with a test, localized More/Settings/member/AI/superadmin copy, platform attach/detach of existing accounts, generic error localization, theme-color prepaint, login mobile heading, 27 DB + 44 web tests, zero console errors in QA. CI checked after push.

- 2026-12-12: Session revocation and final guards on develop f3cf83d. Schema v3 adds users.session_version (applied to the local dev DB with pnpm db:migrate). Tokens carry the generation; PIN changes invalidate all prior sessions and the active device gets a fresh cookie. Live check: old token 401, new token 200. Members cannot change their own role. Localized generic errors, theme-color prepaint, mobile login heading. Tests 27 DB + 45 web; CI green through f3cf83d.

- 2026-12-12: Final docs commit f49cb6a (session-generation architecture note) passed CI run 48971838123. develop and origin/develop are f49cb6a; main remains 8e28004. Working trees clean; local dev DB is schema v3.

- 2026-12-12: v0.2.0 promoted to main ec1bec2 by explicit owner instruction. Fast-forward from develop; tree hashes matched. Main CI run 48985062920 succeeded. Annotated tag v0.2.0 pushed; GitHub Release published at https://github.com/J-Akiru5/vegetable-inventory-system/releases/tag/v0.2.0 with source archive SHA256 0ec41831b8dffd07ff78afd7f705fe8ac6290ca2e306e661517689539c31b93c. No production database migration or cloud deployment.

- 2026-12-12: Issue #20 accessibility pass integrated on develop 347c114. Body 16px, UI 13-17px, metadata floor 12px. Light carrot #B54724 (4.77:1), form borders #8F8772 (3.51:1) light / #5C7566 (3.31:1) dark, placeholder 7.2:1 light / 6.74:1 dark. Dashboard is one flush ledger board with shared 2px ink rules and 0px gaps (black light, white dark). Tests 27 DB + 45 web; typecheck/lint/build pass; QA 10 routes at 390/1440 with zero overflow and zero console errors. CI run 48988354250 succeeded.

- 2026-12-12: Frontend increment delivered on develop 2cf86f7 (code verified at 2f779eb, CI 48993605978; changelog docs commit 2cf86f7). Issue #21 global assistant dock with whitelisted navigate/point actions (browser QA: panel/sheet, Escape/focus, /receive pointer at 3px celery + tooltip), issue #22 server-side pagination (38 movements/2 pages, 87 audit/4, 113 platform/5; filter reset; no overflow), issue #23 public /welcome landing page (images 200, CTA /login, signed-out / redirect, no overflow/errors). Tests 31 DB + 64 web; typecheck/lint/build pass. Issues #20-23 closed. Supabase migration issue #24 created: Auth+RLS, keep Dexie, migrate data; blocked on exposed pooler password rotation and staff auth-method decision.

- 2026-12-13: Supabase migration started on feat/supabase-migration 29e5f6b. Development project reachable (PG 17.12, empty); applied supabase/migrations/0001_initial.sql: 13 public tables, v_lot_stock/v_product_stock (security_invoker), append-only movement triggers, RLS helpers/policies. Zero auth users and no data migrated yet. App still runs on SQLite. Remaining blockers: service-role key in gitignored apps/web/.env.local, trial email/password, and the async DB/auth refactor before Vercel deploy.

- 2026-12-13: Supabase development project now has schema, auth users and migrated data on feat/supabase-migration 88a67bc. 6 auth users (5 legacy + trial viewer anndmatiling@gmail.com), 2 orgs, 16 products, 18 lots, 48 movements, 124 audit rows. RLS verified with the trial viewer: only Jaro data (12/16 products, 38/48 movements) and own profile. Stock matches SQLite exactly at 114600 milli / 731055 centavos. App still uses SQLite/PIN; async repository + Supabase Auth refactor and Vercel deploy remain. Credentials and service key stay out of the repo.

- 2026-12-13: Supabase production refactor split into four isolated worktrees: feat/supabase-db (async pg repositories), feat/supabase-auth (Supabase Auth email/password + sessions), feat/supabase-offline (Dexie cache/outbox under Supabase), feat/supabase-deploy (Vercel config/env checks). Integration order: db -> auth -> offline -> deploy, then install deps, typecheck/tests/build, local Postgres harness, browser QA, preview deploy. No secrets in the repo.

- 2026-12-13: Supabase refactor integrated on feat/supabase-migration at 8c9245c. Merged async Postgres repositories (dabea1c), Supabase Auth/sessions (11e5767, conflict resolved to the awaited audit helper), Dexie offline queue (ee085de), Vercel/env config (1abdc0e), and the Postgres test port (f31e4ee). Full typecheck passes; @vis/db 33/33 tests and @vis/web 52/52 tests pass against disposable Postgres (vis_test / vis_web_test). Replaced the PIN route test with a Supabase-session-aware 17-test route suite. Fixed two Postgres drift bugs found by tests: category GROUP BY ordering and the missing legacy api_key_env column. Env gate passes with NEXT_PUBLIC_DEMO_MODE=false. Remaining: full build, browser QA with the trial viewer, CI workflow update, Vercel project link and develop deployment.

- 2026-12-13: Real Supabase Auth and role QA passed. anndmatiling@gmail.com logs in as viewer (org-jaro, 12 products, dashboard/movements/reports, members 403); owner, manager and staff logins return expected roles; superadmin reaches the platform overview and owner is 403; wrong password 401; logout works. Browser login and the inventory page render correctly, and the theme hydration mismatch was fixed. Added VIS-048 (Material 3 mobile + Hiligaynon phone default) and VIS-049 (brand research/logo direction).

- 2026-12-13: Supabase refactor and Material 3 mobile experience integrated into develop at efc47c1 and deployed to Vercel. Stable trial URL https://vegetable-inventory-system.vercel.app. Vercel project vegetable-inventory-system (Root Directory apps/web, production branch main, deployment SSO disabled for the authenticated app). Live verification: Android UA gets Hiligaynon login; anndmatiling@gmail.com logs in as viewer in org-jaro, 12 products, dashboard value 627705 centavos, members 403. Tests: @vis/db 33/33 and @vis/web 79/79 against isolated Postgres; typecheck, lint and production build pass. Mobile QA: 390x844 Hiligaynon default, 1440x900 English, dark theme, filter sheet, staff Receive FAB, no overflow. Brand brief recommends Matuod - Market Ledger with logo prompts; rename awaits owner approval.

- 2026-12-13: CI is green on develop at f132390 after passing TEST_DATABASE_URL and WEB_TEST_DATABASE_URL through Turbo. Vercel: develop pushes are now Preview deployments; the stable production alias https://vegetable-inventory-system.vercel.app still serves the verified build. Remaining owner decisions: rotate the exposed Supabase pooler password before public sharing, approve Matuod branding and run legal/domain checks, choose a custom domain, and decide on a main promotion.

- 2026-12-13: Owner confirmed stock-movement slips (not sales), A4 + 80mm, internal acknowledgement only, and inventory data + PDF receipts. Documents research merged at 987e14d. Dispatched feat/documents-core and feat/data-transfer against issue #25. Deferred: offline number blocks, sales/BIR invoices, attachments, >20k chunking.

- 2026-12-13: Receipts and data transfer are live on develop 4b453a0 (docs 225551c). Migrations 0002_documents and 0003_imports applied to the Supabase development project. Live verification on https://vegetable-inventory-system-git-develop-j-akiru5s-projects.vercel.app: WST-2026-000001 issues idempotently, A4/80mm print routes and PDFs return 200; Mary (viewer) can read documents; owner reaches /settings/data, downloads the products template and CSV export. Tests: @vis/db 33/33, @vis/web 156/156; typecheck, lint and build pass; CI green on develop. Offline number blocks, sales/BIR invoices, attachments and >20k chunking remain deferred.
