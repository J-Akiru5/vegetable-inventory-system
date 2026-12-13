# Auth workstream journal

## 2026-12-13 — VIS-042 Supabase Auth email/password

**Branch:** `feat/supabase-auth` (from `feat/supabase-migration` at `88a67bc`)
**Worktree:** `C:\Users\Lenovo\Dev\vegetable-inventory-system-supabase-auth`
**Commit:** `bd2a457`

### Delivered

- Replaced the custom PIN + HMAC `vis_session` flow with Supabase Auth email/password.
- Added `apps/web/lib/supabase/`:
  - `env.ts` — public URL/anon-key lookup plus the server-only service-role key.
  - `server.ts` — `@supabase/ssr` `createServerClient` bound to Next cookies; HttpOnly
    auth cookies; `vis_org` cookie options.
  - `session.ts` — `getUser()` validation, active-org cookie resolution, async profile load.
  - `admin.ts` — service-role client (server-only, browser guard).
  - `auth-users.ts` — confirmed user creation, password/email/ban updates, rollback delete.
  - `profile.ts` — `public.users` profile insert/update through the service-role client.
  - `audit.ts` — awaited audit writes that never turn a successful action into a 500.
- `proxy.ts` validates/refreshes the Supabase session via `getUser()`, keeps `/welcome`,
  `/login` and `/offline` public, preserves safe `next` redirects and no-store headers.
- `/api/auth/session` still returns the exact `SessionData` shape (user, org, memberships,
  permissions, platformAdmin). The Supabase Auth user id is the `public.users` profile UUID.
- `/api/auth/login`, `/logout`, `/org`, `/profile` use Supabase sessions; `vis_org` is
  validated against active memberships; logout calls `auth.signOut()`.
- Member create uses the Admin API (confirmed user) → profile insert → membership add, with
  auth-user rollback on failure. Member PIN reset became `POST /api/org/members/password`.
- Platform user create/update uses the Admin API plus profile/platform-grant DB operations.
- Login, settings, members and super-admin UI use email/password wording. Demo PIN buttons
  were removed. EN/TL/HIL dictionaries stay at 557 keys with no missing or empty entries.
- `.env.example` documents the Supabase variables; `apps/web/package.json` adds
  `@supabase/ssr` and `@supabase/supabase-js` (install still required).

### Required environment

```
NEXT_PUBLIC_SUPABASE_URL=
NEXT_PUBLIC_SUPABASE_ANON_KEY=
SUPABASE_SERVICE_ROLE_KEY=   # server-only
SUPABASE_DB_URL=             # server-only, used by the db workstream
```

### Async DB contract used by this branch

All calls are awaited and work whether the current implementation is sync or async:
`getSessionContext`, `listUserMemberships`, `writeAudit`, `recordLogin`, `getMember`,
`listMembers`, `addMember`, `updateMemberRole`, `revokeMember`,
`getMemberPermissionState`, `setMemberPermission`, `getUserById`, `isPlatformAdmin`,
`setPlatformAdmin`, `listUsers`, `listUsersPage`.

Profile writes (`public.users`) intentionally use the service-role PostgREST client from the
auth layer because the auth user id must own the profile row. Membership/platform-grant writes
remain in `@vis/db`.

### Verification

- Biome parse/format/lint: clean on all changed files (existing `biome.json` deprecation warning
  only).
- i18n parity script: EN/TL/HIL each 557 keys, no missing/extra/empty keys.
- Not run, per RED resource constraint and no `node_modules` in this worktree: `pnpm install`,
  typecheck, tests, build, dev server, browser QA.

### Remaining for the parent/integrator

1. `pnpm install` to add the Supabase packages and refresh `pnpm-lock.yaml`.
2. Run typecheck/tests. The old `apps/web/tests/api/routes.test.ts` still imports the deleted
   PIN route and `createSessionToken`; it must be rewritten for Supabase Auth.
3. Await the DB workstream's async repository and update non-auth routes that still call the
   DB synchronously (products, movements, settings, AI, platform orgs, etc.).
4. Provide the service-role key to the server only and verify create-member / reset-password
   flows against the development Supabase project.
5. Browser QA: login, session refresh after access-token expiry, org switch, logout,
   revoked-membership login refusal, member create/password reset, platform user create.
6. `scripts/setup-secret.mjs` still writes legacy `APP_PIN`/`SUPERADMIN_PIN` and
   `NEXT_PUBLIC_DEMO_MODE`; the deploy workstream should reconcile it with the Supabase env.
7. Public landing copy still says “SQLite ledger · No cloud required” in
   `landing.footer.local`; not PIN-specific, so it was left to the landing/docs workstream.
