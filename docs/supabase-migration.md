# Supabase migration

Status: **schema, auth users, RLS and data migration verified in the development Supabase project; application code still runs on SQLite.**

## Target

- Supabase Auth with email/password for staff.
- Postgres with RLS for tenant isolation.
- Dexie remains the offline cache/outbox.
- Existing SQLite data is migrated after the auth mapping is verified.
- Vercel deployment only after the app runs against Supabase in local verification.

## Applied schema

`supabase/migrations/0001_initial.sql` creates:

- `organizations`, `users` profiles linked to `auth.users`, `memberships`, `membership_permissions`,
  `platform_admins`
- `products`, `suppliers`, `lots`, `movements`, `settings`, `idempotency_keys`, `audit_log`,
  `ai_providers`
- `v_lot_stock` and `v_product_stock`, both `security_invoker`
- append-only movement triggers, lot/product consistency, and no-overdraw checks
- RLS on every public table with `is_org_member`, `has_org_role` and `is_platform_admin` helpers

## Migration result (development project)

- 6 auth users: the five legacy accounts plus the trial viewer `anndmatiling@gmail.com`.
- Legacy data migrated: 2 organizations, 6 profiles (5 legacy + trial), 9 memberships, 16 products,
  4 suppliers, 18 lots, 48 movements, 8 settings, 124 audit rows, 0 AI providers.
- RLS verified with the trial viewer's Supabase access token: 1 organization, 12 of 16 products,
  38 of 48 movements, 5 Jaro memberships and only her own profile. Tagum data is not visible.
- Stock projection matches SQLite exactly: `114600` thousandths and `731055` centavos.
- The trial password is stored only in the local temp credentials file and is not committed.

The application still uses SQLite and PIN login. The Supabase data is ready, but the app cannot use it
until the async repository/auth refactor is complete.

## Decisions

- Supabase Auth uses email + password. The old 4-8 digit PIN is not a Supabase Auth credential.
- The browser may use the anon key only through RLS; privileged API operations use a server-only
  service-role connection.
- The Next.js API remains the primary data path for the first cutover; direct browser queries can be
  added later behind the same RLS policies.
- Text timestamps and text business IDs are retained in Postgres to minimize the migration risk.
  Auth user IDs are UUIDs; memberships/platform grants use those UUIDs.

## Remaining phases

1. Create Supabase Auth users and map legacy user IDs to auth UUIDs. Requires the service-role key in
   gitignored `apps/web/.env.local` (or an explicit decision to insert auth users directly).
2. Migrate organizations, profiles, memberships, products, suppliers, lots, movements, settings, audit
   and idempotency keys. Verify row counts and stock/value projections against SQLite.
3. Refactor the synchronous `node:sqlite` repository layer to async Postgres and replace the HMAC
   `vis_session` flow with Supabase Auth sessions. Keep API tenant checks and RLS as defense in depth.
4. Keep Dexie offline reads/outbox; define the offline session/unlock policy.
5. Run the full test/QA gate locally against Supabase.
6. Deploy `develop` to Vercel with Supabase environment variables, create a trial viewer account, and
   verify the public URL.

## Open blockers

- Exposed pooler password must be rotated before the trial is shared outside the owner.
- Service-role key must be placed in gitignored `apps/web/.env.local` for Admin API user creation.
- Maam Mary's trial email (or approval for `mary@vis.local`) and a generated password.
- PIN/offline login policy: Supabase Auth needs an online login; cached sessions can keep Dexie usable
  offline, but a fresh login while offline will not work.

## Safety

- Never commit `.env.local`, the pooler URL, the service-role key or generated passwords.
- Keep SQLite as the working source until the Supabase path passes tests and data verification.
- No production database migration or `main` deployment without a separate owner decision.
