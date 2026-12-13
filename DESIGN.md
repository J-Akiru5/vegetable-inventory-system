# Design system

## Direction: market ledger

The interface should feel like a well-kept paper ledger from a good market stall: warm paper, deep green ink, a lime mark that behaves like a produce sticker, and numbers set in a mono face so they line up. It is an **Operate** surface, so precision and scanability beat expression. The character comes from type, rhythm, and a few deliberate details, not from gradients, glass, or floating cards.

**Anti-slop rules**

- No purple/blue SaaS gradients, no glassmorphism, no giant rounded tile grids.
- No centered marketing hero inside the app. The first viewport is the work.
- No emoji as iconography. Use Lucide at 16–20px, 1.6 stroke.
- No card for every row. Use ruled sections, hairline dividers, and a single surface. The dashboard may
  use one flush ledger board: a shared 2px ink rule with zero gaps between its KPI and section cells.
- No animation that delays a task. Motion confirms state; it does not perform.
- No placeholders like "Lorem ipsum". Empty states say what to do next.

## Palette

| Token            | Hex       | Use                               |
| ---------------- | --------- | --------------------------------- |
| `--ink`          | `#14201A` | Primary text, dark sidebar        |
| `--ink-soft`     | `#33443A` | Secondary text on paper           |
| `--paper`        | `#F4F1E6` | App background                    |
| `--paper-raised` | `#FFFDF7` | Inputs, sheets, raised rows       |
| `--line`         | `#D9D2BE` | Hairlines and borders             |
| `--leaf`         | `#2F5D3A` | Primary action, active navigation |
| `--leaf-deep`    | `#1D3B2A` | Sidebar, headings                 |
| `--celery`       | `#C7E36B` | Positive stock, highlight mark    |
| `--carrot`       | `#B54724` | Low stock, destructive-adjacent   |
| `--beet`         | `#8C3B57` | Expired / waste severity          |
| `--sky`          | `#BFD8D2` | Informational tint                |
| `--muted`        | `#4E594F` | Metadata, labels                  |

Use the palette in proportion: 70% paper/ink, 20% leaf, 10% celery/carrot/beet. The accent is celery, not a gradient.

### Dark theme

`data-theme="dark"` swaps the same tokens rather than introducing a second design:

| Token            | Dark value | Use                        |
| ---------------- | ---------- | -------------------------- |
| `--ink`          | `#E7EFE8`  | Primary text               |
| `--ink-soft`     | `#B4C3B7`  | Secondary text             |
| `--paper`        | `#0F1712`  | App background             |
| `--paper-raised` | `#16211A`  | Inputs, sheets, rows       |
| `--line`         | `#2A3A2F`  | Hairlines                  |
| `--leaf`         | `#8FD694`  | Primary action, active nav |
| `--leaf-deep`    | `#0A110D`  | Sidebar                    |
| `--celery`       | `#C7E36B`  | Positive mark              |
| `--carrot`       | `#F08A5D`  | Low stock                  |
| `--beet`         | `#E07A9A`  | Waste / expiry             |
| `--sky`          | `#8FC7BD`  | Informational              |
| `--muted`        | `#9AA99D`  | Metadata                   |

Semantic extras: `--on-dark` (cream text on the sidebar in both themes), `--btn-primary-text` (cream in
light, near-black in dark) and `--btn-primary-hover`. Charts and tooltips use the same CSS variables, so a
theme switch repaints Recharts without a second chart configuration.

## Typography

- Display + UI: **Inter** (400/500/600/700), used for page titles, body, labels and navigation.
- Data: **IBM Plex Mono** (400/500), used for quantities, money, dates, SKUs, and table numbers.
- Headings use Inter with tight tracking and weight, not a second display family.
- Body measure: 62-72 characters. Body is 16px; UI text is 13-17px; metadata is never below 12px.
  Page titles use `clamp(28px, 4vw, 42px)`.

## Layout

### Desktop (>= 1024px)

- Fixed left sidebar, 264px, deep green, with wordmark, primary nav, sync state, and a "Receive stock" button.
- Content area on paper, max 1280px, 32–48px gutters.
- A slim top bar inside the content: breadcrumb/title context on the left, search and account/sync on the right.
- Lists are table-like rows, not cards. Detail pages use a two-column ledger: facts on the left, lots/movements on the right.

### Mobile (< 1024px)

The phone is the primary device. Compact widths use a Material 3-style shell while keeping the
ledger's paper/ink/leaf palette; desktop keeps the editorial sidebar layout untouched.

- No sidebar. A Material 3 small top app bar shows the screen title, active organization, and 48px
  language, theme and account actions. It gains tonal elevation on scroll.
- **Navigation bar**, fixed, 3-5 destinations: Home, Stock, Assistant, More, plus Super admin for
  platform sessions. Active destination uses a 64x32 tonal indicator pill and a filled icon.
  Safe-area padding and 48px targets are mandatory.
- **One extended Receive FAB** on dashboard and inventory for users with `record_movements`; the
  assistant FAB yields that slot. Never stack FABs.
- Inventory filters and sort open in a bottom sheet on phones; desktop keeps inline controls.
- Sync state uses a dismissible Material snackbar, not a permanent banner.
- Route changes use a short fade-through; `prefers-reduced-motion` makes it instant.
- Phones/PWA default to **Hiligaynon**; desktop defaults to **English**. A saved `vis_locale`
  choice wins everywhere. The switcher is always reachable from the app bar or More.
- Forms are full-screen sheets. Primary action is sticky above the bottom nav.
- Tables become definition rows; never force horizontal scrolling for core data.

## Components

- Buttons: 40px min height, 8px radius, 1px border, no shadow. Primary = leaf filled; secondary = paper with line; destructive = beet text on paper.
- Inputs: 44px min height, paper-raised, 1px line, 8px radius, mono for numeric fields.
- Badges: small caps, 12px, 6px radius, tinted background at 12% opacity, not pills.
- Ledger board: one outer 2px `--ink` rule; flush KPI/section cells share 2px internal rules; no gaps,
  no shadow. The rule is black in light mode and white in dark mode.
- Stock bar: 4px tall, track `--line`, fill leaf; turns carrot below reorder, beet at zero.
- Sheets: bottom sheet on mobile, right-side panel on desktop, 16px radius max.
- Tables: 44px rows, hairline dividers, numeric columns right-aligned in mono.

## Motion (GSAP)

- Default ease `power2.out`, 180–420ms. No bounce, no elastic, no infinite loops.
- Page enter: title and first content block fade/translate 8px, 260ms.
- List rows: stagger 0.03s, max 12 rows; the rest appear instantly.
- KPI numbers: count up 500ms, once per mount, with `snap` to integer centavos/units.
- Bottom nav active indicator: 160ms tonal scale/opacity; the Material indicator pill is static.
- Sheets: 220ms translate + fade; backdrop 160ms.
- Respect `prefers-reduced-motion`: skip transforms and counters, keep state changes instant.
- Animate transforms/opacity only. Never animate width/height/top/left in a list.

## Theme and language controls

- Theme: light, dark, system. A compact icon button in the header/sidebar toggles light/dark; Settings shows all
  three. The choice is stored in `vis_theme` and resolved before paint by a small inline script.
- Language: English, Tagalog, Hiligaynon. A compact select lives in the sidebar, the login header and Settings.
  The choice is stored in `vis_locale` and sets `<html lang>` (`fil` for Tagalog).
- Translation is an overlay: a missing Tagalog or Hiligaynon key falls back to English, never to a key name.
- User-entered product names, SKUs and notes are data and are never translated. Known seed categories are mapped to
  translated labels for display; unknown categories render exactly as entered.
- Numbers stay integer math. Money uses the store currency symbol; dates and relative time use the selected
  language. Unit labels use piraso/bigkis (Tagalog) and piraso/bugkos (Hiligaynon) where appropriate.

## Charts

- Recharts uses CSS variables: received `--leaf`, issued `--ink-soft`, waste `--beet`, adjust `--carrot`,
  return `--sky`; grids use `--line`, ticks `--muted`, tooltips `--paper-raised`.
- Never hardcode a hex in a chart; that is how dark mode breaks. The movement chart and reports trend must be
  checked in both themes.

## Voice

Short, plain, specific. "2.4 kg left" not "Inventory level low". "Spoiled — trim" not "Adjustment reason". Errors say what happened and what to do next.
