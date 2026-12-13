# Changelog

All notable changes to this project are documented here. The format is based on Keep a Changelog and
this project adheres to Semantic Versioning.

## [Unreleased]

### Added

- CSV import for products, suppliers, opening stock and movements with a full dry-run against the ledger,
  row-level errors, transactional apply, per-job idempotency and an import audit trail. CSV and XLSX
  exports for products, suppliers, movements and the inventory snapshot, plus a checksummed JSON backup,
  under Settings > Data.
- Internal operational documents: numbered goods-received, issue, waste, adjustment and return
  slips generated from movements, with immutable snapshots, COPY/REPRINT marking, void with reason,
  A4 and 80 mm print routes, server PDFs, audit events and org-scoped RLS.
- `pnpm qa:accessibility` captures the dashboard in light, dark, wide and mobile viewports and reports
  computed contrast, type sizes, card gaps and horizontal overflow.
- Server-side pagination for the movements ledger, inventory, organization audit, platform users and
  the platform audit trail, with bounded page sizes (25/50/100), total counts, URL-backed page state
  and one accessible Previous/Next control.
- Global assistant dock: a floating bubble with a desktop right-side panel and a mobile sheet, sharing
  conversation state with `/assistant`. Provider replies may include whitelisted navigate/point-at actions;
  the client highlights the target control and never executes arbitrary URLs, selectors or JavaScript.
- Public `/welcome` advertisement page with product screenshots, truthful local-first copy, metadata/Open
  Graph tags, and a CTA to `/login`. Signed-out `/` redirects there; protected routes still require a session.

### Changed

- Larger, more legible type scale: 16px body, 13-17px UI text, and a 12px metadata floor. Dashboard KPI
  values scale with the viewport.
- The dashboard KPI cells and section groups now form one flush ledger board with a shared 2px ink rule
  (black in light mode, white in dark mode) and zero gaps between cards.
- List APIs now return a `pagination` object beside the existing rows. Selectors and worklists that
  need the complete active set (receive, reorder, platform attach) request `all=1`; the movements
  `limit` query remains for legacy export callers.
- The login page links back to the public product page; signed-out `/` now lands on `/welcome` instead
  of the login form.

### Fixed

- Light-theme low-stock carrot now meets AA at 4.77:1; light and dark muted text and sidebar metadata
  were strengthened. Focus and chart labels remain theme-aware.

## [0.2.0] - 2026-12-12

### Added

- Light, dark and system themes across the app, charts and tooltips.
- English, Tagalog and Hiligaynon UI with a persisted language switch; product categories and
  dates follow the selected language. Generic transport, session and permission errors follow the
  active language; specific server reasons are kept.
- The browser theme-color metadata is resolved before paint, so the mobile status bar matches dark mode.
- Multitenancy: organizations, scoped products/suppliers/lots/movements/settings/outbox, and an
  organization switcher for users with more than one membership.
- RBAC with owner, admin, manager, staff and viewer roles; permission defaults plus per-membership
  grant/revoke overrides. API routes and navigation both enforce permissions.
- Members screen permission editor: grant, revoke or reset any permission for one member without changing
  their role; the last owner cannot lose `manage_members`.
- Owners/admins can reset a member's PIN; users can change their own PIN from Settings with current-PIN
  verification.
- Member management: invite by username and PIN, change roles, revoke access, and protect the last
  owner.
- Super-admin portal at `/superadmin`: organization overview, suspend/activate/archive, create
  organizations and users, platform AI providers, and the audit trail.
- Super-admin can attach an existing account to another organization and detach it; the last owner cannot be
  detached, and every change is audited.
- AI assistant at `/assistant`, grounded in the current organization's ledger. Provider/model/base
  URL/API key are configurable per organization or platform-wide.
- Encrypted provider keys (AES-256-GCM) with a last-four hint; plaintext keys never reach the browser.
- Deterministic local assistant answers for stock, reorder, expiry, waste and value when no provider
  key is configured or every provider fails.
- Providers: OpenAI, OpenAI-compatible (DeepSeek, Groq, OpenRouter, local gateways), Google Gemini,
  Anthropic and OpenCode Go.
- Two demo organizations and five demo accounts (owner, manager, staff, viewer, super admin).
- Audit entries for login, organization switching, movements, settings, membership, permission overrides,
  AI provider and platform operations.
- Organization audit trail at `/settings/audit` for owners/admins, scoped to the active organization.
- Tenant-scoped offline catalog cache and outbox; queued movements keep their organization.

### Changed

- Login accepts a username/email plus PIN; PIN-only login still works when it is unique.
- API sessions carry the active organization and are revalidated against the database on every
  request, so suspension and role changes take effect without waiting for the cookie to expire.
- Product SKUs and barcodes are unique per organization instead of globally.
- `main` stays release-only; `develop` carries this integration.

### Security

- AI keys are encrypted at rest with `AI_SECRET_KEY` (or a private `APP_SECRET`); the known development
  default is rejected. Provider environment-variable fallback was removed so a tenant cannot read server
  secrets through a provider URL.
- Login throttling: five failures per client/account inside five minutes return `429`; failed attempts are
  audited. Public provider URLs must use HTTPS; cloud metadata hosts are rejected.
- Changing a PIN increments the account's session generation, invalidating every token issued before the
  change; the active session receives a fresh cookie. Tokens issued by earlier builds have no generation
  and are signed out once after this update.
- Demo login buttons are hidden unless `NEXT_PUBLIC_DEMO_MODE=true`.
- Inviting an existing global username/email into a different organization is refused; a revoked member of
  the same organization can be restored with a new PIN.
- Platform authority is a separate grant (`platform_admins`); an organization owner cannot promote
  themselves into the super-admin console.
- Per-tenant API scoping fails closed: a missing organization or permission returns `401`/`403`,
  never an unscoped query.

### Fixed

- v0.1.0 migration now handles the released schema without a `products.barcode` column.
- An `adjust` movement without `direction` is rejected instead of silently decrementing stock.
- Revoked memberships no longer expose organization metadata or count as an authenticated session.
- Member permission overrides can be managed from the UI; the last owner cannot lose `manage_members`.
- Members cannot change their own role from the UI or the API, preventing an accidental self-lockout.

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
