-- Vegetable Inventory — schema v0.1.0
-- Integer thousandths for quantity, integer centavos for money. No floats.
-- Stock is never stored: every figure is a projection over the append-only movements ledger.

PRAGMA journal_mode = WAL;
PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS products (
  id                    TEXT PRIMARY KEY,
  sku                   TEXT NOT NULL UNIQUE CHECK (length(trim(sku)) > 0),
  barcode               TEXT UNIQUE CHECK (barcode IS NULL OR length(trim(barcode)) > 0),
  name                  TEXT NOT NULL CHECK (length(trim(name)) > 0),
  category              TEXT NOT NULL CHECK (length(trim(category)) > 0),
  unit                  TEXT NOT NULL CHECK (unit IN ('kg', 'g', 'piece', 'crate', 'bunch')),
  reorder_point_milli   INTEGER NOT NULL DEFAULT 0 CHECK (reorder_point_milli >= 0),
  shelf_life_days       INTEGER NOT NULL DEFAULT 7 CHECK (shelf_life_days >= 0),
  default_cost_centavos INTEGER NOT NULL DEFAULT 0 CHECK (default_cost_centavos >= 0),
  is_active             INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0, 1)),
  created_at            TEXT NOT NULL CHECK (length(created_at) > 0),
  updated_at            TEXT NOT NULL CHECK (length(updated_at) > 0)
) STRICT;

CREATE TABLE IF NOT EXISTS suppliers (
  id           TEXT PRIMARY KEY,
  name         TEXT NOT NULL CHECK (length(trim(name)) > 0),
  contact_name TEXT,
  phone        TEXT,
  notes        TEXT,
  is_active    INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0, 1)),
  created_at   TEXT NOT NULL CHECK (length(created_at) > 0)
) STRICT;

CREATE TABLE IF NOT EXISTS lots (
  id                  TEXT PRIMARY KEY,
  product_id          TEXT NOT NULL REFERENCES products(id) ON DELETE RESTRICT,
  supplier_id         TEXT REFERENCES suppliers(id) ON DELETE SET NULL,
  lot_code            TEXT NOT NULL CHECK (length(trim(lot_code)) > 0),
  received_at         TEXT NOT NULL CHECK (length(received_at) > 0),
  expires_at          TEXT,
  unit_cost_centavos  INTEGER NOT NULL CHECK (unit_cost_centavos >= 0),
  created_at          TEXT NOT NULL CHECK (length(created_at) > 0),
  UNIQUE (product_id, lot_code)
) STRICT;

CREATE TABLE IF NOT EXISTS movements (
  id                  TEXT PRIMARY KEY,
  lot_id              TEXT REFERENCES lots(id) ON DELETE RESTRICT,
  product_id          TEXT NOT NULL REFERENCES products(id) ON DELETE RESTRICT,
  type                TEXT NOT NULL CHECK (type IN ('receive', 'issue', 'waste', 'adjust', 'return')),
  quantity_milli      INTEGER NOT NULL CHECK (quantity_milli <> 0),
  unit_cost_centavos  INTEGER CHECK (unit_cost_centavos IS NULL OR unit_cost_centavos >= 0),
  reason              TEXT,
  note                TEXT,
  reference           TEXT,
  occurred_at         TEXT NOT NULL CHECK (length(occurred_at) > 0),
  created_by          TEXT NOT NULL DEFAULT 'Admin' CHECK (length(trim(created_by)) > 0),
  idempotency_key     TEXT NOT NULL UNIQUE CHECK (length(trim(idempotency_key)) > 0),
  created_at          TEXT NOT NULL CHECK (length(created_at) > 0),
  CHECK (
    (type IN ('receive', 'return') AND quantity_milli > 0)
    OR (type IN ('issue', 'waste') AND quantity_milli < 0)
    OR (type = 'adjust')
  ),
  CHECK (type NOT IN ('waste', 'adjust') OR (reason IS NOT NULL AND length(trim(reason)) > 0)),
  CHECK (type <> 'receive' OR (lot_id IS NOT NULL AND unit_cost_centavos IS NOT NULL)),
  CHECK (type NOT IN ('receive', 'issue', 'waste', 'return') OR lot_id IS NOT NULL)
) STRICT;

-- FEFO reads lots in product + earliest-expiry order; movements are read per lot and per period.
CREATE INDEX IF NOT EXISTS ix_lots_product_fefo ON lots (product_id, expires_at, received_at, id);
-- Matches the exact FEFO ordering (dated lots first, then earliest expiry).
CREATE INDEX IF NOT EXISTS ix_lots_fefo_order ON lots (product_id, (expires_at IS NULL), expires_at, received_at, id);
CREATE INDEX IF NOT EXISTS ix_lots_supplier ON lots (supplier_id);
CREATE INDEX IF NOT EXISTS ix_movements_product_time ON movements (product_id, occurred_at DESC);
CREATE INDEX IF NOT EXISTS ix_movements_lot ON movements (lot_id, occurred_at DESC);
CREATE INDEX IF NOT EXISTS ix_movements_type_time ON movements (type, occurred_at DESC);
CREATE INDEX IF NOT EXISTS ix_movements_occurred_at ON movements (occurred_at DESC);
CREATE INDEX IF NOT EXISTS ix_products_category ON products (category);

CREATE TABLE IF NOT EXISTS settings (
  key   TEXT PRIMARY KEY CHECK (length(trim(key)) > 0),
  value TEXT NOT NULL
) STRICT;

CREATE TABLE IF NOT EXISTS idempotency_keys (
  key           TEXT PRIMARY KEY CHECK (length(trim(key)) > 0),
  request_hash  TEXT NOT NULL CHECK (length(request_hash) > 0),
  response_json TEXT NOT NULL CHECK (length(response_json) > 0),
  created_at    TEXT NOT NULL CHECK (length(created_at) > 0)
) STRICT;

CREATE INDEX IF NOT EXISTS ix_idempotency_created ON idempotency_keys (created_at);

CREATE TABLE IF NOT EXISTS audit_log (
  id          TEXT PRIMARY KEY,
  actor       TEXT NOT NULL CHECK (length(trim(actor)) > 0),
  action      TEXT NOT NULL CHECK (length(trim(action)) > 0),
  entity      TEXT NOT NULL CHECK (length(trim(entity)) > 0),
  entity_id   TEXT,
  detail_json TEXT,
  created_at  TEXT NOT NULL CHECK (length(created_at) > 0)
) STRICT;

-- Derived views are dropped and recreated so an existing database picks up definition changes.
DROP VIEW IF EXISTS v_product_stock;
DROP VIEW IF EXISTS v_lot_stock;

-- Lot stock is the sum of its movements. There is no editable quantity column anywhere.
CREATE VIEW v_lot_stock AS
SELECT
  l.id AS lot_id,
  l.product_id,
  l.supplier_id,
  l.lot_code,
  l.received_at,
  l.expires_at,
  l.unit_cost_centavos,
  COALESCE(SUM(m.quantity_milli), 0) AS stock_milli
FROM lots l
LEFT JOIN movements m ON m.lot_id = l.id
GROUP BY l.id;

-- Product stock and value are projections over lot stock, valued at each lot's cost.
CREATE VIEW v_product_stock AS
SELECT
  p.id,
  p.sku,
  p.barcode,
  p.name,
  p.category,
  p.unit,
  p.reorder_point_milli,
  p.shelf_life_days,
  p.default_cost_centavos,
  p.is_active,
  p.created_at,
  p.updated_at,
  COALESCE(ls.stock_milli, 0) AS stock_milli,
  COALESCE(ls.value_centavos, 0) AS value_centavos,
  COALESCE(ls.lot_count, 0) AS lot_count,
  ls.nearest_expiry,
  CASE
    WHEN COALESCE(ls.stock_milli, 0) <= 0 THEN 'out'
    WHEN COALESCE(ls.stock_milli, 0) <= p.reorder_point_milli THEN 'low'
    ELSE 'ok'
  END AS status
FROM products p
LEFT JOIN (
  SELECT
    v.product_id,
    SUM(v.stock_milli) AS stock_milli,
    CAST((SUM(v.stock_milli * v.unit_cost_centavos) + 500) / 1000 AS INTEGER) AS value_centavos,
    SUM(CASE WHEN v.stock_milli > 0 THEN 1 ELSE 0 END) AS lot_count,
    MIN(CASE WHEN v.stock_milli > 0 THEN v.expires_at END) AS nearest_expiry
  FROM v_lot_stock v
  GROUP BY v.product_id
) ls ON ls.product_id = p.id;

-- The ledger is append-only. Corrections are compensating movements, never edits or deletes.
DROP TRIGGER IF EXISTS trg_movements_append_only_update;
CREATE TRIGGER trg_movements_append_only_update
BEFORE UPDATE ON movements
BEGIN
  SELECT RAISE(ABORT, 'movements are append-only');
END;

DROP TRIGGER IF EXISTS trg_movements_append_only_delete;
CREATE TRIGGER trg_movements_append_only_delete
BEFORE DELETE ON movements
BEGIN
  SELECT RAISE(ABORT, 'movements are append-only');
END;

-- A movement always belongs to a lot of the same product.
DROP TRIGGER IF EXISTS trg_movements_lot_product;
CREATE TRIGGER trg_movements_lot_product
BEFORE INSERT ON movements
WHEN NEW.lot_id IS NOT NULL
BEGIN
  SELECT RAISE(ABORT, 'lot_product_mismatch')
  WHERE NOT EXISTS (
    SELECT 1 FROM lots WHERE id = NEW.lot_id AND product_id = NEW.product_id
  );
END;

-- A lot can never go negative, even when rows are written outside the repository.
DROP TRIGGER IF EXISTS trg_movements_no_overdraw;
CREATE TRIGGER trg_movements_no_overdraw
BEFORE INSERT ON movements
WHEN NEW.quantity_milli < 0 AND NEW.lot_id IS NOT NULL
BEGIN
  SELECT RAISE(ABORT, 'insufficient_stock')
  WHERE (
    SELECT COALESCE(SUM(quantity_milli), 0)
    FROM movements
    WHERE lot_id = NEW.lot_id
  ) + NEW.quantity_milli < 0;
END;

INSERT OR IGNORE INTO settings (key, value) VALUES
  ('storeName', 'Vegetable Inventory'),
  ('currency', 'PHP'),
  ('lowStockDefaultMilli', '2000'),
  ('expiryWarningDays', '3');
