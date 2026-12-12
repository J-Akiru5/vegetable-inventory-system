-- Vegetable Inventory — schema v0.2.0
-- Integer thousandths for quantity, integer centavos for money. No floats.
-- Stock is never stored: every figure is a projection over the append-only movements ledger.
-- Every operational row carries org_id; there is no unscoped tenant query in the repository.

PRAGMA journal_mode = WAL;
PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS organizations (
  id          TEXT PRIMARY KEY,
  name        TEXT NOT NULL CHECK (length(trim(name)) > 0),
  slug        TEXT NOT NULL UNIQUE CHECK (length(trim(slug)) > 0),
  status      TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'suspended', 'archived')),
  plan        TEXT NOT NULL DEFAULT 'stall' CHECK (plan IN ('stall', 'market', 'network')),
  created_at  TEXT NOT NULL CHECK (length(created_at) > 0),
  updated_at  TEXT NOT NULL CHECK (length(updated_at) > 0)
) STRICT;

CREATE TABLE IF NOT EXISTS users (
  id            TEXT PRIMARY KEY,
  username      TEXT NOT NULL UNIQUE CHECK (length(trim(username)) > 0),
  email         TEXT UNIQUE,
  name          TEXT NOT NULL CHECK (length(trim(name)) > 0),
  pin_salt      TEXT NOT NULL CHECK (length(pin_salt) > 0),
  pin_hash      TEXT NOT NULL CHECK (length(pin_hash) > 0),
  is_active     INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0, 1)),
  session_version INTEGER NOT NULL DEFAULT 0 CHECK (session_version >= 0),
  last_login_at TEXT,
  created_at    TEXT NOT NULL CHECK (length(created_at) > 0),
  updated_at    TEXT NOT NULL CHECK (length(updated_at) > 0)
) STRICT;

CREATE TABLE IF NOT EXISTS memberships (
  id         TEXT PRIMARY KEY,
  org_id     TEXT NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  user_id    TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  role       TEXT NOT NULL CHECK (role IN ('owner', 'admin', 'manager', 'staff', 'viewer')),
  created_at TEXT NOT NULL CHECK (length(created_at) > 0),
  revoked_at TEXT,
  UNIQUE (org_id, user_id)
) STRICT;

CREATE INDEX IF NOT EXISTS ix_memberships_user ON memberships (user_id, revoked_at);
CREATE INDEX IF NOT EXISTS ix_memberships_org ON memberships (org_id, revoked_at);

-- Per-membership overrides. Role defaults always apply; a revoked row denies a
-- permission even for an owner, an unrevoked row grants one beyond the default.
CREATE TABLE IF NOT EXISTS membership_permissions (
  id            TEXT PRIMARY KEY,
  membership_id TEXT NOT NULL REFERENCES memberships(id) ON DELETE CASCADE,
  permission    TEXT NOT NULL CHECK (length(trim(permission)) > 0),
  revoked_at    TEXT,
  UNIQUE (membership_id, permission)
) STRICT;

CREATE TABLE IF NOT EXISTS platform_admins (
  id         TEXT PRIMARY KEY,
  user_id    TEXT NOT NULL UNIQUE REFERENCES users(id) ON DELETE CASCADE,
  created_at TEXT NOT NULL CHECK (length(created_at) > 0),
  revoked_at TEXT,
  expires_at TEXT
) STRICT;

CREATE TABLE IF NOT EXISTS products (
  id                    TEXT PRIMARY KEY,
  org_id                TEXT NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  sku                   TEXT NOT NULL CHECK (length(trim(sku)) > 0),
  barcode               TEXT CHECK (barcode IS NULL OR length(trim(barcode)) > 0),
  name                  TEXT NOT NULL CHECK (length(trim(name)) > 0),
  category              TEXT NOT NULL CHECK (length(trim(category)) > 0),
  unit                  TEXT NOT NULL CHECK (unit IN ('kg', 'g', 'piece', 'crate', 'bunch')),
  reorder_point_milli   INTEGER NOT NULL DEFAULT 0 CHECK (reorder_point_milli >= 0),
  shelf_life_days       INTEGER NOT NULL DEFAULT 7 CHECK (shelf_life_days >= 0),
  default_cost_centavos INTEGER NOT NULL DEFAULT 0 CHECK (default_cost_centavos >= 0),
  is_active             INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0, 1)),
  created_at            TEXT NOT NULL CHECK (length(created_at) > 0),
  updated_at            TEXT NOT NULL CHECK (length(updated_at) > 0),
  UNIQUE (org_id, sku)
) STRICT;

CREATE UNIQUE INDEX IF NOT EXISTS ux_products_org_barcode
  ON products (org_id, barcode) WHERE barcode IS NOT NULL;
CREATE INDEX IF NOT EXISTS ix_products_org_name ON products (org_id, name);
CREATE INDEX IF NOT EXISTS ix_products_org_category ON products (org_id, category);
CREATE INDEX IF NOT EXISTS ix_products_org_active ON products (org_id, is_active);

CREATE TABLE IF NOT EXISTS suppliers (
  id           TEXT PRIMARY KEY,
  org_id       TEXT NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  name         TEXT NOT NULL CHECK (length(trim(name)) > 0),
  contact_name TEXT,
  phone        TEXT,
  notes        TEXT,
  is_active    INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0, 1)),
  created_at   TEXT NOT NULL CHECK (length(created_at) > 0)
) STRICT;

CREATE INDEX IF NOT EXISTS ix_suppliers_org ON suppliers (org_id, is_active);

CREATE TABLE IF NOT EXISTS lots (
  id                  TEXT PRIMARY KEY,
  org_id              TEXT NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  product_id          TEXT NOT NULL REFERENCES products(id) ON DELETE RESTRICT,
  supplier_id         TEXT REFERENCES suppliers(id) ON DELETE SET NULL,
  lot_code            TEXT NOT NULL CHECK (length(trim(lot_code)) > 0),
  received_at         TEXT NOT NULL CHECK (length(received_at) > 0),
  expires_at          TEXT,
  unit_cost_centavos  INTEGER NOT NULL CHECK (unit_cost_centavos >= 0),
  created_at          TEXT NOT NULL CHECK (length(created_at) > 0),
  UNIQUE (org_id, product_id, lot_code)
) STRICT;

CREATE TABLE IF NOT EXISTS movements (
  id                  TEXT PRIMARY KEY,
  org_id              TEXT NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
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
  idempotency_key     TEXT NOT NULL CHECK (length(trim(idempotency_key)) > 0),
  created_at          TEXT NOT NULL CHECK (length(created_at) > 0),
  UNIQUE (org_id, idempotency_key),
  CHECK (
    (type IN ('receive', 'return') AND quantity_milli > 0)
    OR (type IN ('issue', 'waste') AND quantity_milli < 0)
    OR (type = 'adjust')
  ),
  CHECK (type NOT IN ('waste', 'adjust') OR (reason IS NOT NULL AND length(trim(reason)) > 0)),
  CHECK (type <> 'receive' OR (lot_id IS NOT NULL AND unit_cost_centavos IS NOT NULL)),
  CHECK (type NOT IN ('receive', 'issue', 'waste', 'return') OR lot_id IS NOT NULL)
) STRICT;

CREATE INDEX IF NOT EXISTS ix_lots_org_product_fefo ON lots (org_id, product_id, expires_at, received_at, id);
CREATE INDEX IF NOT EXISTS ix_lots_org_fefo_order ON lots (org_id, product_id, (expires_at IS NULL), expires_at, received_at, id);
CREATE INDEX IF NOT EXISTS ix_lots_org_supplier ON lots (org_id, supplier_id);
CREATE INDEX IF NOT EXISTS ix_movements_org_product_time ON movements (org_id, product_id, occurred_at DESC);
CREATE INDEX IF NOT EXISTS ix_movements_org_lot ON movements (org_id, lot_id, occurred_at DESC);
CREATE INDEX IF NOT EXISTS ix_movements_org_type_time ON movements (org_id, type, occurred_at DESC);
CREATE INDEX IF NOT EXISTS ix_movements_org_occurred_at ON movements (org_id, occurred_at DESC);

CREATE TABLE IF NOT EXISTS settings (
  org_id TEXT NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  key    TEXT NOT NULL CHECK (length(trim(key)) > 0),
  value  TEXT NOT NULL,
  PRIMARY KEY (org_id, key)
) STRICT;

CREATE TABLE IF NOT EXISTS idempotency_keys (
  org_id        TEXT NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  key           TEXT NOT NULL CHECK (length(trim(key)) > 0),
  request_hash  TEXT NOT NULL CHECK (length(request_hash) > 0),
  response_json TEXT NOT NULL CHECK (length(response_json) > 0),
  created_at    TEXT NOT NULL CHECK (length(created_at) > 0),
  PRIMARY KEY (org_id, key)
) STRICT;

CREATE INDEX IF NOT EXISTS ix_idempotency_org_created ON idempotency_keys (org_id, created_at);

CREATE TABLE IF NOT EXISTS audit_log (
  id          TEXT PRIMARY KEY,
  org_id      TEXT REFERENCES organizations(id) ON DELETE SET NULL,
  actor_id    TEXT,
  actor       TEXT NOT NULL CHECK (length(trim(actor)) > 0),
  action      TEXT NOT NULL CHECK (length(trim(action)) > 0),
  entity      TEXT NOT NULL CHECK (length(trim(entity)) > 0),
  entity_id   TEXT,
  detail_json TEXT,
  created_at  TEXT NOT NULL CHECK (length(created_at) > 0)
) STRICT;

CREATE INDEX IF NOT EXISTS ix_audit_org_time ON audit_log (org_id, created_at DESC);
CREATE INDEX IF NOT EXISTS ix_audit_time ON audit_log (created_at DESC);

-- Provider configuration is per organization (org_id set) or platform-wide
-- (org_id NULL). The API key is stored as AES-256-GCM ciphertext only.
CREATE TABLE IF NOT EXISTS ai_providers (
  id                 TEXT PRIMARY KEY,
  org_id             TEXT REFERENCES organizations(id) ON DELETE CASCADE,
  provider           TEXT NOT NULL CHECK (provider IN ('openai', 'openai-compatible', 'gemini', 'anthropic', 'opencode-go')),
  label              TEXT NOT NULL CHECK (length(trim(label)) > 0),
  base_url           TEXT,
  model              TEXT,
  api_key_env        TEXT,
  api_key_ciphertext TEXT,
  api_key_iv         TEXT,
  api_key_tag        TEXT,
  api_key_version    INTEGER,
  api_key_last4      TEXT,
  enabled            INTEGER NOT NULL DEFAULT 1 CHECK (enabled IN (0, 1)),
  priority           INTEGER NOT NULL DEFAULT 100 CHECK (priority >= 0),
  params_json        TEXT,
  created_by         TEXT,
  created_at         TEXT NOT NULL CHECK (length(created_at) > 0),
  updated_at         TEXT NOT NULL CHECK (length(updated_at) > 0)
) STRICT;

CREATE UNIQUE INDEX IF NOT EXISTS ux_ai_provider_scope
  ON ai_providers (coalesce(org_id, 'platform'), provider, label);
CREATE INDEX IF NOT EXISTS ix_ai_provider_org ON ai_providers (org_id, enabled, priority);

-- Derived views are dropped and recreated so an existing database picks up definition changes.
DROP VIEW IF EXISTS v_product_stock;
DROP VIEW IF EXISTS v_lot_stock;

-- Lot stock is the sum of its movements. There is no editable quantity column anywhere.
CREATE VIEW v_lot_stock AS
SELECT
  l.org_id,
  l.id AS lot_id,
  l.product_id,
  l.supplier_id,
  l.lot_code,
  l.received_at,
  l.expires_at,
  l.unit_cost_centavos,
  COALESCE(SUM(m.quantity_milli), 0) AS stock_milli
FROM lots l
LEFT JOIN movements m ON m.lot_id = l.id AND m.org_id = l.org_id
GROUP BY l.id;

-- Product stock and value are projections over lot stock, valued at each lot's cost.
CREATE VIEW v_product_stock AS
SELECT
  p.org_id,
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
    v.org_id,
    v.product_id,
    SUM(v.stock_milli) AS stock_milli,
    CAST((SUM(v.stock_milli * v.unit_cost_centavos) + 500) / 1000 AS INTEGER) AS value_centavos,
    SUM(CASE WHEN v.stock_milli > 0 THEN 1 ELSE 0 END) AS lot_count,
    MIN(CASE WHEN v.stock_milli > 0 THEN v.expires_at END) AS nearest_expiry
  FROM v_lot_stock v
  GROUP BY v.org_id, v.product_id
) ls ON ls.product_id = p.id AND ls.org_id = p.org_id;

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

-- A movement always belongs to a lot of the same product and organization.
DROP TRIGGER IF EXISTS trg_movements_lot_product;
CREATE TRIGGER trg_movements_lot_product
BEFORE INSERT ON movements
WHEN NEW.lot_id IS NOT NULL
BEGIN
  SELECT RAISE(ABORT, 'lot_product_mismatch')
  WHERE NOT EXISTS (
    SELECT 1 FROM lots
    WHERE id = NEW.lot_id AND product_id = NEW.product_id AND org_id = NEW.org_id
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
    WHERE lot_id = NEW.lot_id AND org_id = NEW.org_id
  ) + NEW.quantity_milli < 0;
END;
