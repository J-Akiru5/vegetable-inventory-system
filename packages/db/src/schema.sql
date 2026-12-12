-- Vegetable Inventory — schema v0.1.0
-- Integer thousandths for quantity, integer centavos for money. No floats.

PRAGMA journal_mode = WAL;
PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS products (
  id                    TEXT PRIMARY KEY,
  sku                   TEXT NOT NULL UNIQUE,
  name                  TEXT NOT NULL,
  category              TEXT NOT NULL,
  unit                  TEXT NOT NULL CHECK (unit IN ('kg', 'g', 'piece', 'crate', 'bunch')),
  reorder_point_milli   INTEGER NOT NULL DEFAULT 0 CHECK (reorder_point_milli >= 0),
  shelf_life_days       INTEGER NOT NULL DEFAULT 7 CHECK (shelf_life_days >= 0),
  default_cost_centavos INTEGER NOT NULL DEFAULT 0 CHECK (default_cost_centavos >= 0),
  is_active             INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0, 1)),
  created_at            TEXT NOT NULL,
  updated_at            TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS suppliers (
  id           TEXT PRIMARY KEY,
  name         TEXT NOT NULL,
  contact_name TEXT,
  phone        TEXT,
  notes        TEXT,
  is_active    INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0, 1)),
  created_at   TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS lots (
  id                  TEXT PRIMARY KEY,
  product_id          TEXT NOT NULL REFERENCES products(id) ON DELETE RESTRICT,
  supplier_id         TEXT REFERENCES suppliers(id) ON DELETE SET NULL,
  lot_code            TEXT NOT NULL,
  received_at         TEXT NOT NULL,
  expires_at          TEXT,
  unit_cost_centavos  INTEGER NOT NULL CHECK (unit_cost_centavos >= 0),
  created_at          TEXT NOT NULL,
  UNIQUE (product_id, lot_code)
);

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
  occurred_at         TEXT NOT NULL,
  created_by          TEXT NOT NULL DEFAULT 'Admin',
  idempotency_key     TEXT NOT NULL UNIQUE,
  created_at          TEXT NOT NULL,
  CHECK (
    (type IN ('receive', 'return') AND quantity_milli > 0)
    OR (type IN ('issue', 'waste') AND quantity_milli < 0)
    OR (type = 'adjust')
  ),
  CHECK (type NOT IN ('waste', 'adjust') OR (reason IS NOT NULL AND length(trim(reason)) > 0)),
  CHECK (type <> 'receive' OR (lot_id IS NOT NULL AND unit_cost_centavos IS NOT NULL))
);

CREATE INDEX IF NOT EXISTS ix_movements_product_time ON movements (product_id, occurred_at DESC);
CREATE INDEX IF NOT EXISTS ix_movements_lot ON movements (lot_id, occurred_at DESC);
CREATE INDEX IF NOT EXISTS ix_movements_type_time ON movements (type, occurred_at DESC);

CREATE TABLE IF NOT EXISTS settings (
  key   TEXT PRIMARY KEY,
  value TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS idempotency_keys (
  key           TEXT PRIMARY KEY,
  request_hash  TEXT NOT NULL,
  response_json TEXT NOT NULL,
  created_at    TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS audit_log (
  id          TEXT PRIMARY KEY,
  actor       TEXT NOT NULL,
  action      TEXT NOT NULL,
  entity      TEXT NOT NULL,
  entity_id   TEXT,
  detail_json TEXT,
  created_at  TEXT NOT NULL
);

-- Lot stock is the sum of its movements. There is no editable quantity column anywhere.
CREATE VIEW IF NOT EXISTS v_lot_stock AS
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
CREATE VIEW IF NOT EXISTS v_product_stock AS
SELECT
  p.id,
  p.sku,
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

INSERT OR IGNORE INTO settings (key, value) VALUES
  ('storeName', 'Vegetable Inventory'),
  ('currency', 'PHP'),
  ('lowStockDefaultMilli', '2000'),
  ('expiryWarningDays', '3');
