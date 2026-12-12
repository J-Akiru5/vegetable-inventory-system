## 2026-12-12 12:25 — backend

- Task: VIS-004, VIS-005, VIS-006 (#4, #5)
- Branch: feat/backend
- Commits: `5c1a128` (code; this journal entry is a follow-up commit on the same branch)
- Done:
  - Auth routes: `POST /api/auth/login` (PIN check, `vis_session` HttpOnly SameSite=Lax cookie, 7 days),
    `POST /api/auth/logout` (clears the cookie), `GET /api/auth/session` (`{ authenticated }`). `APP_SECRET`
    is never returned.
  - Read routes: `GET /api/health` (public), `/api/dashboard`, `/api/products`, `/api/products/:id`,
    `/api/suppliers`, `/api/movements`, `/api/reports`, `/api/settings`, `/api/catalog`.
  - Mutation routes: `POST /api/products`, `PATCH /api/products/:id`, `POST /api/suppliers`,
    `POST /api/movements`, `PUT /api/settings`, `POST /api/sync`.
  - Shared helpers under `apps/web/lib/http/`: session guard (`requireSession`), contract error envelope
    (`jsonError`, `validationError`, `unauthorizedError`), zod schemas shared by the mutation and sync routes.
  - Every API route exports `dynamic = "force-dynamic"`; Next 16 route params are awaited (`Promise<{ id }>`).
  - Tests under `apps/web/tests/api/routes.test.ts` call route handlers directly against a temp SQLite file:
    wrong PIN, cookie flags, logout, 401 without cookie, session state, health, product shape/filter,
    dashboard/catalog/report/settings shapes, product detail/PATCH, supplier create/list, movement
    validation (waste without reason, receive without cost), receive replay (`duplicate: true`, 200),
    `idempotency_reuse` (409), FEFO issue, movement listing, sync per-item statuses and the 50-item cap.
- Checks:
  - `pnpm --filter @vis/web typecheck` — pass.
  - `pnpm --filter @vis/web test` — pass, 21/21 tests (1 file).
  - `pnpm exec biome check apps/web/app/api apps/web/lib/http apps/web/tests` — pass, no fixes applied.
  - `next build` not run in this workstream (heavy); deferred to orchestrator integration.
- Decisions / notes:
  - Auth routes are intentionally public per contract; `GET /api/auth/session` returns
    `{ authenticated: false }` rather than 401.
  - `PUT /api/settings` rejects unknown keys with `invalid_input` and lists `allowedKeys`.
  - `POST /api/sync`: a malformed body or more than 50 items returns 400 `invalid_input`; per-item
    validation and repository failures return a `results[]` entry so one failure cannot roll back the rest.
  - `idempotency_reuse` surfaces as 409 `idempotency_reuse` on `POST /api/movements` and as status
    `conflict` in `POST /api/sync`. `@vis/db`'s `syncMovements` maps that code to `error`; the route maps
    directly instead so the contract status is preserved. No `packages/db` change was made.
  - `GET /api/movements` accepts `type=all` (or empty) as "no type filter".
  - API route imports are relative so handlers can be unit-tested without adding a Vitest alias config
    (no root or app config was changed).
- Next: orchestrator integration into `develop`; frontend can consume the routes as frozen in
  `.ssot/contracts/api.md`. Add `pnpm build` to the integration gate.
- Blockers: none.
