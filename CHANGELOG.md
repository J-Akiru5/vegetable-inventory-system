# Changelog

All notable changes to this project are documented here. The format is based on Keep a Changelog and
this project adheres to Semantic Versioning.

## [Unreleased]

## [0.1.0] - 2026-12-12

### Added

- Local-first monorepo: Next.js 16 App Router, React 19, TypeScript, pnpm, Turborepo.
- SQLite ledger schema with integer thousandths for quantity and centavos for money.
- Append-only stock movements; product and lot stock are projections.
- Products, suppliers, lots, receive, issue, waste, adjust and return flows.
- Product create/edit with a unique barcode; inventory search matches name, SKU or barcode.
- Reorder worklist with suggested refill quantity, latest supplier, estimated cost and CSV export.
- Inventory and movements CSV export.
- Dashboard, inventory, product detail, movements ledger, suppliers, reports and settings.
- Recharts movement activity view: daily movement counts by type plus a ledger-style movement mix.
- PIN login with an HMAC-signed HttpOnly cookie; local-only sessions.
- Offline catalog cache and persistent outbox backed by Dexie, with idempotent replay.
- Installable PWA shell and service worker with an offline fallback.
- GSAP motion for page entry, list stagger, KPI count-up and navigation state.
- Design system: paper/leaf/celery palette, Inter + IBM Plex Mono, desktop sidebar, mobile bottom
  navigation.
- SSOT coordination branch, per-agent journals, GitHub issue board, v0.1.0 version files.
- CI: install, migrate/seed, typecheck, tests, build.
