# Vegetable Inventory

A local-first inventory ledger for a small vegetable stall. Receive crates, record spoilage, issue stock,
and know what is left and what it is worth — even when the connection drops.

**v0.2.0 - local-first - multi-tenant - AI-assisted**

## Quick start

```powershell
pnpm install
pnpm setup          # write apps/web/.env.local with APP_SECRET and Supabase placeholders
pnpm dev            # http://localhost:3100
```

`pnpm setup` never overwrites an existing `.env.local`. Fill the Supabase values from the project
dashboard: `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`,
`SUPABASE_SERVICE_ROLE_KEY` and `SUPABASE_DB_URL`. Keep the service-role key and database URL
server-only. See [`.env.example`](.env.example) and [`docs/deployment.md`](docs/deployment.md).

### Authentication

Staff sign in with a Supabase Auth email and password. The old demo PIN accounts, `APP_PIN` /
`SUPERADMIN_PIN` settings and PIN shortcuts on the login screen are retired. Create staff through
the Supabase dashboard or the app's member management, which uses the server-only service-role key.

### Local test database

The schema baseline is [`supabase/migrations/0001_initial.sql`](supabase/migrations/0001_initial.sql).
Tests need disposable Postgres databases. Create empty databases first (for example `vis_test` and
`vis_web_test` with your local Postgres tooling), then apply the Supabase auth stubs and schema to
each:

```powershell
$base = "postgres://postgres:vis_test@127.0.0.1:5433"
$env:TEST_DATABASE_URL = "$base/vis_test"
pnpm db:test:setup
$env:TEST_DATABASE_URL = "$base/vis_web_test"
pnpm db:test:setup
Remove-Item Env:TEST_DATABASE_URL
pnpm test
```

`pnpm db:test:setup` is idempotent, accepts `SUPABASE_DB_URL` as a fallback, and never prints the
connection string. Point it at throwaway databases only — never at the shared Supabase development
project. The db suite reads `TEST_DATABASE_URL` (default `vis_test`); the web suite uses
`WEB_TEST_DATABASE_URL` (default `vis_web_test` on port 5433). The two databases are separate because
`pnpm test` runs the packages in parallel. To use one database instead, point both variables at it and
run `pnpm exec turbo run test --concurrency=1`, as CI does. `pnpm test` also applies the schema
itself, so the databases only need to exist once the URLs are set.

## What is in the box

| Area     | Stack                                                        |
| -------- | ------------------------------------------------------------ |
| App      | Next.js 16 App Router, React 19, TypeScript                  |
| Styling  | Tailwind CSS 3, CSS tokens, `packages/ui` primitives         |
| Motion   | GSAP, reduced-motion aware                                   |
| Database | Supabase Postgres, SQL migrations, RLS on every public table |
| Offline  | Dexie cache + persistent outbox + service worker             |
| Auth     | Supabase Auth (email + password), RLS-backed sessions        |
| Tests    | Vitest (database and API), Playwright visual QA              |
| Theme    | Light / dark / system via CSS tokens                         |
| Language | English, Tagalog, Hiligaynon                                 |
| AI       | Server-side provider proxy; encrypted keys optional          |

## Data model

Every operational row belongs to an **organization**. A user can hold a different role in each organization and switch from the sidebar or More page. Stock is a ledger, not a column:

```text
lots ──< movements
  │         │
  └── product
```

`movements.quantity_milli` is signed and append-only. Product and lot stock are views over the sum of
movements. Quantities are integer thousandths (1 kg = 1000); money is integer centavos. No floats.

A receive creates a lot and a positive movement. Issue, waste and adjust consume a lot. Waste and adjust
require a reason. Corrections are compensating movements, never edits.

## Offline behaviour

- The app shell, catalog, dashboard and suppliers are cached in IndexedDB.
- Movement mutations are written to a persistent outbox and replayed with an idempotency key.
- The UI distinguishes queued, synced and conflict states.
- The server is the stock authority; a cached quantity is never treated as truth.
- `public/sw.js` caches static assets and serves `/offline` when a page is unavailable.

## Scripts

| Command              | What it does                                       |
| -------------------- | -------------------------------------------------- |
| `pnpm setup`         | Write `apps/web/.env.local` with generated secrets |
| `pnpm dev`           | Run the web app on port 3100                       |
| `pnpm build`         | Production build                                   |
| `pnpm typecheck`     | TypeScript across all packages                     |
| `pnpm test`          | Vitest across all packages (needs a test DB)       |
| `pnpm db:test:setup` | Apply the auth stub + schema to a test database    |
| `pnpm lint`          | Biome check                                        |
| `pnpm qa:platform`   | Capture dark/HIL, super-admin and mobile/TL QA     |
| `pnpm qa:screens`    | Capture mobile/desktop screenshots                 |
| `pnpm qa:offline`    | Queue an issue offline and verify one sync         |
| `pnpm qa:pwa`        | Verify the production service worker               |
| `pnpm release:check` | Verify version files and changelog agree           |
| `pnpm check:env`     | Validate the Vercel + Supabase deployment env      |

Postgres replaced SQLite in the Supabase cutover. The old `db:migrate`, `db:seed`, `db:reset` and
`db:backup` commands are retired and were removed: schema changes go to `supabase/migrations/`, and
hosted backups are a Supabase/`pg_dump` concern, not a local file copy.

## Repo map

```text
apps/web            Next.js app, API routes, pages, components
packages/db         Postgres repositories, helpers and DB tests
packages/ui         Design primitives and tokens
supabase/           Postgres schema baseline (migrations/)
.ssot/              Coordination source of truth (see AGENTS.md)
DESIGN.md           Palette, typography, layout, motion rules
PRODUCT.md          Users, jobs, scope, success signals
```

## Branches and versioning

- `main` — release commits only.
- `develop` — integration.
- `ssot` — coordination records and agent journals.
- `feat/*` — one branch per workstream.

No `staging` branch. Version is `0.2.0`; `package.json`, `VERSION`, and `CHANGELOG.md` must agree.
Tags and releases are published by the owner, not by agents.

## Deployment

A hosted path using Vercel (app) and Supabase (Postgres + Auth) is configured but has not been
deployed. The application now requires Supabase Postgres and Auth; SQLite is no longer used.
Configuration and the full checklist live in [`docs/deployment.md`](docs/deployment.md).

- Only `main` (production) and `develop` (preview) are eligible for automatic Git deployments.
  `apps/web/vercel.json` disables every other branch and PR preview; there is no CLI or Actions
  deployment pathway.
- Required environment variables are documented in `.env.example`. `pnpm check:env` fails on
  missing, placeholder or unsafe values and never prints a value. It runs at the start of the
  Vercel build.
- Vercel builds from the monorepo with `pnpm install --frozen-lockfile` and the app's `pnpm build`
  after the env check.
- Production database migrations and `main` promotion are separate owner decisions, not side
  effects of a `develop` deployment.

```powershell
pnpm install --frozen-lockfile
pnpm build
pnpm check:env   # with deployment values loaded; exits non-zero when the contract is unmet
```

## Local-first, offline-capable

The browser keeps a Dexie cache and a persistent outbox, so the stall can keep recording while the
connection drops; the server is always the stock authority. Local development and tests use Postgres
(Supabase or a disposable database) and Supabase Auth. The app no longer uses a SQLite file: use the
Supabase dashboard or `pg_dump` for database backups, and keep `.env.local` out of Git.
