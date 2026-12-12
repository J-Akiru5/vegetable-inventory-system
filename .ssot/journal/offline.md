# Offline journal

## 2026-12-13 — Dexie cache/outbox under Supabase Auth (VIS-043)

**Agent:** offline (subagent)
**Branch:** `feat/supabase-offline`
**Base:** `feat/supabase-migration` @ `88a67bc`

### Delivered

- Pure tenant helpers (`lib/offline/tenant.ts`) so resource cache keys are scoped to `orgId + key`,
  with a per-user scope only for a platform admin who has no active organization. A signed-out
  session has no scope, so a previous tenant's rows are never read or written.
- Pure queue policy (`lib/offline/queue.ts`): 50-row batch selection (queued/error only; conflicts
  stay visible), result planning by idempotency key, and transport classification (401, offline,
  server). The provider removes a row only when the server says `synced` or `duplicate`.
- `SyncProvider` now surfaces `authRequired` on a 401, pauses flushing without changing attempts or
  dropping rows, keeps the 30-second cadence and app-start flush, and resumes when a new session
  object arrives. `submitMovement` also refuses to queue for a role without `record_movements`.
- `useResource` reports 401s to the shell, keeps cached data visible, clears displayed rows when the
  session disappears, and recognizes the service worker's offline envelope as offline rather than a
  server bug.
- Sync chip and More → Sync show the re-login state; sync/retry controls are disabled while paused.
- Offline page explains the cached shell and the re-login requirement; service worker version
  `vis-v5` (offline page changed) and it no longer caches redirected login HTML under a protected URL.
- Unit tests for the pure queue/tenant/classification helpers (`apps/web/tests/offline-queue.test.ts`).

### Checks

- `vitest run tests/offline-queue.test.ts`: **15/15 passed** (pure queue/tenant/401 helpers).
- Existing `tests/errors.test.ts` + `tests/public-paths.test.ts`: **8/8 passed**.
- Targeted `tsc --noEmit` over the changed files and their imported modules: **passed** (temp
  tsconfig mapping dependencies to the already-installed workspace; no install performed).
- Esbuild parse/transform of every changed `.ts`/`.tsx`/`.js` file and Biome 2.6.10 check: **clean**.
- Full `pnpm typecheck`, full `pnpm test`, build and browser offline QA: **not run** (machine red,
  no install/build allowed). Parent to run on integration.

### Assumptions for auth/API workstreams

- `/api/auth/session` keeps returning `SessionData` with `org.id` and `permissions`; the provider
  exposes `session`, `can`, and refresh as today.
- Requests stay same-origin cookie-authenticated from the offline layer's point of view, and API
  failures still map to `ApiError` with `status === 401`.
- **AuthProvider must not clear a previously valid session just because a network call failed
  offline.** Otherwise a PWA reload while offline loses the session and `orgId`, so Dexie reads and
  the outbox summary cannot show. That is an auth-workstream change, not an offline one.
- `/api/sync` keeps `{ movements }` → `{ results[] }` with per-idempotency-key statuses and 401 for an
  unauthenticated request; the 404 fallback to `POST /api/movements` remains supported.

### Residual risk

- Cache and outbox are org-scoped, not user-scoped. On a shared device, staff who share an org share
  cached reads, and a movement queued by one user can be flushed under another user's session (the
  server records the current user). Needs an owner decision if shift-level isolation is required.
