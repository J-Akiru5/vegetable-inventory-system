# Frontend journal

## 2026-12-12 — app shell, ledger pages, offline/PWA (issues #6, #7, #8)

**Agent:** frontend
**Branch:** `feat/frontend`
**Commits:** `cacf4c1`, `dd17b65`, `44e4f8e`

### Delivered

- **App shell** — fixed 264px deep-green sidebar on desktop (wordmark, grouped nav, sync chip, receive CTA,
  local date, settings), sticky compact top bar and fixed five-item bottom nav on mobile
  (Home, Stock, Receive, Log, More; Receive is a centred tab, not a FAB). Active states use leaf/celery,
  safe-area padding on the bottom nav, and a desktop context/search bar. Lucide icons at 16–20px.
- **Dashboard** — KPI row (inventory value, low stock, expiring, waste 7d) with GSAP count-up, low-stock
  list with stock bars, FEFO expiring lots, recent movements, category value bars. Loading skeletons,
  error panels, onboarding empty state, cached-catalog fallback.
- **Inventory** — search by name/SKU, category and status filters, stock bars and expiry hints. Product
  detail with FEFO lots, movement history, quick actions, and a cached-catalog fallback.
- **Receive** — product, supplier, lot code, quantity, unit cost, expiry, note; string-based integer
  parsing (no floats), client validation, estimated total, offline queueing, success/failure states,
  sticky mobile submit bar.
- **Issue / waste / adjust sheet** — bottom sheet on mobile, right panel on desktop; reason presets,
  FEFO lot selection, stock guard against the last synced stock, server 409 handling, queued outcome.
- **Movements ledger** — type + period filters, signed mono quantities, queued/conflict outbox rows shown
  above the server ledger.
- **Suppliers** — cached list, add form (online only), lot counts.
- **Reports** — 7/30/90-day window; received/issued/wasted totals, waste by reason, value by category,
  movement trend, top waste products.
- **Settings** — store name, currency, expiry window, default low-stock threshold, JSON export, offline
  cache clear, logout, version/offline notes.
- **Offline/PWA** — Dexie schema (`apiCache`, `catalog`, `outbox`, `meta`), stale-while-revalidate
  `useResource` hook, persistent outbox with idempotency keys, sync on mount/`online`/30s interval,
  visible queued/synced/conflict states, outbox surviving reload and syncing exactly once.
  `public/sw.js` (v3) precaches the shell (`/offline`, icons, manifest — verified), uses network-first
  navigation with cached-page/offline fallback, cache-first static assets, and a network-only API path
  so the worker never presents a cached stock number as fresh server truth. Generated `icon.svg`,
  `icon-192.png`, `icon-512.png` (leaf mark on deep green). Service worker registers in production only;
  verified registration, activation and shell precache against `next start`, and the cached shell loaded
  after the server was stopped. `manifest.webmanifest` icons all return 200.

### Checks run

- `pnpm --filter @vis/web typecheck` — **passes** (final tree).
- `pnpm --filter @vis/web build` — **passes** (Next 16.5.1/Turbopack; 13 routes). Build required a local
  `pnpm install --offline --frozen-lockfile` in the worktree because the junctioned `node_modules`
  triggers Turbopack's "Could not find the Next.js package" error; no package files were changed.
- `biome check` on owned paths — clean.
- Browser QA (in-app browser, exact viewport iframes 390×844 and 1440×900): all nine pages render with no
  horizontal overflow; sidebar hidden/visible correctly; five bottom-nav links; KPI grid 2/4 columns;
  product detail one/two columns; bottom-nav active states correct. Console errors: none.
- Lighthouse (dashboard, mobile layout): **accessibility 100, best practices 100, SEO 100**. Fixes made
  after the first run: named progress bars, accessible avatar links, descriptive "More" nav text,
  `text-ink-soft` for small metadata (the `--muted` token is 3.96:1 on paper, below WCAG AA), beet for small
  warning text (carrot is 3.16:1), and sync-chip accessible names.
- Functional flows against a temporary contract-shaped mock API (removed before commit): receive
  (stock 15.8→20.8 kg after 5 kg receive), stock guard (999 kg rejected with "Only 20.8 kg is on record"),
  issue/waste recording and refresh, offline queue (outbox row visible in IndexedDB, survives reload,
  syncs once, stock 7.5→6.5 kg), supplier add, settings save.

### Notes / follow-ups for the orchestrator

- Backend API routes are still on `feat/backend`; all runtime testing used a temporary mock route that
  was deleted before commit (`git status` clean). Integration should re-run the flows against the real
  API, including `/api/sync`.
- Screenshots could not be captured: the in-app browser window is not visible in this session, so the
  screenshot tool refuses. Layout was verified with DOM geometry at exact iframe viewports plus
  Lighthouse instead.
- Shared Tailwind tokens are not edited. Alpha utilities (`bg-paper/10`, `bg-carrot/10`, …) will render
  correctly only after the orchestrator's RGB `<alpha-value>` fix lands on `develop`.
- Accessibility deviation to note in SSOT: small metadata uses `text-ink-soft` rather than `--muted`
  (contrast), and small warning text uses beet while carrot stays on bars/large numbers and icons.
  A darker accessible muted/warning token would let the design tokens be restored.
- `apps/web/app/offline/page.tsx`, root layout/globals, `next.config.ts`, middleware, `app/api/**` were
  not modified.
