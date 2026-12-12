# Workspace rules — Vegetable Inventory System

These rules apply to every agent and subagent working in this repository.

## 1. Single source of truth (SSOT)

The coordination branch is `ssot`. Its worktree is:

`C:\Users\Lenovo\Dev\vegetable-inventory-system-ssot`

**Before any work:** read `SSOT.md`, `contracts/api.md`, `design/DESIGN.md`, and your task issue from that
worktree. If the worktree is unavailable, read the same paths from `origin/ssot`.

**After any work:** append a dated entry to `.ssot/journal/<agent-name>.md` in **your own feature branch**
(not in the SSOT worktree), commit it with your work, and comment the same summary on your GitHub issue.
The orchestrator merges journals into `ssot` and updates `SSOT.md`.

- Do **not** edit `SSOT.md`, `tasks.md`, or `contracts/*` directly unless you are the orchestrator.
- Do **not** check out `ssot` in a second worktree. Git allows one checkout of a branch.
- Never rewrite SSOT history. Append, don't amend.

## 2. Branches and versioning

| Branch        | Purpose                                                                       |
| ------------- | ----------------------------------------------------------------------------- |
| `main`        | Release commits only. No direct feature work.                                 |
| `develop`     | Integration branch. Agents branch from here and merge back here.              |
| `ssot`        | Coordination records, contracts, task board. Orchestrator-owned.              |
| `feat/<area>` | One branch per workstream (`feat/database`, `feat/backend`, `feat/frontend`). |

No `staging` branch. No environment branches. Version starts at **0.1.0** (`package.json`, `VERSION`,
`CHANGELOG.md` must agree). Only the orchestrator changes the version or prepares a release.

## 3. Ownership

| Area          | Owner            | Files                                                                                                                                                                    |
| ------------- | ---------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Database      | `database` agent | `packages/db/**`, `data/` schema/migrations/seeds, DB tests                                                                                                              |
| Backend       | `backend` agent  | `apps/web/app/api/**`, `apps/web/lib/auth/**`, `apps/web/lib/http/**`, API tests                                                                                         |
| Frontend      | `frontend` agent | `apps/web/app/(app)/**`, `apps/web/app/(auth)/**`, `apps/web/components/**`, `apps/web/lib/offline/**`, `apps/web/lib/client/**`, `apps/web/public/**`, `packages/ui/**` |
| Orchestration | orchestrator     | root configs, `AGENTS.md`, `.ssot/**`, `docs/**`, branch integration, issues, releases                                                                                   |

Shared files (`package.json`, `pnpm-lock.yaml`, `turbo.json`, `apps/web/app/layout.tsx`, `apps/web/globals.css`)
are orchestrator-owned. Request a change through the SSOT journal instead of editing them.

## 4. Local-only

Everything runs on this machine. No Vercel, no Supabase cloud, no deploys, no PRs to `main`. The database is
SQLite at `data/vegetable.db`; the cache is IndexedDB. Do not add a cloud dependency without an SSOT decision.

## 5. Task workflow

1. Read the SSOT and your issue (`gh issue view <n>`).
2. Work only in your worktree. Commit small, coherent commits on your `feat/*` branch.
3. Run `pnpm typecheck` and `pnpm test` (or the scoped equivalent) before saying a task is done.
4. Append your journal entry, comment on the issue, and report the commit ids.
5. The orchestrator merges into `develop`, verifies, and closes the issue.

Every task must be tagged with `area:*`, `type:*`, `priority:*`, and `v0.1.0` labels.

## 6. Definition of done

- The behaviour works against the real local SQLite database, not a mock.
- Typecheck passes. Tests for the changed logic pass.
- Mobile (390px) and desktop (1440px) were checked for UI work.
- No floats for money or quantity. No direct stock mutation outside the ledger.
- Offline path considered: what happens if the network is down?
- SSOT journal updated. Issue commented.

## 7. Subagents

An agent may spawn at most two subagents, and only for read-only exploration, test design, or a self-contained
subtask inside its own worktree. Subagents inherit these rules. They must not push, merge, deploy, or edit
`SSOT.md`. The parent verifies all subagent output.

## 8. Commands

```powershell
pnpm install
pnpm dev                 # http://localhost:3100
pnpm db:migrate
pnpm db:seed
pnpm typecheck
pnpm test
pnpm build
```

Seeded PIN: `2468` (from `.env.example`). Change it in `.env.local`.
