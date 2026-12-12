# Product

## Name

Vegetable Inventory (working name; generic on purpose).

## One line

A local-first inventory ledger for a small vegetable stall: what came in, what spoiled, what is left, and what it is worth.

## Who it is for

The owner and two staff of a wet-market vegetable stall. They work standing up, on a phone, with wet hands, between customers. The desktop is used at the back counter for receiving and end-of-day review.

## Jobs to be done

1. Receive a delivery in under a minute: supplier, crate, weight, cost, lot, expiry.
2. Know what is low, what is old, and what is worth money without counting the shelf.
3. Record spoilage honestly, with a reason, so the loss is visible instead of hidden in a shrinking pile.
4. Look up any product's movement history when a number feels wrong.
5. Keep working when the connection drops; sync when it returns.

## Product truths

- Stock is a ledger, not an editable number.
- Quantities are integer thousandths; money is integer centavos. No floats.
- Produce is perishable: lots and expiry matter more than SKUs.
- The phone is the primary device; the desktop is a wider version of the same job.
- Offline is a normal state, not an error state.
- A wrong number is worse than a slow screen.

## Scope for v0.1.0

Dashboard, inventory list and product detail, receive stock, issue stock, waste/adjust, movements ledger, suppliers, reports, settings, PIN login, offline cache and queued writes, installable PWA.

## Scope for v0.2.0

Light/dark/system themes; English, Tagalog and Hiligaynon; multiple organizations with an organization switcher;
owner/admin/manager/staff/viewer roles with permission guards; member management; a super-admin console for
organizations, users and platform AI; an AI assistant grounded in the active organization's ledger with encrypted,
UI-configurable provider keys; and an in-place migration from v0.1.0 data.

## Non-goals for v0.2.0

Public signup, billing, email delivery, password reset, SSO, production cloud deployment, customer loyalty,
delivery, card payments, native mobile apps, and write actions performed by the AI assistant. The assistant is
read-only and answers from the ledger; it never records a movement.

## Personas added in v0.2.0

- **Owner:** runs one or more stalls, manages members, providers and settings.
- **Manager:** runs day-to-day stock and suppliers without member or AI administration.
- **Staff:** records movements and uses the assistant read-only.
- **Viewer:** reads dashboards, stock and reports without changing anything.
- **Platform steward:** a separate super-admin who manages organizations and platform-level AI, never a tenant role.

## Success signals

- Receiving a lot takes fewer than 8 interactions.
- Every number on the dashboard can be traced to a movement.
- The app opens and shows the last known stock with no network.
- A queued movement survives a reload and syncs exactly once.
- Lighthouse mobile: performance >= 90, accessibility >= 95 (measured, not assumed).
