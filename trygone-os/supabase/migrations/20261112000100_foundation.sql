-- =============================================================================
-- TryGone OS — 0100 Foundation
-- Extensions, the `private` schema, shared enums and trigger helpers.
--
-- Run order: this file first. Every migration is written to be run once, in
-- filename order, from the Supabase SQL editor (or `supabase db push` later).
-- =============================================================================

-- Supabase installs extensions into the `extensions` schema.
create extension if not exists pgcrypto with schema extensions;
create extension if not exists pg_trgm  with schema extensions;

-- -----------------------------------------------------------------------------
-- `private` schema: security-definer helpers, secrets and internal tables.
-- It is NOT exposed through the Data API (do not add it to "Exposed schemas").
-- `authenticated` needs USAGE + EXECUTE so RLS policies can call the helpers.
-- -----------------------------------------------------------------------------
create schema if not exists private;
revoke all on schema private from public;
grant usage on schema private to authenticated, service_role;

-- Functions are executable by PUBLIC by default; flip that for both schemas.
alter default privileges in schema private revoke execute on functions from public;
alter default privileges in schema public  revoke execute on functions from public;
-- Supabase also grants new public functions to anon by default; RPCs opt in explicitly.
alter default privileges in schema public  revoke execute on functions from anon;
alter default privileges in schema private grant execute on functions to authenticated, service_role;

-- -----------------------------------------------------------------------------
-- Shared enums
-- -----------------------------------------------------------------------------
create type public.membership_status as enum ('active', 'suspended', 'removed');
create type public.invitation_status as enum ('pending', 'accepted', 'revoked', 'expired');
create type public.person_kind       as enum ('employee', 'intern', 'student', 'trainer', 'mentor');

-- -----------------------------------------------------------------------------
-- updated_at trigger
-- -----------------------------------------------------------------------------
create or replace function private.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

-- -----------------------------------------------------------------------------
-- Trusted context. Guard triggers enforce rules for end users but must let
-- trusted code through: the service role, direct database connections
-- (SQL editor, heavy-backend worker) and SECURITY DEFINER RPCs that already
-- authorized the operation and set a transaction-local flag. Requests from
-- the `anon` and `authenticated` API roles are never trusted on their own.
-- The flag cannot be set through the Data API.
-- -----------------------------------------------------------------------------
create or replace function private.is_trusted()
returns boolean
language sql
stable
set search_path = ''
as $$
  select coalesce(current_setting('trygone.trusted', true), '') = 'on'
      or coalesce((select auth.jwt() ->> 'role'), '') not in ('anon', 'authenticated');
$$;

create or replace function private.set_trusted(p_on boolean)
returns void
language sql
volatile
set search_path = ''
as $$
  select set_config('trygone.trusted', case when p_on then 'on' else 'off' end, true);
$$;
revoke execute on function private.set_trusted(boolean) from public, authenticated;

-- -----------------------------------------------------------------------------
-- Prevent moving a row to another organization after creation.
-- Attached to every organization-owned table that clients can update.
-- -----------------------------------------------------------------------------
create or replace function private.lock_organization_id()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.organization_id is distinct from old.organization_id then
    raise exception 'organization_id cannot be changed' using errcode = '42501';
  end if;
  return new;
end;
$$;

-- -----------------------------------------------------------------------------
-- Token helpers (invitations and other one-time links).
-- Raw tokens are 32 random bytes, base64url encoded; only SHA-256 is stored.
-- -----------------------------------------------------------------------------
create or replace function private.new_token()
returns text
language sql
volatile
set search_path = ''
as $$
  select translate(encode(extensions.gen_random_bytes(32), 'base64'), '+/=', '-_');
$$;

create or replace function private.hash_token(p_token text)
returns text
language sql
immutable
set search_path = ''
as $$
  select encode(extensions.digest(convert_to(p_token, 'UTF8'), 'sha256'), 'hex');
$$;

-- -----------------------------------------------------------------------------
-- Fixed-window rate limiter used by sensitive RPCs.
-- -----------------------------------------------------------------------------
create table private.rate_limits (
  key          text        not null,
  window_start timestamptz not null,
  hits         integer     not null default 0,
  primary key (key, window_start)
);

create or replace function private.check_rate_limit(p_key text, p_max integer, p_window interval)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_window timestamptz := to_timestamp(floor(extract(epoch from now()) / extract(epoch from p_window)) * extract(epoch from p_window));
  v_hits   integer;
begin
  insert into private.rate_limits as r (key, window_start, hits)
  values (p_key, v_window, 1)
  on conflict (key, window_start) do update set hits = r.hits + 1
  returning hits into v_hits;

  if v_hits > p_max then
    raise exception 'Rate limit exceeded. Try again later.' using errcode = 'P0429';
  end if;
end;
$$;

-- Old windows are removed by the maintenance cron (see 1300_scheduling.sql).
create or replace function private.prune_rate_limits()
returns void
language sql
security definer
set search_path = ''
as $$
  delete from private.rate_limits where window_start < now() - interval '1 day';
$$;
