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
