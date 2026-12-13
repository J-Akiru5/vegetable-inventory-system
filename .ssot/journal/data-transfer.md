# Data transfer journal

## 2026-12-13 — CSV import and export slice

**Agent:** data-transfer
**Branch:** `feat/data-transfer`
**Base:** `987e14d`
**Worktree:** `C:\Users\Lenovo\Dev\vegetable-inventory-system-data-transfer`

### Delivered

- **Migration `0003_imports.sql`** — `import_jobs` and `import_job_errors`, org-scoped RLS (select for
  owner/admin/manager, platform admin), server-only writes, partial unique `(org_id, idempotency_key)`,
  counts/status/created_by/timestamps. Re-runnable and applied cleanly from scratch on a disposable Postgres.
- **Import engine (`packages/db/src/data-transfer.ts`)** — versioned contract for products, suppliers,
  opening_stock and movements; header/version validation; integer-only parsing (plain integers are milli/
  centavos, decimals are whole units); duplicate detection by SKU, supplier name, lot key, movement
  idempotency key and file SHA-256; ledger simulation per lot in occurred-at order with a running balance;
  opening stock becomes a receive movement with reason `Opening balance` and reference `IMPORT-<job>`;
  transactional apply with job idempotency and stored results.
- **CSV/XLSX/JSON export** — products, suppliers, movements, inventory snapshot; UTF-8 BOM, RFC 4180
  quoting, formula neutralisation, exact integers, org/date filename, stream-friendly buffers; ExcelJS
  workbook with numeric cells, frozen header, widths and `_meta`; JSON backup with schema/counts/org/
  checksum and secret exclusions.
- **Routes** — `/api/imports/preview`, `/apply`, `/[id]`, `/templates/[kind]`,
  `/api/exports/[entity]`, `/api/exports/backup` with the required permissions.
- **UI** — `/settings/data`: kind selector, template download, file picker, preview counts/issues, explicit
  apply, result summary, CSV/XLSX export links and JSON backup. English fallbacks; no i18n dictionary edits.

### Checks run

- `pnpm --filter @vis/web typecheck` — **passes**.
- `pnpm --filter @vis/db typecheck` — **passes**.
- `pnpm --filter @vis/web test` — **118/118 pass** (12 files), including 28 pure CSV/planning/XLSX tests
  and 11 import/export route tests against the disposable Postgres on `127.0.0.1:5433`.
- `pnpm --filter @vis/db test` — **33/33 pass**.
- `pnpm --filter @vis/web build` — **passes** (Next 16.5.1/Turbopack).
- Impeccable detector on the new UI (`detect --json --changed` from `apps/web`) — **`[]`**, no findings.
- Biome on the owned paths — clean. Repo-wide `pnpm lint` still fails on the pre-existing
  `docs/documents-brief.md` formatting error, not on this branch's files.
- Test harness: both Vitest configs now use `maxWorkers: 1` because Vitest 5 no longer honours
  `fileParallelism`; the shared disposable database was otherwise truncated by a parallel file mid-test.

### Deferred / notes

- 10 MB body through a Vercel function is above the 4.5 MB default; direct-to-Storage upload and >20k
  chunked/resumable jobs remain the production path. Attachments/Storage, OCR and PDF documents are out of
  scope for this slice.
- Historical backdating is validated against the current lot balance, matching the database trigger, not a
  full time-travel replay.
- The Settings index has no link to `/settings/data` yet (shell/nav is owned elsewhere). Suggested link:
  `<Link href="/settings/data">Data</Link>` in the settings page.
- No visual browser QA was run because this worktree has no Supabase environment/session; responsive
  classes follow the existing shell and the build/typecheck are green.
