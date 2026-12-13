-- Vegetable Inventory - internal operational documents (phase 1)
--
-- Scope: GRN, issue, waste, adjustment and return slips created from one
-- movement. These are INTERNAL records. Nothing in this schema supports a BIR
-- invoice, official receipt, VAT, TIN, ATP/PTU/ACCN or input-tax claim.
--
-- Design rules:
--   * The movements ledger stays the truth. A document is a frozen snapshot of
--     one movement plus its lines; the document side links to the movement.
--   * Issued documents are immutable. Only void and reprint bookkeeping fields
--     may change, and every change is followed by an append-only event.
--   * One series per organization and document type. Numbers never reset and are
--     never reused. Allocation happens in the same transaction that issues.
--   * Offline number blocks (`document_number_blocks`) are deferred to phase 2.
--     Online issuance is the only supported path in this slice, so no block
--     allocator or block table exists yet. A device must not print an official
--     number while offline until that allocator ships.
--   * Integer thousandths for quantity and integer centavos for money. No floats.

-- ---------------------------------------------------------------------------
-- Internal organization profile used by the printed snapshot.
-- ---------------------------------------------------------------------------
create table if not exists public.org_document_profiles (
  org_id        text primary key references public.organizations(id) on delete cascade,
  display_name  text check (display_name is null or length(trim(display_name)) > 0),
  address       text,
  footer_text   text,
  default_paper text not null default 'a4' check (default_paper in ('a4', '80mm')),
  created_at    text not null check (length(created_at) > 0),
  updated_at    text not null check (length(updated_at) > 0)
);

comment on table public.org_document_profiles is
  'Internal printed-document profile. Never holds BIR legal name, TIN or authority fields.';

-- ---------------------------------------------------------------------------
-- One continuous series per organization and document type.
-- ---------------------------------------------------------------------------
create table if not exists public.document_series (
  id          text primary key,
  org_id      text not null references public.organizations(id) on delete cascade,
  doc_type    text not null check (doc_type in ('grn', 'issue', 'waste', 'adjust', 'return')),
  prefix      text not null check (length(trim(prefix)) > 0),
  pad_width   integer not null default 6 check (pad_width between 4 and 12),
  next_number bigint not null default 1 check (next_number > 0),
  is_active   integer not null default 1 check (is_active in (0, 1)),
  created_at  text not null check (length(created_at) > 0),
  updated_at  text not null check (length(updated_at) > 0),
  unique (org_id, doc_type)
);

comment on table public.document_series is
  'Internal document counters. next_number is only advanced inside the issuing transaction.';

-- ---------------------------------------------------------------------------
-- Issued documents. Drafts are not part of this slice.
-- ---------------------------------------------------------------------------
create table if not exists public.documents (
  id               text primary key,
  org_id           text not null references public.organizations(id) on delete cascade,
  doc_type         text not null check (doc_type in ('grn', 'issue', 'waste', 'adjust', 'return')),
  series_id        text not null references public.document_series(id) on delete restrict,
  document_number  bigint not null check (document_number > 0),
  number_text      text not null check (length(trim(number_text)) > 0),
  status           text not null default 'issued' check (status in ('issued', 'void')),
  issued_at        text not null check (length(issued_at) > 0),
  occurred_at      text not null check (length(occurred_at) > 0),
  movement_id      text not null references public.movements(id) on delete restrict,
  supplier_id      text references public.suppliers(id) on delete set null,
  currency         text not null default 'PHP' check (length(trim(currency)) = 3),
  total_centavos   bigint not null default 0 check (total_centavos >= 0),
  reason           text,
  note             text,
  reference        text,
  template_version integer not null default 1 check (template_version > 0),
  snapshot_json    text not null check (length(snapshot_json) > 0),
  content_hash     text not null check (length(content_hash) = 64),
  reprint_count    integer not null default 0 check (reprint_count >= 0),
  voided_at        text,
  voided_by        text,
  void_reason      text,
  created_by       text not null check (length(trim(created_by)) > 0),
  created_at       text not null check (length(created_at) > 0),
  updated_at       text not null check (length(updated_at) > 0),
  check (
    status <> 'void'
    or (voided_at is not null and voided_by is not null and length(trim(void_reason)) > 0)
  )
);

create unique index if not exists ux_documents_series_number
  on public.documents (org_id, series_id, document_number)
  where document_number is not null;

-- One active document per movement. A voided document releases the movement so
-- a corrected slip can be issued with a new number.
create unique index if not exists ux_documents_movement_active
  on public.documents (org_id, movement_id)
  where status = 'issued';

create index if not exists ix_documents_org_issued
  on public.documents (org_id, issued_at desc);
create index if not exists ix_documents_org_type_issued
  on public.documents (org_id, doc_type, issued_at desc);
create index if not exists ix_documents_org_status_issued
  on public.documents (org_id, status, issued_at desc);
create index if not exists ix_documents_movement
  on public.documents (org_id, movement_id);

-- ---------------------------------------------------------------------------
-- Frozen lines linked to the movement that produced them.
-- ---------------------------------------------------------------------------
create table if not exists public.document_lines (
  id                  text primary key,
  org_id              text not null references public.organizations(id) on delete cascade,
  document_id         text not null references public.documents(id) on delete cascade,
  line_no             integer not null check (line_no > 0),
  movement_id         text references public.movements(id) on delete restrict,
  product_id          text references public.products(id) on delete set null,
  lot_id              text references public.lots(id) on delete set null,
  description         text not null check (length(trim(description)) > 0),
  sku                 text,
  unit                text not null check (unit in ('kg', 'g', 'piece', 'crate', 'bunch')),
  quantity_milli      integer not null check (quantity_milli <> 0),
  unit_cost_centavos  integer check (unit_cost_centavos is null or unit_cost_centavos >= 0),
  line_total_centavos integer not null check (line_total_centavos >= 0),
  lot_code            text,
  expires_at          text,
  note                text,
  unique (document_id, line_no)
);

create index if not exists ix_document_lines_movement
  on public.document_lines (movement_id);
create index if not exists ix_document_lines_document
  on public.document_lines (document_id);

-- ---------------------------------------------------------------------------
-- Append-only audit trail.
-- ---------------------------------------------------------------------------
create table if not exists public.document_events (
  id          text primary key,
  org_id      text not null references public.organizations(id) on delete cascade,
  document_id text not null references public.documents(id) on delete cascade,
  event_type  text not null check (
    event_type in ('issued', 'printed', 'reprinted', 'voided', 'number_allocated')
  ),
  actor_id    text,
  actor       text not null check (length(trim(actor)) > 0),
  detail_json text,
  created_at  text not null check (length(created_at) > 0)
);

create index if not exists ix_document_events_document
  on public.document_events (document_id, created_at);
create index if not exists ix_document_events_org_type
  on public.document_events (org_id, event_type, created_at desc);

-- ---------------------------------------------------------------------------
-- Immutability: an issued document allows only void and reprint bookkeeping.
-- ---------------------------------------------------------------------------
create or replace function public.prevent_document_mutation()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if tg_op = 'DELETE' then
    raise exception 'documents are immutable; void the document instead of deleting it';
  end if;

  -- Everything except void/reprint bookkeeping must stay byte-identical.
  -- Comparing row JSON keeps this list correct when columns are added later.
  if (to_jsonb(new) - 'status' - 'reprint_count' - 'voided_at' - 'voided_by' - 'void_reason' - 'updated_at')
     is distinct from
     (to_jsonb(old) - 'status' - 'reprint_count' - 'voided_at' - 'voided_by' - 'void_reason' - 'updated_at') then
    raise exception 'issued documents are immutable';
  end if;

  if new.reprint_count < old.reprint_count then
    raise exception 'reprint_count cannot decrease';
  end if;

  if (old.status = 'void') then
    -- A void document is frozen; only reprint bookkeeping may change.
    if (to_jsonb(new) - 'reprint_count' - 'updated_at')
       is distinct from (to_jsonb(old) - 'reprint_count' - 'updated_at') then
      raise exception 'void documents are immutable';
    end if;
    return new;
  end if;

  if new.status = 'issued' then
    if new.voided_at is not null or new.voided_by is not null or new.void_reason is not null then
      raise exception 'void fields require a void status';
    end if;
  elsif new.status = 'void' then
    if new.voided_at is null or new.voided_by is null or length(trim(new.void_reason)) = 0 then
      raise exception 'a void requires a timestamp, actor and reason';
    end if;
  else
    raise exception 'invalid document status transition';
  end if;

  return new;
end;
$$;

drop trigger if exists trg_documents_immutable on public.documents;
create trigger trg_documents_immutable
before update or delete on public.documents
for each row execute function public.prevent_document_mutation();

create or replace function public.prevent_document_child_mutation()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  raise exception 'document lines and events are append-only';
end;
$$;

drop trigger if exists trg_document_lines_append_only on public.document_lines;
create trigger trg_document_lines_append_only
before update or delete on public.document_lines
for each row execute function public.prevent_document_child_mutation();

drop trigger if exists trg_document_events_append_only on public.document_events;
create trigger trg_document_events_append_only
before update or delete on public.document_events
for each row execute function public.prevent_document_child_mutation();

-- ---------------------------------------------------------------------------
-- RLS: members read; nobody writes through an authenticated client. The API
-- uses the service-role connection after requireAuth + org scoping.
-- ---------------------------------------------------------------------------
alter table public.org_document_profiles enable row level security;
alter table public.document_series enable row level security;
alter table public.documents enable row level security;
alter table public.document_lines enable row level security;
alter table public.document_events enable row level security;

drop policy if exists org_document_profiles_select on public.org_document_profiles;
create policy org_document_profiles_select on public.org_document_profiles
  for select to authenticated
  using (public.is_org_member(org_id) or public.is_platform_admin());

drop policy if exists document_series_select on public.document_series;
create policy document_series_select on public.document_series
  for select to authenticated
  using (
    public.has_org_role(org_id, array['owner', 'admin', 'manager'])
    or public.is_platform_admin()
  );

drop policy if exists documents_select on public.documents;
create policy documents_select on public.documents
  for select to authenticated
  using (public.is_org_member(org_id) or public.is_platform_admin());

drop policy if exists document_lines_select on public.document_lines;
create policy document_lines_select on public.document_lines
  for select to authenticated
  using (public.is_org_member(org_id) or public.is_platform_admin());

drop policy if exists document_events_select on public.document_events;
create policy document_events_select on public.document_events
  for select to authenticated
  using (public.is_org_member(org_id) or public.is_platform_admin());

-- Read-only grants for the browser role; all writes stay with the server.
-- 0001 re-runs `grant all tables` for every table that already exists, so the
-- revokes below keep this invariant even when migrations are re-applied.
grant select on public.org_document_profiles to authenticated;
grant select on public.document_series to authenticated;
grant select on public.documents to authenticated;
grant select on public.document_lines to authenticated;
grant select on public.document_events to authenticated;

revoke insert, update, delete on public.org_document_profiles from authenticated;
revoke insert, update, delete on public.document_series from authenticated;
revoke insert, update, delete on public.documents from authenticated;
revoke insert, update, delete on public.document_lines from authenticated;
revoke insert, update, delete on public.document_events from authenticated;

grant all on public.org_document_profiles to service_role;
grant all on public.document_series to service_role;
grant all on public.documents to service_role;
grant all on public.document_lines to service_role;
grant all on public.document_events to service_role;
