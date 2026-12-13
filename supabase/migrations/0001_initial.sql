-- Vegetable Inventory - Supabase Postgres schema, v0.3.0 target
-- Integer thousandths for quantity, integer centavos for money. No floats.
-- Stock is a projection over the append-only movements ledger.
-- Every operational row carries org_id; RLS is defense in depth for direct clients.
--
-- Auth: public.users is a profile table keyed by auth.users(id). Passwords live
-- only in Supabase Auth; this schema never stores PIN hashes or session secrets.

create extension if not exists pgcrypto;
create extension if not exists "uuid-ossp";

create table if not exists public.organizations (
  id          text primary key,
  name        text not null check (length(trim(name)) > 0),
  slug        text not null unique check (length(trim(slug)) > 0),
  status      text not null default 'active' check (status in ('active', 'suspended', 'archived')),
  plan        text not null default 'stall' check (plan in ('stall', 'market', 'network')),
  created_at  text not null check (length(created_at) > 0),
  updated_at  text not null check (length(updated_at) > 0)
);

create table if not exists public.users (
  id            uuid primary key references auth.users(id) on delete cascade,
  username      text not null unique check (length(trim(username)) > 0),
  email         text unique,
  name          text not null check (length(trim(name)) > 0),
  is_active     integer not null default 1 check (is_active in (0, 1)),
  last_login_at text,
  created_at    text not null check (length(created_at) > 0),
  updated_at    text not null check (length(updated_at) > 0)
);

create table if not exists public.memberships (
  id         text primary key,
  org_id     text not null references public.organizations(id) on delete cascade,
  user_id    uuid not null references public.users(id) on delete cascade,
  role       text not null check (role in ('owner', 'admin', 'manager', 'staff', 'viewer')),
  created_at text not null check (length(created_at) > 0),
  revoked_at text,
  unique (org_id, user_id)
);

create index if not exists ix_memberships_user on public.memberships (user_id, revoked_at);
create index if not exists ix_memberships_org on public.memberships (org_id, revoked_at);

create table if not exists public.membership_permissions (
  id            text primary key,
  membership_id text not null references public.memberships(id) on delete cascade,
  permission    text not null check (length(trim(permission)) > 0),
  revoked_at    text,
  unique (membership_id, permission)
);

create table if not exists public.platform_admins (
  id         text primary key,
  user_id    uuid not null unique references public.users(id) on delete cascade,
  created_at text not null check (length(created_at) > 0),
  revoked_at text,
  expires_at text
);

create table if not exists public.products (
  id                    text primary key,
  org_id                text not null references public.organizations(id) on delete cascade,
  sku                   text not null check (length(trim(sku)) > 0),
  barcode               text check (barcode is null or length(trim(barcode)) > 0),
  name                  text not null check (length(trim(name)) > 0),
  category              text not null check (length(trim(category)) > 0),
  unit                  text not null check (unit in ('kg', 'g', 'piece', 'crate', 'bunch')),
  reorder_point_milli   integer not null default 0 check (reorder_point_milli >= 0),
  shelf_life_days       integer not null default 7 check (shelf_life_days >= 0),
  default_cost_centavos integer not null default 0 check (default_cost_centavos >= 0),
  is_active             integer not null default 1 check (is_active in (0, 1)),
  created_at            text not null check (length(created_at) > 0),
  updated_at            text not null check (length(updated_at) > 0),
  unique (org_id, sku)
);

create unique index if not exists ux_products_org_barcode
  on public.products (org_id, barcode) where barcode is not null;
create index if not exists ix_products_org_name on public.products (org_id, name);
create index if not exists ix_products_org_category on public.products (org_id, category);
create index if not exists ix_products_org_active on public.products (org_id, is_active);

create table if not exists public.suppliers (
  id           text primary key,
  org_id       text not null references public.organizations(id) on delete cascade,
  name         text not null check (length(trim(name)) > 0),
  contact_name text,
  phone        text,
  notes        text,
  is_active    integer not null default 1 check (is_active in (0, 1)),
  created_at   text not null check (length(created_at) > 0)
);

create index if not exists ix_suppliers_org on public.suppliers (org_id, is_active);

create table if not exists public.lots (
  id                 text primary key,
  org_id             text not null references public.organizations(id) on delete cascade,
  product_id         text not null references public.products(id) on delete restrict,
  supplier_id        text references public.suppliers(id) on delete set null,
  lot_code           text not null check (length(trim(lot_code)) > 0),
  received_at        text not null check (length(received_at) > 0),
  expires_at         text,
  unit_cost_centavos integer not null check (unit_cost_centavos >= 0),
  created_at         text not null check (length(created_at) > 0),
  unique (org_id, product_id, lot_code)
);

create table if not exists public.movements (
  id                 text primary key,
  org_id             text not null references public.organizations(id) on delete cascade,
  lot_id             text references public.lots(id) on delete restrict,
  product_id         text not null references public.products(id) on delete restrict,
  type               text not null check (type in ('receive', 'issue', 'waste', 'adjust', 'return')),
  quantity_milli     integer not null check (quantity_milli <> 0),
  unit_cost_centavos integer check (unit_cost_centavos is null or unit_cost_centavos >= 0),
  reason             text,
  note               text,
  reference          text,
  occurred_at        text not null check (length(occurred_at) > 0),
  created_by         text not null default 'Admin' check (length(trim(created_by)) > 0),
  idempotency_key    text not null check (length(trim(idempotency_key)) > 0),
  created_at         text not null check (length(created_at) > 0),
  unique (org_id, idempotency_key),
  check (
    (type in ('receive', 'return') and quantity_milli > 0)
    or (type in ('issue', 'waste') and quantity_milli < 0)
    or (type = 'adjust')
  ),
  check (type not in ('waste', 'adjust') or (reason is not null and length(trim(reason)) > 0)),
  check (type <> 'receive' or (lot_id is not null and unit_cost_centavos is not null)),
  check (type not in ('receive', 'issue', 'waste', 'return') or lot_id is not null)
);

create index if not exists ix_lots_org_product_fefo
  on public.lots (org_id, product_id, expires_at, received_at, id);
create index if not exists ix_lots_org_fefo_order
  on public.lots (org_id, product_id, (expires_at is null), expires_at, received_at, id);
create index if not exists ix_lots_org_supplier on public.lots (org_id, supplier_id);
create index if not exists ix_movements_org_product_time
  on public.movements (org_id, product_id, occurred_at desc);
create index if not exists ix_movements_org_lot
  on public.movements (org_id, lot_id, occurred_at desc);
create index if not exists ix_movements_org_type_time
  on public.movements (org_id, type, occurred_at desc);
create index if not exists ix_movements_org_occurred_at
  on public.movements (org_id, occurred_at desc);

create table if not exists public.settings (
  org_id text not null references public.organizations(id) on delete cascade,
  key    text not null check (length(trim(key)) > 0),
  value  text not null,
  primary key (org_id, key)
);

create table if not exists public.idempotency_keys (
  org_id        text not null references public.organizations(id) on delete cascade,
  key           text not null check (length(trim(key)) > 0),
  request_hash  text not null check (length(request_hash) > 0),
  response_json text not null check (length(response_json) > 0),
  created_at    text not null check (length(created_at) > 0),
  primary key (org_id, key)
);

create index if not exists ix_idempotency_org_created
  on public.idempotency_keys (org_id, created_at);

create table if not exists public.audit_log (
  id          text primary key,
  org_id      text references public.organizations(id) on delete set null,
  actor_id    text,
  actor       text not null check (length(trim(actor)) > 0),
  action      text not null check (length(trim(action)) > 0),
  entity      text not null check (length(trim(entity)) > 0),
  entity_id   text,
  detail_json text,
  created_at  text not null check (length(created_at) > 0)
);

create index if not exists ix_audit_org_time on public.audit_log (org_id, created_at desc);
create index if not exists ix_audit_time on public.audit_log (created_at desc);

create table if not exists public.ai_providers (
  id                 text primary key,
  org_id             text references public.organizations(id) on delete cascade,
  provider           text not null check (provider in ('openai', 'openai-compatible', 'gemini', 'anthropic', 'opencode-go')),
  label              text not null check (length(trim(label)) > 0),
  base_url           text,
  model              text,
  -- Legacy environment-variable hint. Runtime keys are encrypted; this column
  -- remains so older clients and exports keep their shape.
  api_key_env        text,
  api_key_ciphertext text,
  api_key_iv         text,
  api_key_tag        text,
  api_key_version    integer,
  api_key_last4      text,
  enabled            integer not null default 1 check (enabled in (0, 1)),
  priority           integer not null default 100 check (priority >= 0),
  params_json        text,
  created_by         text,
  created_at         text not null check (length(created_at) > 0),
  updated_at         text not null check (length(updated_at) > 0)
);

create unique index if not exists ux_ai_provider_scope
  on public.ai_providers (coalesce(org_id, 'platform'), provider, label);
create index if not exists ix_ai_provider_org
  on public.ai_providers (org_id, enabled, priority);

drop view if exists public.v_product_stock;
drop view if exists public.v_lot_stock;

create view public.v_lot_stock with (security_invoker = true) as
select
  l.org_id,
  l.id as lot_id,
  l.product_id,
  l.supplier_id,
  l.lot_code,
  l.received_at,
  l.expires_at,
  l.unit_cost_centavos,
  coalesce(sum(m.quantity_milli), 0) as stock_milli
from public.lots l
left join public.movements m on m.lot_id = l.id and m.org_id = l.org_id
group by l.id;

create view public.v_product_stock with (security_invoker = true) as
select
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
  coalesce(ls.stock_milli, 0) as stock_milli,
  coalesce(ls.value_centavos, 0) as value_centavos,
  coalesce(ls.lot_count, 0) as lot_count,
  ls.nearest_expiry,
  case
    when coalesce(ls.stock_milli, 0) <= 0 then 'out'
    when coalesce(ls.stock_milli, 0) <= p.reorder_point_milli then 'low'
    else 'ok'
  end as status
from public.products p
left join (
  select
    v.org_id,
    v.product_id,
    sum(v.stock_milli) as stock_milli,
    floor((sum(v.stock_milli * v.unit_cost_centavos) + 500) / 1000)::integer as value_centavos,
    sum(case when v.stock_milli > 0 then 1 else 0 end) as lot_count,
    min(case when v.stock_milli > 0 then v.expires_at end) as nearest_expiry
  from public.v_lot_stock v
  group by v.org_id, v.product_id
) ls on ls.product_id = p.id and ls.org_id = p.org_id;

create or replace function public.prevent_movement_mutation()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  raise exception 'movements are append-only';
end;
$$;

drop trigger if exists trg_movements_append_only on public.movements;
create trigger trg_movements_append_only
before update or delete on public.movements
for each row execute function public.prevent_movement_mutation();

create or replace function public.check_movement_lot_product()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if new.lot_id is not null and not exists (
    select 1 from public.lots
    where id = new.lot_id and product_id = new.product_id and org_id = new.org_id
  ) then
    raise exception 'lot_product_mismatch';
  end if;
  return new;
end;
$$;

drop trigger if exists trg_movements_lot_product on public.movements;
create trigger trg_movements_lot_product
before insert on public.movements
for each row execute function public.check_movement_lot_product();

create or replace function public.check_movement_no_overdraw()
returns trigger
language plpgsql
set search_path = public
as $$
declare
  current_stock integer;
begin
  if new.quantity_milli < 0 and new.lot_id is not null then
    perform 1 from public.lots where id = new.lot_id for update;
    select coalesce(sum(quantity_milli), 0) into current_stock
    from public.movements
    where lot_id = new.lot_id and org_id = new.org_id;
    if current_stock + new.quantity_milli < 0 then
      raise exception 'insufficient_stock';
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists trg_movements_no_overdraw on public.movements;
create trigger trg_movements_no_overdraw
before insert on public.movements
for each row execute function public.check_movement_no_overdraw();

-- RLS helpers. SECURITY DEFINER avoids recursive policy checks on memberships.
create or replace function public.is_org_member(target_org text)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.memberships
    where org_id = target_org and user_id = auth.uid() and revoked_at is null
  );
$$;

create or replace function public.has_org_role(target_org text, roles text[])
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.memberships
    where org_id = target_org
      and user_id = auth.uid()
      and revoked_at is null
      and role = any(roles)
  );
$$;

create or replace function public.is_platform_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.platform_admins
    where user_id = auth.uid()
      and revoked_at is null
      and (expires_at is null or expires_at > now()::text)
  );
$$;

grant execute on function public.is_org_member(text) to authenticated;
grant execute on function public.has_org_role(text, text[]) to authenticated;
grant execute on function public.is_platform_admin() to authenticated;

alter table public.organizations enable row level security;
alter table public.users enable row level security;
alter table public.memberships enable row level security;
alter table public.membership_permissions enable row level security;
alter table public.platform_admins enable row level security;
alter table public.products enable row level security;
alter table public.suppliers enable row level security;
alter table public.lots enable row level security;
alter table public.movements enable row level security;
alter table public.settings enable row level security;
alter table public.idempotency_keys enable row level security;
alter table public.audit_log enable row level security;
alter table public.ai_providers enable row level security;

drop policy if exists organizations_select on public.organizations;
create policy organizations_select on public.organizations
  for select to authenticated
  using (public.is_org_member(id) or public.is_platform_admin());

drop policy if exists organizations_platform_write on public.organizations;
create policy organizations_platform_write on public.organizations
  for all to authenticated
  using (public.is_platform_admin())
  with check (public.is_platform_admin());

drop policy if exists users_select on public.users;
create policy users_select on public.users
  for select to authenticated
  using (id = auth.uid() or public.is_platform_admin());

drop policy if exists memberships_select on public.memberships;
create policy memberships_select on public.memberships
  for select to authenticated
  using (user_id = auth.uid() or public.is_org_member(org_id) or public.is_platform_admin());

drop policy if exists memberships_admin_write on public.memberships;
create policy memberships_admin_write on public.memberships
  for all to authenticated
  using (public.has_org_role(org_id, array['owner', 'admin']) or public.is_platform_admin())
  with check (public.has_org_role(org_id, array['owner', 'admin']) or public.is_platform_admin());

drop policy if exists membership_permissions_select on public.membership_permissions;
create policy membership_permissions_select on public.membership_permissions
  for select to authenticated
  using (
    exists (
      select 1 from public.memberships m
      where m.id = membership_id
        and (m.user_id = auth.uid() or public.is_org_member(m.org_id))
    )
    or public.is_platform_admin()
  );

drop policy if exists membership_permissions_admin_write on public.membership_permissions;
create policy membership_permissions_admin_write on public.membership_permissions
  for all to authenticated
  using (
    exists (
      select 1 from public.memberships m
      where m.id = membership_id
        and (public.has_org_role(m.org_id, array['owner', 'admin']) or public.is_platform_admin())
    )
  )
  with check (
    exists (
      select 1 from public.memberships m
      where m.id = membership_id
        and (public.has_org_role(m.org_id, array['owner', 'admin']) or public.is_platform_admin())
    )
  );

drop policy if exists platform_admins_select on public.platform_admins;
create policy platform_admins_select on public.platform_admins
  for select to authenticated
  using (user_id = auth.uid() or public.is_platform_admin());

drop policy if exists platform_admins_write on public.platform_admins;
create policy platform_admins_write on public.platform_admins
  for all to authenticated
  using (public.is_platform_admin())
  with check (public.is_platform_admin());

drop policy if exists products_select on public.products;
create policy products_select on public.products
  for select to authenticated
  using (public.is_org_member(org_id) or public.is_platform_admin());

drop policy if exists products_write on public.products;
create policy products_write on public.products
  for all to authenticated
  using (public.has_org_role(org_id, array['owner', 'admin', 'manager']) or public.is_platform_admin())
  with check (public.has_org_role(org_id, array['owner', 'admin', 'manager']) or public.is_platform_admin());

drop policy if exists suppliers_select on public.suppliers;
create policy suppliers_select on public.suppliers
  for select to authenticated
  using (public.is_org_member(org_id) or public.is_platform_admin());

drop policy if exists suppliers_write on public.suppliers;
create policy suppliers_write on public.suppliers
  for all to authenticated
  using (public.has_org_role(org_id, array['owner', 'admin', 'manager']) or public.is_platform_admin())
  with check (public.has_org_role(org_id, array['owner', 'admin', 'manager']) or public.is_platform_admin());

drop policy if exists lots_select on public.lots;
create policy lots_select on public.lots
  for select to authenticated
  using (public.is_org_member(org_id) or public.is_platform_admin());

drop policy if exists lots_write on public.lots;
create policy lots_write on public.lots
  for all to authenticated
  using (public.has_org_role(org_id, array['owner', 'admin', 'manager']) or public.is_platform_admin())
  with check (public.has_org_role(org_id, array['owner', 'admin', 'manager']) or public.is_platform_admin());

drop policy if exists movements_select on public.movements;
create policy movements_select on public.movements
  for select to authenticated
  using (public.is_org_member(org_id) or public.is_platform_admin());

drop policy if exists movements_insert on public.movements;
create policy movements_insert on public.movements
  for insert to authenticated
  with check (public.has_org_role(org_id, array['owner', 'admin', 'manager', 'staff']) or public.is_platform_admin());

drop policy if exists settings_select on public.settings;
create policy settings_select on public.settings
  for select to authenticated
  using (public.is_org_member(org_id) or public.is_platform_admin());

drop policy if exists settings_write on public.settings;
create policy settings_write on public.settings
  for all to authenticated
  using (public.has_org_role(org_id, array['owner', 'admin']) or public.is_platform_admin())
  with check (public.has_org_role(org_id, array['owner', 'admin']) or public.is_platform_admin());

drop policy if exists idempotency_select on public.idempotency_keys;
create policy idempotency_select on public.idempotency_keys
  for select to authenticated
  using (public.is_org_member(org_id) or public.is_platform_admin());

drop policy if exists idempotency_write on public.idempotency_keys;
create policy idempotency_write on public.idempotency_keys
  for all to authenticated
  using (public.is_org_member(org_id) or public.is_platform_admin())
  with check (public.is_org_member(org_id) or public.is_platform_admin());

drop policy if exists audit_select on public.audit_log;
create policy audit_select on public.audit_log
  for select to authenticated
  using (
    (org_id is not null and public.has_org_role(org_id, array['owner', 'admin']))
    or public.is_platform_admin()
  );

drop policy if exists ai_providers_select on public.ai_providers;
create policy ai_providers_select on public.ai_providers
  for select to authenticated
  using (
    (org_id is null and public.is_platform_admin())
    or (org_id is not null and public.has_org_role(org_id, array['owner', 'admin', 'manager']))
    or public.is_platform_admin()
  );

drop policy if exists ai_providers_write on public.ai_providers;
create policy ai_providers_write on public.ai_providers
  for all to authenticated
  using (
    (org_id is null and public.is_platform_admin())
    or (org_id is not null and public.has_org_role(org_id, array['owner', 'admin', 'manager']))
    or public.is_platform_admin()
  )
  with check (
    (org_id is null and public.is_platform_admin())
    or (org_id is not null and public.has_org_role(org_id, array['owner', 'admin', 'manager']))
    or public.is_platform_admin()
  );

-- The server uses a service-role connection for privileged API operations.
-- Direct browser clients may only use the authenticated role and the policies above.
revoke all on all tables in schema public from anon;
grant usage on schema public to authenticated, service_role;
grant select, insert, update, delete on all tables in schema public to authenticated;
grant all on all tables in schema public to service_role;
