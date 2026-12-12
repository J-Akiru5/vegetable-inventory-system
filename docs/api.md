# API summary

The frozen contract is `.ssot/contracts/api.md` on the `ssot` branch. This page is a human summary.

## Public

| Method | Path                | Purpose                         |
| ------ | ------------------- | ------------------------------- |
| POST   | `/api/auth/login`   | Validate PIN, set `vis_session` |
| POST   | `/api/auth/logout`  | Clear session                   |
| GET    | `/api/auth/session` | Session state                   |
| GET    | `/api/health`       | Local health + version          |

## Protected reads

| Method | Path                  | Purpose                                     |
| ------ | --------------------- | ------------------------------------------- |
| GET    | `/api/dashboard`      | KPIs, low stock, expiring, recent movements |
| GET    | `/api/products`       | Search/filter products with stock           |
| GET    | `/api/products/:id`   | Product, lots, movements                    |
| GET    | `/api/suppliers`      | Suppliers with lot counts                   |
| GET    | `/api/movements`      | Ledger with filters                         |
| GET    | `/api/reports?days=7` | Waste, value, trend, top waste              |
| GET    | `/api/settings`       | Store settings                              |
| GET    | `/api/catalog`        | Offline snapshot                            |

## Protected writes

| Method | Path                | Purpose                                   |
| ------ | ------------------- | ----------------------------------------- |
| POST   | `/api/products`     | Create product                            |
| PATCH  | `/api/products/:id` | Update product                            |
| POST   | `/api/suppliers`    | Create supplier                           |
| POST   | `/api/movements`    | Receive / issue / waste / adjust / return |
| POST   | `/api/sync`         | Replay a batch of queued movements        |
| PUT    | `/api/settings`     | Update settings                           |

## Rules

- Quantities are integer thousandths; money is integer centavos.
- Every movement carries `idempotencyKey`; the same key and payload returns the original.
- A waste or adjust requires a reason. A receive requires a lot and a unit cost.
- Insufficient stock is `409` with `details.availableMilli`.
- Errors use `{ error: { code, message, details } }`.
