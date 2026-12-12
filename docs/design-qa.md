# Design QA — v0.1.0

Run after integration, against the seeded database and a production build (or dev if build is blocked).

## Screens to capture

| Screen         | Mobile 390–500px                 | Desktop 1440px                 |
| -------------- | -------------------------------- | ------------------------------ |
| Login          | form fits, no horizontal scroll  | split panel, display type      |
| Dashboard      | KPIs stack 2×2, bottom nav fixed | sidebar, 4 KPI columns         |
| Inventory      | one-column rows, filters wrap    | table-like rows, sticky header |
| Product detail | lots then movements              | two-column ledger              |
| Receive        | sticky action above bottom nav   | comfortable form width         |
| Waste/adjust   | sheet, reason required           | side panel or dialog           |
| Movements      | cards/rows, filters              | table with mono amounts        |
| Reports        | stacked sections                 | charts/bars and tables         |
| Settings       | full-width fields                | grouped sections               |

## Checks

- [ ] No horizontal scroll at 390px.
- [ ] Bottom nav does not cover the last row; `padding-bottom` includes safe area.
- [ ] All tap targets ≥ 44px.
- [ ] Text contrast ≥ 4.5:1 on paper and on leaf.
- [ ] Focus ring visible on every interactive element.
- [ ] No purple/blue gradient, no glass card, no tile-grid hero.
- [ ] Numbers use the mono face and tabular figures.
- [ ] Empty states explain the next action.
- [ ] Errors are specific and actionable.
- [ ] `prefers-reduced-motion` removes transforms/counters.
- [ ] Offline banner/queued count is visible but not alarming.
- [ ] Reload while offline shows cached dashboard and queued movements.
- [ ] Sync clears the queue and shows a synced state.
- [ ] PWA manifest icons load; install prompt appears where supported.

## Evidence

Store screenshots under `docs/qa/` with the date and viewport in the filename. Do not claim a check
passed unless the screenshot or command output exists.

## v0.2.0 platform checks

- [x] Dark theme dashboard, assistant, AI settings, members and More at 1440x1000.
- [x] Hiligaynon shell, KPI labels, categories, roles and assistant answer.
- [x] Light super-admin overview, organizations, users, AI and audit at 1440x1000.
- [x] Mobile Tagalog dashboard, assistant and More at 390x844.
- [x] Theme toggle sets `data-theme` and survives reload via `vis_theme`.
- [x] Language switch sets `<html lang>` and survives logout/login via `vis_locale`.
- [x] Viewer navigation hides create/receive actions; API returns 403.
- [x] Super-admin sidebar hides empty tenant sections; platform-only bottom nav shows Super admin.
- [x] No console errors in the headless QA run (favicon 404 fixed with metadata icons).
- [x] Desktop sidebar focus ring uses celery on the dark surface (contrast >= 3:1).
- [x] Mobile header has no horizontal overflow at 390px; assistant composer clears the bottom nav.
- [x] Assistant transcript is an aria-live log; thinking and notices use status semantics.
- [x] Member permission editor expands, grants/revokes/resets, and blocks the last owner losing manage_members.
- [x] Settings includes self-service PIN change and an organization audit link.

Evidence: `docs/qa/dark-hil-*`, `docs/qa/platform-*`, `docs/qa/mobile-tl-*`; run `pnpm qa:platform`.

## Issue #20 accessibility pass

- [x] Body text is 16px; KPI labels are 12px; KPI hints are 14px; section titles are 22px.
- [x] Dashboard KPI label contrast is 9.15:1 in light and 9.93:1 in dark; hints match.
- [x] The dashboard is one flush ledger board: 2px ink rules, measured 0px gaps between KPI cells,
      KPI/section boundary, and section columns.
- [x] Light carrot is `#B54724` (4.77:1 on paper); muted text is strengthened in both themes.
- [x] 1440x1000 light/dark, 1883x930 dark, and 390x844 light/dark have no horizontal scroll and zero
      console errors.
- [x] Sidebar and bottom-nav labels remain readable without clipping at the tested widths.

Evidence: `docs/qa/a11y-dashboard-*`; run `pnpm qa:accessibility`.
