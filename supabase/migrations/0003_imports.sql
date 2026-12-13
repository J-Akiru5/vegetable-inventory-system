-- Vegetable Inventory - import job audit tables, v0.3.0 target
--
-- An import is a server-side operation: the route handler parses and validates
-- the file, simulates it against the ledger, and only then writes the entities.
-- These tables are the audit trail for that operation. They are intentionally
-- server-write-only: the authenticated role may read jobs for an organization
-- it manages, but every write goes through the service-role API connection.
--
-- Idempotency: (org_id, idempotency_key) is unique when the key is present.
-- Preview jobs carry no key (multiple NULLs are allowed), while an apply job
-- always has one so a retry returns the stored result instead of duplicating
-- products, suppliers, lots or movements.

create table if not exists public.import_jobs (
  id              text primary key,
  org_id          text not null references public.organizations(id) on delete cascade,
  kind            text not null check (kind in ('products', 'suppliers', 'opening_stock', 'movements')),
  status          text not null default 'pending'
                    check (status in ('pending', 'preview_ready', 'preview_failed', 'applied', 'failed')),
  mode            text not null default 'create_only'
                    check (mode in ('create_only', 'upsert')),
  file_name       text,
  file_sha256     text check (file_sha256 is null or file_sha256 ~ '^[0-9a-f]{64}$'),
  schema_version  integer check (schema_version is null or schema_version >= 1),
  row_count       integer not null default 0 check (row_count >= 0),
  valid_count     integer not null default 0 check (valid_count >= 0),
  warning_count   integer not null default 0 check (warning_count >= 0),
  error_count     integer not null default 0 check (error_count >= 0),
  idempotency_key text check (idempotency_key is null or length(trim(idempotency_key)) between 1 and 200),
  mapping_json    text,
  result_json     text,
  created_by      text not null check (length(trim(created_by)) > 0),
  created_at      text not null check (length(created_at) > 0),
  started_at      text,
  finished_at     text
);

create unique index if not exists ux_import_jobs_org_idempotency
  on public.import_jobs (org_id, idempotency_key)
  where idempotency_key is not null;
create index if not exists ix_import_jobs_org_created
  on public.import_jobs (org_id, created_at desc, id desc);
create index if not exists ix_import_jobs_org_kind_created
  on public.import_jobs (org_id, kind, created_at desc);

create table if not exists public.import_job_errors (
  id           text primary key,
  job_id       text not null references public.import_jobs(id) on delete cascade,
  org_id       text not null references public.organizations(id) on delete cascade,
  row_number   integer not null check (row_number >= 0),
  column_name  text,
  code         text not null check (length(trim(code)) > 0),
  severity     text not null check (severity in ('error', 'warning')),
  message      text not null check (length(trim(message)) > 0),
  raw_value    text,
  suggestion   text,
  created_at   text not null check (length(created_at) > 0)
);

create index if not exists ix_import_job_errors_job
  on public.import_job_errors (job_id, severity, row_number);
create index if not exists ix_import_job_errors_org
  on public.import_job_errors (org_id, created_at desc);

alter table public.import_jobs enable row level security;
alter table public.import_job_errors enable row level security;

-- Owner, admin and manager can read the audit trail of their own organization.
-- There is deliberately no insert/update/delete policy: the API's service-role
-- connection is the only writer, mirroring how issued documents are handled.
drop policy if exists import_jobs_select on public.import_jobs;
create policy import_jobs_select on public.import_jobs
  for select to authenticated
  using (
    public.has_org_role(org_id, array['owner', 'admin', 'manager'])
    or public.is_platform_admin()
  );

drop policy if exists import_job_errors_select on public.import_job_errors;
create policy import_job_errors_select on public.import_job_errors
  for select to authenticated
  using (
    public.has_org_role(org_id, array['owner', 'admin', 'manager'])
    or public.is_platform_admin()
  );

-- New tables do not inherit the blanket grant from 0001; grant read-only access
-- explicitly and keep writes on the service role.
revoke all on public.import_jobs from anon, authenticated;
revoke all on public.import_job_errors from anon, authenticated;
grant select on public.import_jobs to authenticated;
grant select on public.import_job_errors to authenticated;
grant all on public.import_jobs to service_role;
grant all on public.import_job_errors to service_role;
