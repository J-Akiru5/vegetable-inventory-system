# Pagination journal

## 2026-12-12 — issue #22, server-side pagination

**Agent:** pagination (`deepseek-v4.1-flash`)
**Branch:** `feat/pagination`
**Worktree:** `C:\Users\Lenovo\Dev\vegetable-inventory-system-pagination`
**Commit:** `b58277a` (implementation, docs and changelog)

### Delivered

- Movements ledger now requests one page at a time, with newest-first ordering
  (`occurred_at DESC, created_at DESC, id DESC`), type/period filters kept in the URL, page state in
  the URL, and a reusable Previous/Next control.
- Inventory now paginates on the server. Search runs with a 250 ms debounce, category/status filters
  stay in the URL, filters reset to page 1, and category options plus filtered stock value come from
  the server. The offline catalog remains complete and is used only as an explicit offline/error
  fallback.
- Organization audit (`/settings/audit`) paginates with total/page controls.
- Super-admin users paginates; the attach-existing picker explicitly requests the complete directory
  (`all=1`). Super-admin audit uses a new paginated `/api/platform/audit` route instead of the fixed
  12-row overview summary.
- Receive and reorder keep complete product data by requesting `/api/products?all=1`; they are
  selectors/worklists, not paginated list views.
- CSV exports export the complete filtered set: inventory uses `all=1`; movements walks server pages
  with `pageSize=100`.

### API contract changes for the orchestrator

Shared pagination object returned beside list rows:

```ts
interface Pagination {
  page: number;
  pageSize: number;
  total: number;
  totalPages: number;
  from: number;
  to: number;
  hasPrevious: boolean;
  hasNext: boolean;
}
```

- `GET /api/movements?page=&pageSize=&type=&productId=&from=&to=`
  → `{ movements, pagination }`. `page` is 1-based; `pageSize` is 25/50/100 (default 25).
  Empty page past the end returns `movements: []` with the real total. `limit` remains as a legacy
  single-window alias (1–500).
- `GET /api/products?q=&category=&status=&page=&pageSize=`
  → `{ products, pagination, categories, filteredValueCentavos }`. `all=1` returns the complete
  filtered active set with `{ products, categories, filteredValueCentavos }` and no pagination.
- `GET /api/org/audit?page=&pageSize=` → `{ entries, pagination }`. `limit` remains a legacy alias
  (1–200).
- `GET /api/platform/users?page=&pageSize=` → `{ users, pagination }`. `all=1` returns the complete
  directory for the attach picker.
- `GET /api/platform/audit?page=&pageSize=` (new, platform admin only) → `{ entries, pagination }`.
- Invalid `page` (not a positive integer) or `pageSize` (not 25/50/100) returns
  `400 invalid_input`.

Ordering: movements `occurred_at DESC, created_at DESC, id DESC`; products
`name COLLATE NOCASE, sku COLLATE NOCASE, id`; organization/platform audit `created_at DESC, id DESC`;
platform users `name COLLATE NOCASE, username COLLATE NOCASE, id`.

### Tests added

- `packages/db/tests/ledger.test.ts`: movement page ordering/tie-stability, totals, page bounds,
  filtered totals, empty results, invalid page sizes; product page ordering, page concatenation,
  filtered totals, categories, empty pages.
- `packages/db/tests/tenant.test.ts`: audit page ordering/pages and org scope; user page totals and
  deterministic page boundaries.
- `apps/web/tests/api/routes.test.ts`: product, movement, organization audit, platform users and
  platform audit pagination; totals, empty pages beyond the end, filter preservation on the movement
  route, `all=1` complete-set modes, and invalid page/pageSize input.

### Checks

- `biome check` passed on all changed TypeScript/TSX files (global Biome, 28 files).
- `node --experimental-strip-types --check` passed for the changed `.ts` files and tests.
- **Not run:** `pnpm typecheck`, `pnpm test`, `pnpm build`, browser/mobile QA. This worktree has no
  `node_modules` and the machine is at RED resource level; no install/build/test was attempted.
  The parent must run typecheck/tests/build and the 390px/1440px browser pass.

### Follow-up for the orchestrator

- Merge the contract additions above into `.ssot/contracts/api.md` and `SSOT.md` (this branch does not
  edit coordination records).
- The movement flow chart now labels its scope as “Current page” because it is computed from the
  current page rows. If a full-period chart is required, add a server-side aggregate endpoint.
