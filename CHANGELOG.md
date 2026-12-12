# Changelog

All notable changes to this project are documented here. The format is based on Keep a Changelog and
this project adheres to Semantic Versioning.

## [Unreleased]

## [0.2.0] - 2026-12-12

### Added

- Light, dark and system themes across the app, charts and tooltips.
- English, Tagalog and Hiligaynon UI with a persisted language switch; product categories and
  dates follow the selected language.
- Multitenancy: organizations, scoped products/suppliers/lots/movements/settings/outbox, and an
  organization switcher for users with more than one membership.
- RBAC with owner, admin, manager, staff and viewer roles; permission defaults plus per-membership
  grant/revoke overrides. API routes and navigation both enforce permissions.
- Member management: invite by username and PIN, change roles, revoke access, and protect the last
  owner.
- Super-admin portal at `/superadmin`: organization overview, suspend/activate/archive, create
  organizations and users, platform AI providers, and the audit trail.
- AI assistant at `/assistant`, grounded in the current organization's ledger. Provider/model/base
  URL/API key are configurable per organization or platform-wide.
- Encrypted provider keys (AES-256-GCM) with a last-four hint; plaintext keys never reach the browser.
- Deterministic local assistant answers for stock, reorder, expiry, waste and value when no provider
  key is configured or every provider fails.
- Providers: OpenAI, OpenAI-compatible (DeepSeek, Groq, OpenRouter, local gateways), Google Gemini,
  Anthropic and OpenCode Go.
- Two demo organizations and five demo accounts (owner, manager, staff, viewer, super admin).
- Audit entries for login, organization switching, movements, settings, membership, AI provider and
  platform operations.
- Tenant-scoped offline catalog cache and outbox; queued movements keep their organization.

### Changed

- Login accepts a username/email plus PIN; PIN-only login still works when it is unique.
- API sessions carry the active organization and are revalidated against the database on every
  request, so suspension and role changes take effect without waiting for the cookie to expire.
- Product SKUs and barcodes are unique per organization instead of globally.
- `main` stays release-only; `develop` carries this integration.

### Security

- AI keys are encrypted at rest with `AI_SECRET_KEY` (or `APP_SECRET` as the local fallback).
- Platform authority is a separate grant (`platform_admins`); an organization owner cannot promote
  themselves into the super-admin console.
- Per-tenant API scoping fails closed: a missing organization or permission returns `401`/`403`,
  never an unscoped query.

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
