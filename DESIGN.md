# Design system

## Direction: market ledger

The interface should feel like a well-kept paper ledger from a good market stall: warm paper, deep green ink, a lime mark that behaves like a produce sticker, and numbers set in a mono face so they line up. It is an **Operate** surface, so precision and scanability beat expression. The character comes from type, rhythm, and a few deliberate details, not from gradients, glass, or floating cards.

**Anti-slop rules**

- No purple/blue SaaS gradients, no glassmorphism, no giant rounded tile grids.
- No centered marketing hero inside the app. The first viewport is the work.
- No emoji as iconography. Use Lucide at 16–20px, 1.6 stroke.
- No card for every row. Use ruled sections, hairline dividers, and a single surface.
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
| `--carrot`       | `#D9653B` | Low stock, destructive-adjacent   |
| `--beet`         | `#8C3B57` | Expired / waste severity          |
| `--sky`          | `#BFD8D2` | Informational tint                |
| `--muted`        | `#6F7A6F` | Metadata, labels                  |

Use the palette in proportion: 70% paper/ink, 20% leaf, 10% celery/carrot/beet. The accent is celery, not a gradient.

## Typography

- Display + UI: **Inter** (400/500/600/700), used for page titles, body, labels and navigation.
- Data: **IBM Plex Mono** (400/500), used for quantities, money, dates, SKUs, and table numbers.
- Headings use Inter with tight tracking and weight, not a second display family.
- Body measure: 62–72 characters. Heading sizes: `clamp(28px, 4vw, 42px)` for page titles; 13–15px UI text.

## Layout

### Desktop (>= 1024px)

- Fixed left sidebar, 264px, deep green, with wordmark, primary nav, sync state, and a "Receive stock" button.
- Content area on paper, max 1280px, 32–48px gutters.
- A slim top bar inside the content: breadcrumb/title context on the left, search and account/sync on the right.
- Lists are table-like rows, not cards. Detail pages use a two-column ledger: facts on the left, lots/movements on the right.

### Mobile (< 1024px)

- No sidebar. A compact top bar with wordmark, sync chip, and account.
- **Bottom navigation bar**, fixed, 5 items: Home, Stock, Receive, Log, More. Safe-area padding. Active item uses a celery underline/dot and filled icon.
- "Receive" is the visual centre action but still a normal tab, not a floating action button.
- Forms are full-screen sheets. Primary action is sticky above the bottom nav.
- Tables become definition rows; never force horizontal scrolling for core data.

## Components

- Buttons: 40px min height, 8px radius, 1px border, no shadow. Primary = leaf filled; secondary = paper with line; destructive = beet text on paper.
- Inputs: 44px min height, paper-raised, 1px line, 8px radius, mono for numeric fields.
- Badges: small caps, 11px, 6px radius, tinted background at 12% opacity, not pills.
- Stock bar: 4px tall, track `--line`, fill leaf; turns carrot below reorder, beet at zero.
- Sheets: bottom sheet on mobile, right-side panel on desktop, 16px radius max.
- Tables: 44px rows, hairline dividers, numeric columns right-aligned in mono.

## Motion (GSAP)

- Default ease `power2.out`, 180–420ms. No bounce, no elastic, no infinite loops.
- Page enter: title and first content block fade/translate 8px, 260ms.
- List rows: stagger 0.03s, max 12 rows; the rest appear instantly.
- KPI numbers: count up 500ms, once per mount, with `snap` to integer centavos/units.
- Bottom nav active: 160ms scale/opacity, not a sliding pill.
- Sheets: 220ms translate + fade; backdrop 160ms.
- Respect `prefers-reduced-motion`: skip transforms and counters, keep state changes instant.
- Animate transforms/opacity only. Never animate width/height/top/left in a list.

## Voice

Short, plain, specific. "2.4 kg left" not "Inventory level low". "Spoiled — trim" not "Adjustment reason". Errors say what happened and what to do next.
