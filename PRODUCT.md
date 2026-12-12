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

## Non-goals for v0.1.0

Multi-store, multi-tenant, purchasing approvals, barcode hardware, accounting integration, customer loyalty, delivery, card payments, cloud sync, mobile native apps.

## Success signals

- Receiving a lot takes fewer than 8 interactions.
- Every number on the dashboard can be traced to a movement.
- The app opens and shows the last known stock with no network.
- A queued movement survives a reload and syncs exactly once.
- Lighthouse mobile: performance >= 90, accessibility >= 95 (measured, not assumed).
