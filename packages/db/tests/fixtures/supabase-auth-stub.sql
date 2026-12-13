-- Minimal Supabase auth stubs for the disposable Postgres test database.
-- The application schema references auth.users(id) and auth.uid(), and its RLS
-- grants target the Supabase roles, so a plain Postgres instance needs these
-- before supabase/migrations/0001_initial.sql can be applied.
create schema if not exists auth;

create table if not exists auth.users (
  id uuid primary key,
  email text unique,
  created_at timestamptz not null default now()
);

create or replace function auth.uid()
returns uuid
language sql
stable
as $$ select null::uuid $$;

do $$
begin
  if not exists (select from pg_roles where rolname = 'anon') then
    create role anon nologin;
  end if;
  if not exists (select from pg_roles where rolname = 'authenticated') then
    create role authenticated nologin;
  end if;
  if not exists (select from pg_roles where rolname = 'service_role') then
    create role service_role nologin bypassrls;
  end if;
end
$$;

grant usage on schema auth to authenticated, service_role;
grant select on auth.users to authenticated, service_role;
