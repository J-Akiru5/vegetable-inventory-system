# documents-core agent journal

## 2026-12-13 23:15 — documents-core

- **Task:** internal operational slips (documents core first slice)
- **Branch:** `feat/documents-core`
- **Worktree:** `C:\Users\Lenovo\Dev\vegetable-inventory-system-documents-core`
- **Commit:** `79555ad` (implementation)

### Done

- **Schema (`supabase/migrations/0002_documents.sql`)**
  - `org_document_profiles`, `document_series`, `documents`, `document_lines`, `document_events`.
  - One series per org/type, lazy-created, 6-digit padding, never reset. The counter is advanced with `FOR UPDATE` inside the same transaction that inserts the document.
  - Partial unique `(org_id, series_id, document_number)` plus one active document per movement.
  - Frozen `snapshot_json` + SHA-256 `content_hash`; lines link to `movement_id`.
  - Immutability trigger allows only void/reprint bookkeeping. Void documents are frozen; only `reprint_count` may change. Lines and events are append-only.
  - RLS read-only for org members (series limited to owner/admin/manager); platform admins may read. Explicit `revoke insert/update/delete` for `authenticated` so a 0001 re-run cannot re-grant writes.
- **Repository (`packages/db/src/documents.ts`)**
  - `issueDocument`, `listDocumentsPage`, `getDocument`, `voidDocument`, `reprintDocument`, `recordDocumentPrinted`, `getDocumentProfile`.
  - Pure helpers: movement→type mapping, `GRN-YYYY-NNNNNN` formatting (Manila year), integer line totals, canonical snapshot hash.
  - Snapshot includes org/display name/address, type label, number, issued/occurred time, movement fields, product name/SKU/unit, lot/expiry, quantity, unit cost, total, reason/note/reference, created_by and the internal-only disclaimer.
- **API**
  - `GET/POST /api/documents`, `GET /api/documents/[id]`, `POST /api/documents/[id]/void`, `POST /api/documents/[id]/reprint`, `POST /api/documents/[id]/print` (audit-only), `GET /api/documents/[id]/pdf`.
  - Permissions: `view_movements` for reads/PDF, `record_movements` for issue/reprint/print log, owner/admin/manager plus `record_movements` for void. Reuses `requireAuth` and the shared error envelope. Org scoping is in every query.
- **Print and PDF**
  - `/documents/[id]/print?format=a4|80mm` renders only the frozen snapshot outside the app shell, requires a session, uses one injected `@page` rule per format, 72 mm content on 80 mm, 9–10 pt mono body, black on white, no gray fills, page numbers, deterministic page splitting, `REPRINT · COPY n` and `VOID` marks.
  - `/api/documents/[id]/pdf` uses pdf-lib + standard fonts from the stored snapshot; no Chromium/Puppeteer. Filename is the exact document number. Peso sign is rendered as `PHP ` because WinAnsi cannot encode `₱`.
  - Print toolbar uses `window.print()` and links to the PDF; the Print click also writes a `printed` event.
- **UI**
  - `/documents` list with type, number, date, product, total, status, print and PDF links.
  - `/documents/[id]` detail with lines, audit trail, content hash, print/PDF, reprint and void (role-gated).
  - Movements list has a permission-gated “Print slip” action that issues and opens the preview.
- **Tests**
  - `apps/web/tests/documents.test.ts`: type mapping, number formatting/Manila boundary, integer totals/rounding, canonical hash stability, legend, pagination, copy labels, URLs, PDF smoke tests.
  - `apps/web/tests/documents-api.test.ts`: issue/idempotent replay, one series per type, permissions, list filters/pagination, tenant scoping, void + reissue, reprint/print/PDF, immutability triggers, read-only RLS/grants, concurrent numbering.

### Checks run

- `pnpm --filter @vis/db typecheck` — pass.
- `pnpm --filter @vis/web typecheck` — pass.
- `pnpm --filter @vis/db test` — pass, 5 files / 33 tests.
- `pnpm --filter @vis/web test` — pass, 10 files / 117 tests.
- `pnpm --filter @vis/web build` — pass; new routes render dynamically.
- Impeccable detector (`detect --json --changed` from `apps/web`) — `[]`.
- DB/route tests used the disposable local Postgres on `127.0.0.1:5433` (`vis_web_test`). The Supabase development project was not touched.

### Deferred

- **Offline number blocks** (`document_number_blocks`, device blocks, sync endpoint). Online issuance is the only path in this slice; nothing renumbers locally. The migration and repository comments say so explicitly.
- **Sales/BIR invoices**: no sales model, no VAT/TIN/ATP/PTU/ACCN fields, no “Invoice” title. The internal-only legend is enforced on every surface.
- **Attachments**, profile settings UI, CSV/import-export integration, and nav placement for `/documents` remain for the parent/next slices.
- The new document routes are outside the frozen v0.1.0 API contract; the orchestrator should record the SSOT decision/amendment.

### Next

- Parent integrates into `develop`, adds nav entries and an org document-profile settings surface if desired, and schedules the offline block allocator as a follow-up.
- No blockers.

## 2026-12-13 23:26 — documents-core (print verification)

- **Check:** rendered the print view in headless Chrome at 1440 px (A4) and 390 px (80 mm) from a temporary unauthenticated preview route, then generated print PDFs with `preferCSSPageSize: true`.
- **Observed:** A4 PDF 1 page at 595.92 × 842.88 pt; 80 mm PDF 1 page at 227.04 × 426 pt (80 × 150 mm). Both layouts show the internal-only legend, supplier/lot/qty/cost/total, signatures and page numbers. No tax fields.
- **Fix:** `8c8f300` keeps the sheets' minimum page height in print and makes the 80 mm body a flex column, so the document number/page footer sits at the page edge instead of immediately after the disclaimer.
- **Cleanup:** the temporary preview route and public-path exception were removed; only the CSS fix was committed.
- **Re-check:** `pnpm --filter @vis/web typecheck` pass; `pnpm --filter @vis/web test` pass (10 files / 117 tests); `pnpm --filter @vis/web build` pass; Impeccable detector `[]`.

