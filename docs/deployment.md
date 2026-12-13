# Deployment — Vercel + Supabase

Status: **configuration prepared and statically verified; nothing has been deployed.**
The application still reads SQLite until the Supabase repository/auth refactor lands, so a hosted
deployment is not useful yet. This document describes the target path and the checks that must pass
first.

## Topology

| Piece    | Choice                                                                 |
| -------- | ---------------------------------------------------------------------- |
| App      | Next.js 16 (`apps/web`) on Vercel                                      |
| Database | Supabase Postgres, RLS on every public table                           |
| Auth     | Supabase Auth (email + password); legacy PIN login is transitional     |
| Offline  | Dexie cache + outbox stays in the browser                              |
| Deploys  | One Vercel project, GitHub integration only; no CLI/API deploy pathway |

The Vercel project **Root Directory must be `apps/web`**. `apps/web/vercel.json` is only read when
that is the project root.

## Branch deployment policy

Only `main` and `develop` may deploy:

- `main` → Production.
- `develop` → Preview (Vercel's Preview environment).
- Every other branch, including pull-request previews, is disabled.

`apps/web/vercel.json` implements this with Vercel's minimatch branch map:

```json
{
  "git": {
    "deploymentEnabled": {
      "*": false,
      "**": false,
      "main": true,
      "develop": true
    }
  }
}
```

Vercel's rule is that a branch matching any `true` rule deploys, even if it also matches a `false`
rule; an unspecified branch defaults to `true`. The two default-deny patterns cover both plain and
slash-containing branch names, so `main` and `develop` are the only survivors.

There is no `staging` branch and no second deployment pathway:

- No deploy hook, GitHub Actions deployment, or `vercel deploy` command is configured.
- `.github/workflows/ci.yml` only lints, type-checks, tests and builds.
- Integrator pushes to `develop` are the one automatic deployment. Do not add a manual deployment
  for the same change.

> **Important:** Vercel evaluates the project configuration from the commit being deployed. A
> branch that does not contain `apps/web/vercel.json` is not covered by the allowlist. Land this
> configuration on `develop` (and `main`) before connecting the project, then rebase or merge the
> existing `feat/*` branches. Do not push stale branches to a connected project until they contain
> the file.

## Vercel project setup (dashboard — owner)

1. Import the GitHub repository as one project.
2. Set **Root Directory** to `apps/web`.
3. Leave **Include files outside the root directory in the Build Step** enabled. The build command
   runs `../../scripts/check-env.mjs`.
4. Framework preset: Next.js (auto-detected); Node.js 24 (the repo requires `>=24.0.0`).
5. Production branch: `main`.
6. Install and build commands come from `apps/web/vercel.json`; do not also override them in the
   dashboard.
7. Add the environment variables below for **Production** and **Preview**.
8. Do not add deploy hooks, a CLI deployment, or a GitHub Actions deploy workflow.

`develop` builds in the Preview environment, so every server variable must exist in both Production
and Preview. A missing Preview value fails the build early instead of producing a broken deployment.

## Environment variables

Set values in the Vercel dashboard (or the owner's secret store), never in the repository.

| Variable                        | Visibility | Required    | Notes                                                         |
| ------------------------------- | ---------- | ----------- | ------------------------------------------------------------- |
| `NEXT_PUBLIC_SUPABASE_URL`      | public     | yes         | `https://<project-ref>.supabase.co`                           |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | public     | yes         | Anon/publishable key; access is constrained by RLS            |
| `SUPABASE_SERVICE_ROLE_KEY`     | server     | yes         | Secret; bypasses RLS — server only                            |
| `SUPABASE_DB_URL`               | server     | yes         | Secret; Supabase pooler connection string with TLS            |
| `APP_SECRET`                    | server     | yes         | Secret; at least 32 characters, not a placeholder             |
| `AI_SECRET_KEY`                 | server     | recommended | Secret; at least 32 characters; falls back to `APP_SECRET`    |
| `NEXT_PUBLIC_APP_NAME`          | public     | yes         | Display name, 80 characters or fewer                          |
| `NEXT_PUBLIC_DEMO_MODE`         | public     | yes         | Must be exactly `false` in production                         |
| `NEXT_PUBLIC_SITE_URL`          | public     | recommended | Canonical public `https://` origin for metadata/welcome links |

Rules:

- Use Vercel's **Config** type for `NEXT_PUBLIC_*` values and **Secret** for server-only values.
- Never prefix `SUPABASE_SERVICE_ROLE_KEY`, `SUPABASE_DB_URL`, `APP_SECRET` or `AI_SECRET_KEY` with
  `NEXT_PUBLIC_`. Those names are bundled into browser JavaScript.
- `SUPABASE_DB_URL` is the Supabase **pooler** URL (Connect panel). Prefer the transaction pooler on
  port 6543 for serverless functions and keep `sslmode=require`. Do not use the direct database host
  in a serverless deployment.
- `DATABASE_PATH`, `APP_PIN` and `SUPERADMIN_PIN` are local/legacy settings. Do not add them to the
  hosted project; the check warns if they are present.
- Changing a Vercel environment variable requires a new deployment to take effect.
- The local `apps/web/.env.local` is gitignored and must stay that way.

## Environment gate

`scripts/check-env.mjs` runs as the first part of the Vercel build command and fails the build when
the production contract is not satisfied. It reads `process.env` only, never opens `.env` files, and
never prints a value.

```powershell
pnpm check:env
node scripts/check-env.mjs --help
```

It validates:

- presence of every required variable and minimum lengths for keys and secrets;
- `https://` Supabase URL and `NEXT_PUBLIC_SITE_URL`, non-localhost hosts;
- a `postgres://` / `postgresql://` `SUPABASE_DB_URL` with credentials and a TLS warning;
- rejection of known development placeholders (`dev-only-change-this-secret`, `change-me`,
  `your-project`, `example.com`, angle-bracket values, and similar);
- anon and service-role keys are different, use the expected role when the key is JWT-shaped, and
  never use a secret key in the public slot;
- `NEXT_PUBLIC_DEMO_MODE=false` in production;
- no server-only value under a `NEXT_PUBLIC_` name;
- warnings for missing `AI_SECRET_KEY`, missing `NEXT_PUBLIC_SITE_URL`, legacy PIN/SQLite settings,
  and a missing `sslmode=require`.

To run it locally against deployment values, load them into the shell first or pull them with the
Vercel CLI into a gitignored file. Do not paste values into logs, issues or chat.

## Build and install (pnpm + Turbo)

| Step    | Command (from the stated directory)                                                                   |
| ------- | ----------------------------------------------------------------------------------------------------- |
| Install | `pnpm install --frozen-lockfile` at the workspace (`apps/web` is fine; pnpm finds the workspace root) |
| Build   | `node ../../scripts/check-env.mjs && pnpm build` from `apps/web`                                      |
| Local   | `pnpm build` (Turbo) or `pnpm turbo build --filter=@vis/web...`                                       |
| Gate    | `pnpm check` (lint, typecheck, test, release check)                                                   |

Versions come from the root `package.json`: pnpm `10.33.3`, Node.js `>=24.0.0`.

`apps/web/next.config.ts` keeps the workspace packages transpiled, externalizes `pg` (Next.js
already does this by default), and excludes local SQLite files from output tracing. `data/*.db` is
gitignored, so no database file can be shipped from a clean checkout.

## Supabase migration

The schema baseline is `supabase/migrations/0001_initial.sql`; the verified development result is in
[`docs/supabase-migration.md`](supabase-migration.md).

- Apply migrations to the **development** Supabase project with the Supabase CLI
  (`supabase link` then `supabase db push`) or the SQL editor, then re-run the row-count and RLS
  checks.
- A production database migration is a separate owner decision. It is not implied by a `main`
  deployment and must not be run as part of a Vercel build.
- In Supabase Auth settings, set the Site URL to the production origin and add redirect URLs for the
  `develop` preview and production domains.
- Rotate the pooler password that was exposed during migration work before sharing any hosted URL.

## First deployment sequence (after the refactor is verified)

1. Integrator merges this configuration into `develop`; confirm `origin/develop` contains
   `apps/web/vercel.json`.
2. Owner imports the repository into Vercel with Root Directory `apps/web` and adds the environment
   variables to Production and Preview.
3. The `develop` push creates one Preview deployment. The env gate runs before `next build`.
4. Run the smoke checklist below against the Preview URL.
5. Promote to `main` only with an explicit owner instruction; production database migration remains
   a separate decision.

## Smoke checklist

- `/login` loads; Supabase email/password login succeeds for an owner account.
- A non-member/trial account sees only its organization (RLS), not another tenant's data.
- Receive, issue, waste and adjust post to Postgres; the stock projection matches the ledger.
- Idempotency: replaying an offline outbox item does not double-post.
- Offline queue survives reload and syncs once when back online.
- Service worker serves `/offline`; mobile 390px and desktop 1440px layouts are intact.
- No secret appears in browser bundles or network responses.
- The Vercel deployment list contains only `develop` and `main` entries. Push a scratch branch that
  contains this config and confirm no deployment is created.

## Rollback

Prefer fixing forward through `develop` and letting the Git integration deploy. A Vercel rollback is
production-impacting and needs explicit owner authorization. Never force-push `develop` or `main`.

## Remaining dashboard actions and risks

- **Not linked yet:** the repository contains no Vercel project metadata or `.vercel` directory, and
  defines no deploy hook. Project creation/linking, Root Directory, environment variables and
  Supabase Auth URLs are owner dashboard actions.
- **Branch coverage:** existing `feat/*` branches do not contain `apps/web/vercel.json`; rebase or
  merge them before pushing to a connected project.
- **Refactor dependency:** the app still uses SQLite and PIN sessions. Deploy only after the
  Supabase data/auth path passes local verification.
- **Environment scope:** missing Preview values fail `develop` builds by design.
- **Build setting:** the dashboard must allow files outside the Root Directory, or the env-check
  path (`../../scripts/check-env.mjs`) is inaccessible.
- **Branch protection:** required reviews/checks on `main` and `develop` were not inspected by this
  workstream.
- **Verification limits:** no install, build, deployment or `vercel` command was run. The Vercel
  schema, Next.js option names and configuration shape were checked against the official docs and
  the published Vercel JSON schema.
