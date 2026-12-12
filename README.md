# Vegetable Inventory

A local-first inventory ledger for a small vegetable stall. Receive crates, record spoilage, issue stock,
and know what is left and what it is worth — even when the connection drops.

**v0.2.0 - local-first - multi-tenant - AI-assisted**

## Quick start

```powershell
pnpm install
pnpm setup         # generate apps/web/.env.local with random APP_SECRET and AI_SECRET_KEY
pnpm db:reset      # create data/vegetable.db and seed it
pnpm dev           # http://localhost:3100
```

### Demo accounts

| Account      | PIN    | Access                                                  |
| ------------ | ------ | ------------------------------------------------------- |
| `admin`      | `2468` | Owner of Jaro Green Stall; admin of Tagum Veggie Corner |
| `manager`    | `7531` | Manager at Jaro; owner at Tagum                         |
| `staff`      | `1357` | Record movements only                                   |
| `viewer`     | `8642` | Read-only                                               |
| `superadmin` | `9999` | Platform console                                        |

PIN-only login works when it is unique. Change `APP_PIN` and `SUPERADMIN_PIN` in `apps/web/.env.local` before entering real stock.
Demo buttons appear on the login screen only when `NEXT_PUBLIC_DEMO_MODE=true`; production builds hide them.
`APP_SECRET` is required and must not be a placeholder; `pnpm setup` generates it once and leaves an existing file untouched.

## What is in the box

| Area     | Stack                                                 |
| -------- | ----------------------------------------------------- |
| App      | Next.js 16 App Router, React 19, TypeScript           |
| Styling  | Tailwind CSS 3, CSS tokens, `packages/ui` primitives  |
| Motion   | GSAP, reduced-motion aware                            |
| Database | SQLite via Node `node:sqlite`, SQL migrations         |
| Offline  | Dexie cache + persistent outbox + service worker      |
| Auth     | Username/PIN, HMAC cookie, tenant + RBAC revalidation |
| Tests    | Vitest (database and API), Playwright visual QA       |
| Theme    | Light / dark / system via CSS tokens                  |
| Language | English, Tagalog, Hiligaynon                          |
| AI       | Server-side provider proxy; encrypted keys optional   |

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

| Command              | What it does                                   |
| -------------------- | ---------------------------------------------- |
| `pnpm dev`           | Run the web app on port 3100                   |
| `pnpm build`         | Production build                               |
| `pnpm typecheck`     | TypeScript across all packages                 |
| `pnpm test`          | Vitest across all packages                     |
| `pnpm db:migrate`    | Apply the schema                               |
| `pnpm db:seed`       | Seed products, suppliers, lots and movements   |
| `pnpm db:reset`      | Delete the local database, migrate and seed    |
| `pnpm db:backup`     | Copy the database into `data/backups/`         |
| `pnpm qa:platform`   | Capture dark/HIL, super-admin and mobile/TL QA |
| `pnpm lint`          | Biome check                                    |
| `pnpm qa:screens`    | Capture mobile/desktop screenshots             |
| `pnpm qa:offline`    | Queue an issue offline and verify one sync     |
| `pnpm qa:pwa`        | Verify the production service worker           |
| `pnpm release:check` | Verify version files and changelog agree       |

## Repo map

```text
apps/web            Next.js app, API routes, pages, components
packages/db         SQLite schema, repositories, seed, DB tests
packages/ui         Design primitives and tokens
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

## Local-only

The ledger, auth, tenant data and offline cache run on this machine: no Vercel, Supabase cloud or analytics.
The optional AI assistant makes an outbound request only to the provider you configure, through the local server;
the browser never receives the key. The database is `data/vegetable.db` and is gitignored. Back it up by copying
the file (or the `data/` folder) while the app is stopped.
