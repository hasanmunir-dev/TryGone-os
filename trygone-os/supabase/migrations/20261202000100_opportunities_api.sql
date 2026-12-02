-- =============================================================================
-- TryGone OS — 20261202000100 Opportunities (careers, internships, programs,
--                              workshops) and the public API that serves them
--
-- Requires 20261112000100 … 20261201000200.
--
-- 1. Permissions
-- 2. listings: one table for every kind. Kind-specific facts live in `details`.
-- 3. listing_applications: applications and registrations, CV kept in Drive
-- 4. api_keys: per organization. Only a SHA-256 of the key is stored.
-- 5. Staff RPCs: create / revoke a key
-- 6. Public API RPCs. Callable by the service role only. Each one is given the
--    key's hash and works out the organization from it, so a request can never
--    reach another organization's data, whatever the Next.js route does.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. Permissions
-- -----------------------------------------------------------------------------
insert into public.permissions (key, domain, description, is_sensitive) values
  ('opportunities.manage',       'recruitment', 'Create and edit careers, internships, programs and workshops', false),
  ('opportunities.applications', 'recruitment', 'See and process applications and registrations, including CVs', true),
  ('api_keys.manage',            'recruitment', 'Create and revoke API keys for the organization''s websites', true)
on conflict (key) do update
  set domain = excluded.domain, description = excluded.description, is_sensitive = excluded.is_sensitive;

create or replace function private.grant_recruitment_defaults(p_org uuid)
returns void
language sql
security definer
set search_path = ''
as $$
  insert into public.role_permissions (role_id, organization_id, permission_key)
  select r.id, p_org, p.key
    from public.roles r
    join (values
      ('hr_manager',      array['opportunities.manage', 'opportunities.applications']),
      ('program_manager', array['opportunities.manage', 'opportunities.applications'])
    ) as d(role_key, perms) on d.role_key = r.key
   cross join lateral unnest(d.perms) as p(key)
   where r.organization_id = p_org and r.is_system
  on conflict do nothing;
$$;
revoke execute on function private.grant_recruitment_defaults(uuid) from public, anon, authenticated;

create or replace function private.seed_default_roles(p_org uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform private.seed_internal_roles(p_org);
  perform private.ensure_client_role(p_org);
  perform private.grant_all_to_admin(p_org);
  perform private.grant_recruitment_defaults(p_org);
end;
$$;

do $$
declare o record;
begin
  for o in select id from public.organizations loop
    perform private.grant_all_to_admin(o.id);
    perform private.grant_recruitment_defaults(o.id);
  end loop;
end $$;

-- -----------------------------------------------------------------------------
-- 2. Listings
-- -----------------------------------------------------------------------------
create table if not exists public.listings (
  id                 uuid primary key default gen_random_uuid(),
  organization_id    uuid not null references public.organizations (id) on delete cascade,
  kind               text not null check (kind in ('career', 'internship', 'opportunity', 'program', 'workshop')),
  slug               text not null check (slug ~ '^[a-z0-9][a-z0-9-]{1,78}[a-z0-9]$'),
  title              text not null check (char_length(title) between 2 and 160),
  summary            text not null check (char_length(summary) between 1 and 2000),
  status             text not null default 'draft' check (status in ('draft', 'published', 'archived')),
  availability       text not null default 'open' check (availability in ('open', 'opening_soon', 'closed')),
  department         text check (char_length(department) <= 80),
  employment_type    text check (char_length(employment_type) <= 80),   -- Internship, Team role, Project-based …
  arrangement        text check (arrangement in ('Remote', 'Hybrid', 'On-site')),
  location           text check (char_length(location) <= 160),
  duration           text check (char_length(duration) <= 80),
  commitment         text check (char_length(commitment) <= 80),
  requirements_short text check (char_length(requirements_short) <= 240),
  responsibilities   text[] not null default '{}' check (cardinality(responsibilities) <= 30),
  requirements       text[] not null default '{}' check (cardinality(requirements) <= 30),
  nice_to_have       text[] not null default '{}' check (cardinality(nice_to_have) <= 30),
  outcomes           text[] not null default '{}' check (cardinality(outcomes) <= 30),
  starts_on          date,                       -- workshops and programs
  apply_by           date,                       -- applications close after this day
  seats              integer check (seats > 0),
  details            jsonb not null default '{}'::jsonb check (jsonb_typeof(details) = 'object' and pg_column_size(details) < 8000),
  published_at       timestamptz,
  created_by         uuid default auth.uid() references auth.users (id) on delete set null,
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now(),
  unique (organization_id, slug),
  unique (id, organization_id),
  check (kind <> 'workshop' or status <> 'published' or starts_on is not null)
);
create index if not exists listings_org_kind_idx on public.listings (organization_id, kind, status);

drop trigger if exists listings_updated_at on public.listings;
create trigger listings_updated_at before update on public.listings
  for each row execute function private.set_updated_at();
drop trigger if exists listings_lock_org on public.listings;
create trigger listings_lock_org before update on public.listings
  for each row execute function private.lock_organization_id();

create or replace function private.listing_published_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.status = 'published' and (tg_op = 'INSERT' or old.status is distinct from 'published') then
    new.published_at := coalesce(new.published_at, now());
  end if;
  if tg_op = 'UPDATE' and new.kind is distinct from old.kind then
    raise exception 'A listing''s kind cannot be changed. Create a new one instead.' using errcode = '22023';
  end if;
  return new;
end;
$$;
drop trigger if exists listings_published_at on public.listings;
create trigger listings_published_at before insert or update on public.listings
  for each row execute function private.listing_published_at();

-- Whether people can apply right now: published, marked open, not past its deadline,
-- and for a workshop not already held.
create or replace function private.listing_is_open(p_listing public.listings)
returns boolean
language sql
stable
set search_path = ''
as $$
  select p_listing.status = 'published'
     and p_listing.availability = 'open'
     and (p_listing.apply_by is null or p_listing.apply_by >= current_date)
     and (p_listing.kind <> 'workshop' or p_listing.starts_on >= current_date);
$$;

-- -----------------------------------------------------------------------------
-- 3. Applications and registrations
-- -----------------------------------------------------------------------------
create table if not exists public.listing_applications (
  id               uuid primary key default gen_random_uuid(),
  organization_id  uuid not null,
  listing_id       uuid not null,
  full_name        text not null check (char_length(full_name) between 2 and 120),
  email            text not null check (email = lower(email) and email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' and char_length(email) <= 254),
  phone            text check (char_length(phone) <= 40),
  answers          jsonb not null default '{}'::jsonb check (jsonb_typeof(answers) = 'object' and pg_column_size(answers) < 20000),
  resume_url       text check (resume_url like 'https://%'),
  resume_file_id   text check (resume_file_id ~ '^[A-Za-z0-9_-]{10,200}$'),
  resume_name      text check (char_length(resume_name) <= 200),
  status           text not null default 'new' check (status in ('new', 'reviewing', 'shortlisted', 'accepted', 'rejected')),
  notes            text check (char_length(notes) <= 4000),             -- internal
  reviewed_by      uuid references auth.users (id) on delete set null,
  reviewed_at      timestamptz,
  api_key_id       uuid,
  source_origin    text check (char_length(source_origin) <= 200),
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  unique (listing_id, email),
  foreign key (listing_id, organization_id) references public.listings (id, organization_id) on delete cascade
);
create index if not exists listing_applications_org_idx on public.listing_applications (organization_id, created_at desc);
create index if not exists listing_applications_listing_idx on public.listing_applications (listing_id, status);

drop trigger if exists listing_applications_updated_at on public.listing_applications;
create trigger listing_applications_updated_at before update on public.listing_applications
  for each row execute function private.set_updated_at();

-- Staff can only decide and take notes. What the applicant sent stays as sent.
create or replace function private.guard_listing_application()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if private.is_trusted() then
    return new;
  end if;
  if (new.organization_id, new.listing_id, new.full_name, new.email, new.phone, new.answers,
      new.resume_url, new.resume_file_id, new.resume_name, new.api_key_id, new.source_origin, new.created_at)
     is distinct from
     (old.organization_id, old.listing_id, old.full_name, old.email, old.phone, old.answers,
      old.resume_url, old.resume_file_id, old.resume_name, old.api_key_id, old.source_origin, old.created_at) then
    raise exception 'An application cannot be edited, only decided on' using errcode = '42501';
  end if;
  if new.status is distinct from old.status then
    new.reviewed_by := (select auth.uid());
    new.reviewed_at := now();
  else
    new.reviewed_by := old.reviewed_by;
    new.reviewed_at := old.reviewed_at;
  end if;
  return new;
end;
$$;
drop trigger if exists listing_applications_guard on public.listing_applications;
create trigger listing_applications_guard before update on public.listing_applications
  for each row execute function private.guard_listing_application();

-- -----------------------------------------------------------------------------
-- 4. API keys
--    publishable (tgpk_): safe to put in a website's page. Reads published
--                         listings and submits applications. Can be limited to
--                         the website addresses it may be used from.
--    secret      (tgsk_): server side only. Also reads applications and CVs.
-- -----------------------------------------------------------------------------
create table if not exists public.api_keys (
  id               uuid primary key default gen_random_uuid(),
  organization_id  uuid not null references public.organizations (id) on delete cascade,
  name             text not null check (char_length(name) between 2 and 80),
  kind             text not null check (kind in ('publishable', 'secret')),
  prefix           text not null,                       -- first characters, to recognise the key
  key_hash         text not null unique,
  allowed_origins  text[] not null default '{}' check (cardinality(allowed_origins) <= 20),
  created_by       uuid default auth.uid() references auth.users (id) on delete set null,
  created_at       timestamptz not null default now(),
  last_used_at     timestamptz,
  expires_at       timestamptz,
  revoked_at       timestamptz
);
create index if not exists api_keys_org_idx on public.api_keys (organization_id, created_at desc);

-- -----------------------------------------------------------------------------
-- Row level security
-- -----------------------------------------------------------------------------
alter table public.listings             enable row level security;
alter table public.listing_applications enable row level security;
alter table public.api_keys             enable row level security;

drop policy if exists "listings: staff read" on public.listings;
create policy "listings: staff read" on public.listings for select to authenticated
  using (organization_id in (select private.orgs_with_permission('opportunities.manage'))
      or organization_id in (select private.orgs_with_permission('opportunities.applications')));
drop policy if exists "listings: manage insert" on public.listings;
create policy "listings: manage insert" on public.listings for insert to authenticated
  with check (organization_id in (select private.orgs_with_permission('opportunities.manage')));
drop policy if exists "listings: manage update" on public.listings;
create policy "listings: manage update" on public.listings for update to authenticated
  using (organization_id in (select private.orgs_with_permission('opportunities.manage')))
  with check (organization_id in (select private.orgs_with_permission('opportunities.manage')));
-- A listing with applications is archived, not deleted: its CVs are in Drive.
drop policy if exists "listings: manage delete" on public.listings;
create policy "listings: manage delete" on public.listings for delete to authenticated
  using (organization_id in (select private.orgs_with_permission('opportunities.manage'))
         and not exists (select 1 from public.listing_applications a where a.listing_id = listings.id));

drop policy if exists "listing_applications: staff read" on public.listing_applications;
create policy "listing_applications: staff read" on public.listing_applications for select to authenticated
  using (organization_id in (select private.orgs_with_permission('opportunities.applications')));
drop policy if exists "listing_applications: staff decide" on public.listing_applications;
create policy "listing_applications: staff decide" on public.listing_applications for update to authenticated
  using (organization_id in (select private.orgs_with_permission('opportunities.applications')))
  with check (organization_id in (select private.orgs_with_permission('opportunities.applications')));
drop policy if exists "listing_applications: staff delete" on public.listing_applications;
create policy "listing_applications: staff delete" on public.listing_applications for delete to authenticated
  using (organization_id in (select private.orgs_with_permission('opportunities.applications')));

drop policy if exists "api_keys: managers read" on public.api_keys;
create policy "api_keys: managers read" on public.api_keys for select to authenticated
  using (organization_id in (select private.orgs_with_permission('api_keys.manage')));

-- Audit trail (who changed what). Applications are logged when decided or removed.
drop trigger if exists listings_audit on public.listings;
create trigger listings_audit after insert or update or delete on public.listings
  for each row execute function private.audit_row('recruitment');
drop trigger if exists listing_applications_audit on public.listing_applications;
create trigger listing_applications_audit after update or delete on public.listing_applications
  for each row execute function private.audit_row('recruitment');
drop trigger if exists api_keys_audit on public.api_keys;
create trigger api_keys_audit after insert or update or delete on public.api_keys
  for each row execute function private.audit_row('recruitment');

-- -----------------------------------------------------------------------------
-- 5. Staff RPCs for keys. The raw key exists only in the reply to create_api_key.
-- -----------------------------------------------------------------------------
create or replace function public.create_api_key(
  p_organization_id uuid,
  p_name            text,
  p_kind            text,
  p_origins         text[] default '{}'
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user    uuid := (select auth.uid());
  v_raw     text;
  v_id      uuid;
  v_origin  text;
  v_origins text[] := '{}';
begin
  if v_user is null or p_organization_id not in (select private.orgs_with_permission('api_keys.manage')) then
    raise exception 'You don''t have permission to do that.' using errcode = '42501';
  end if;
  if p_kind not in ('publishable', 'secret') then
    raise exception 'Choose a key type.' using errcode = '22023';
  end if;
  if char_length(trim(coalesce(p_name, ''))) < 2 then
    raise exception 'Give the key a name, such as "Careers website".' using errcode = '22023';
  end if;
  perform private.check_rate_limit('create_api_key:' || v_user, 20, interval '1 hour');
  if (select count(*) from public.api_keys where organization_id = p_organization_id and revoked_at is null) >= 10 then
    raise exception 'An organization can have 10 active keys. Revoke one first.' using errcode = '22023';
  end if;

  -- Website addresses, as scheme + host (+ port): https://careers.example.com
  foreach v_origin in array coalesce(p_origins, '{}') loop
    v_origin := lower(trim(both '/' from trim(v_origin)));
    continue when v_origin = '';
    if v_origin !~ '^https?://[a-z0-9.-]+(:[0-9]{1,5})?$' then
      raise exception '"%" isn''t a website address. Use the form https://example.com.', v_origin using errcode = '22023';
    end if;
    v_origins := v_origins || v_origin;
  end loop;
  if p_kind = 'secret' and cardinality(v_origins) > 0 then
    raise exception 'Secret keys are for servers and are not limited by website address.' using errcode = '22023';
  end if;

  v_raw := case p_kind when 'secret' then 'tgsk_' else 'tgpk_' end || private.new_token();
  insert into public.api_keys (organization_id, name, kind, prefix, key_hash, allowed_origins, created_by)
  values (p_organization_id, trim(p_name), p_kind, left(v_raw, 11), private.hash_token(v_raw), v_origins, v_user)
  returning id into v_id;

  return jsonb_build_object('id', v_id, 'key', v_raw, 'prefix', left(v_raw, 11));
end;
$$;
revoke execute on function public.create_api_key(uuid, text, text, text[]) from public, anon;
grant execute on function public.create_api_key(uuid, text, text, text[]) to authenticated;

create or replace function public.revoke_api_key(p_key_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_org uuid;
begin
  select organization_id into v_org from public.api_keys where id = p_key_id;
  if v_org is null or v_org not in (select private.orgs_with_permission('api_keys.manage')) then
    raise exception 'You don''t have permission to do that.' using errcode = '42501';
  end if;
  update public.api_keys set revoked_at = now() where id = p_key_id and revoked_at is null;
end;
$$;
revoke execute on function public.revoke_api_key(uuid) from public, anon;
grant execute on function public.revoke_api_key(uuid) to authenticated;

-- -----------------------------------------------------------------------------
-- 6. Public API
-- -----------------------------------------------------------------------------

-- Resolves a key to its organization, or fails. The only way in.
--   p_need: 'read' (listings), 'apply' (submit), 'applications' (secret keys only)
create or replace function private.api_key(p_hash text, p_need text)
returns public.api_keys
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_key public.api_keys;
begin
  select * into v_key from public.api_keys where key_hash = p_hash;
  if not found or v_key.revoked_at is not null or (v_key.expires_at is not null and v_key.expires_at < now()) then
    raise exception 'Invalid API key.' using errcode = 'P0401';
  end if;
  if not exists (select 1 from public.organizations o
                  where o.id = v_key.organization_id and o.suspended_at is null and o.deleted_at is null) then
    raise exception 'This organization''s API access is turned off.' using errcode = 'P0403';
  end if;
  if p_need = 'applications' and v_key.kind <> 'secret' then
    raise exception 'This needs a secret key. Publishable keys can''t read applications.' using errcode = 'P0403';
  end if;
  return v_key;
end;
$$;
revoke execute on function private.api_key(text, text) from public, anon, authenticated;

-- The first call of every API request: checks the key, where the request comes
-- from, and how often the key is used. Returns what the server needs to answer.
--   p_origin: the browser's Origin header, when there is one.
create or replace function public.api_authenticate(p_hash text, p_need text default 'read', p_origin text default null)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_key public.api_keys := private.api_key(p_hash, p_need);
  v_org public.organizations;
begin
  if p_origin is not null and p_origin <> '' then
    -- A secret key in a web page is a leaked key.
    if v_key.kind = 'secret' then
      raise exception 'Secret keys must only be used from a server, never in a web page.' using errcode = 'P0403';
    end if;
    if cardinality(v_key.allowed_origins) > 0 and lower(p_origin) <> all (v_key.allowed_origins) then
      raise exception 'This key can''t be used from that website.' using errcode = 'P0403';
    end if;
  end if;
  perform private.check_rate_limit('api:' || v_key.id, 600, interval '1 minute');
  if v_key.last_used_at is null or v_key.last_used_at < now() - interval '5 minutes' then
    update public.api_keys set last_used_at = now() where id = v_key.id;
  end if;
  select * into v_org from public.organizations where id = v_key.organization_id;
  return jsonb_build_object(
    'key_id', v_key.id,
    'kind', v_key.kind,
    'origins', to_jsonb(v_key.allowed_origins),
    'organization_name', v_org.name,
    'organization_slug', v_org.slug);
end;
$$;

-- What the world may know about a listing.
create or replace function private.listing_json(p_listing public.listings)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_strip_nulls(jsonb_build_object(
    'id', p_listing.id,
    'kind', p_listing.kind,
    'slug', p_listing.slug,
    'title', p_listing.title,
    'summary', p_listing.summary,
    'department', p_listing.department,
    'type', p_listing.employment_type,
    'arrangement', p_listing.arrangement,
    'location', p_listing.location,
    'duration', p_listing.duration,
    'commitment', p_listing.commitment,
    'requirements_short', p_listing.requirements_short,
    'responsibilities', to_jsonb(p_listing.responsibilities),
    'requirements', to_jsonb(p_listing.requirements),
    'nice_to_have', to_jsonb(p_listing.nice_to_have),
    'outcomes', to_jsonb(p_listing.outcomes),
    'starts_on', p_listing.starts_on,
    'apply_by', p_listing.apply_by,
    'seats', p_listing.seats,
    'seats_left', case when p_listing.seats is null then null
                       else greatest(p_listing.seats - (select count(*) from public.listing_applications a
                                                         where a.listing_id = p_listing.id and a.status <> 'rejected'), 0) end,
    'details', p_listing.details,
    'availability', case
        when p_listing.availability = 'open' and not private.listing_is_open(p_listing) then 'closed'
        else p_listing.availability end,
    'accepting_applications', private.listing_is_open(p_listing),
    'phase', case when p_listing.kind = 'workshop'
                  then case when p_listing.starts_on >= current_date then 'upcoming' else 'past' end end,
    'published_at', p_listing.published_at,
    'updated_at', p_listing.updated_at
  ));
$$;
revoke execute on function private.listing_json(public.listings) from public, anon, authenticated;

-- Published listings of the key's organization.
create or replace function public.api_listings(
  p_hash         text,
  p_kind         text default null,
  p_availability text default null,
  p_department   text default null,
  p_phase        text default null,
  p_limit        integer default 50,
  p_offset       integer default 0
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_key   public.api_keys := private.api_key(p_hash, 'read');
  v_limit integer := least(greatest(coalesce(p_limit, 50), 1), 100);
  v_skip  integer := greatest(coalesce(p_offset, 0), 0);
begin
  return (
    with matching as (
      select l.id, l.kind, l.starts_on, l.published_at, private.listing_json(l) as j
        from public.listings l
       where l.organization_id = v_key.organization_id
         and l.status = 'published'
         and (p_kind is null or l.kind = p_kind)
         and (p_department is null or l.department = p_department)
    ),
    filtered as (
      select * from matching
       where (p_availability is null or j ->> 'availability' = p_availability)
         and (p_phase is null or j ->> 'phase' = p_phase)
    ),
    ordered as (
      select f.*, row_number() over (
               order by case when f.kind = 'workshop' and f.starts_on >= current_date then 0 else 1 end,
                        case when f.kind = 'workshop' and f.starts_on >= current_date then f.starts_on end asc,
                        case when f.kind = 'workshop' then f.starts_on end desc,
                        case f.j ->> 'availability' when 'open' then 0 when 'opening_soon' then 1 else 2 end,
                        f.published_at desc, f.id) as rn
        from filtered f
    )
    select jsonb_build_object(
             'total', (select count(*) from filtered),
             'data', coalesce((select jsonb_agg(o.j order by o.rn) from ordered o
                                where o.rn > v_skip and o.rn <= v_skip + v_limit), '[]'::jsonb)));
end;
$$;

-- One listing, by slug or id.
create or replace function public.api_listing(p_hash text, p_ref text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_key public.api_keys := private.api_key(p_hash, 'read');
  v_row public.listings;
begin
  select * into v_row from public.listings l
   where l.organization_id = v_key.organization_id and l.status = 'published'
     and (l.slug = p_ref or l.id::text = p_ref);
  if not found then
    raise exception 'Listing not found.' using errcode = 'P0002';
  end if;
  return private.listing_json(v_row);
end;
$$;

-- Records an application or registration (without its file).
create or replace function public.api_submit_application(
  p_hash      text,
  p_listing   text,
  p_full_name text,
  p_email     text,
  p_phone     text,
  p_answers   jsonb,
  p_origin    text default null,
  p_client    text default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_key     public.api_keys := private.api_key(p_hash, 'apply');
  v_listing public.listings;
  v_email   text := lower(trim(coalesce(p_email, '')));
  v_id      uuid;
  v_org     public.organizations;
  v_user    uuid;
  v_noun    text;
begin
  select * into v_listing from public.listings l
   where l.organization_id = v_key.organization_id and l.status = 'published'
     and (l.slug = p_listing or l.id::text = p_listing);
  if not found then
    raise exception 'Listing not found.' using errcode = 'P0002';
  end if;
  if not private.listing_is_open(v_listing) then
    raise exception 'This is not accepting applications.' using errcode = 'P0403';
  end if;
  if v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' or char_length(v_email) > 254 then
    raise exception 'Enter a valid email address.' using errcode = '22023';
  end if;
  if char_length(trim(coalesce(p_full_name, ''))) < 2 then
    raise exception 'Enter your full name.' using errcode = '22023';
  end if;

  -- per key, per person: stops one script filling the inbox
  perform private.check_rate_limit('apply:' || v_key.id || ':' || coalesce(nullif(p_client, ''), 'unknown'), 15, interval '1 hour');
  perform private.check_rate_limit('apply-email:' || v_listing.id || ':' || v_email, 5, interval '1 hour');

  if v_listing.seats is not null
     and (select count(*) from public.listing_applications a where a.listing_id = v_listing.id and a.status <> 'rejected') >= v_listing.seats then
    raise exception 'This session is full.' using errcode = 'P0403';
  end if;
  if exists (select 1 from public.listing_applications a where a.listing_id = v_listing.id and a.email = v_email) then
    raise exception 'This email address has already been used here.' using errcode = '23505';
  end if;

  insert into public.listing_applications
    (organization_id, listing_id, full_name, email, phone, answers, api_key_id, source_origin)
  values
    (v_key.organization_id, v_listing.id, trim(p_full_name), v_email, nullif(trim(coalesce(p_phone, '')), ''),
     coalesce(p_answers, '{}'::jsonb), v_key.id, left(p_origin, 200))
  returning id into v_id;

  -- Tell the people who handle applications.
  select * into v_org from public.organizations where id = v_key.organization_id;
  v_noun := case v_listing.kind when 'workshop' then 'registration' else 'application' end;
  for v_user in
    select distinct m.user_id
      from public.organization_memberships m
      join public.membership_roles mr on mr.membership_id = m.id
      join public.roles r on r.id = mr.role_id
     where m.organization_id = v_key.organization_id and m.status = 'active' and not r.is_external
       and (r.grants_all or exists (select 1 from public.role_permissions rp
                                     where rp.role_id = r.id and rp.permission_key = 'opportunities.applications'))
  loop
    perform private.notify(v_user, v_key.organization_id, 'academy', 'opportunities.' || v_noun,
      'New ' || v_noun || ': ' || v_listing.title, trim(p_full_name),
      '/o/' || v_org.slug || '/opportunities/applications/' || v_id,
      jsonb_build_object('application_id', v_id, 'listing_id', v_listing.id));
  end loop;

  return jsonb_build_object(
    'application_id', v_id,
    'listing_id', v_listing.id,
    'listing_slug', v_listing.slug,
    'listing_title', v_listing.title,
    'kind', v_listing.kind,
    'organization_id', v_key.organization_id,
    'organization_name', v_org.name,
    'organization_slug', v_org.slug);
end;
$$;

-- The server has saved the CV to Drive: record where.
create or replace function public.api_attach_resume(
  p_hash text, p_application_id uuid, p_file_id text, p_url text, p_name text
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_key public.api_keys := private.api_key(p_hash, 'apply');
begin
  update public.listing_applications
     set resume_file_id = p_file_id, resume_url = p_url, resume_name = left(p_name, 200)
   where id = p_application_id and organization_id = v_key.organization_id and resume_file_id is null;
  if not found then
    raise exception 'Application not found.' using errcode = 'P0002';
  end if;
end;
$$;

-- The upload failed: take the half-made application back so the person can retry.
create or replace function public.api_discard_application(p_hash text, p_application_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_key public.api_keys := private.api_key(p_hash, 'apply');
begin
  delete from public.listing_applications
   where id = p_application_id and organization_id = v_key.organization_id
     and api_key_id = v_key.id and resume_file_id is null and created_at > now() - interval '15 minutes';
end;
$$;

create or replace function private.application_json(p_app public.listing_applications)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_strip_nulls(jsonb_build_object(
    'id', p_app.id,
    'listing', (select jsonb_build_object('id', l.id, 'slug', l.slug, 'title', l.title, 'kind', l.kind)
                  from public.listings l where l.id = p_app.listing_id),
    'full_name', p_app.full_name,
    'email', p_app.email,
    'phone', p_app.phone,
    'answers', p_app.answers,
    'resume_url', p_app.resume_url,
    'resume_name', p_app.resume_name,
    'status', p_app.status,
    'created_at', p_app.created_at,
    'reviewed_at', p_app.reviewed_at));
$$;
revoke execute on function private.application_json(public.listing_applications) from public, anon, authenticated;

-- Applications of the key's organization. Secret keys only.
create or replace function public.api_applications(
  p_hash    text,
  p_listing text default null,
  p_kind    text default null,
  p_status  text default null,
  p_limit   integer default 50,
  p_offset  integer default 0
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_key   public.api_keys := private.api_key(p_hash, 'applications');
  v_limit integer := least(greatest(coalesce(p_limit, 50), 1), 100);
begin
  return jsonb_build_object(
    'total', (select count(*)
                from public.listing_applications a join public.listings l on l.id = a.listing_id
               where a.organization_id = v_key.organization_id
                 and (p_listing is null or l.slug = p_listing or l.id::text = p_listing)
                 and (p_kind is null or l.kind = p_kind)
                 and (p_status is null or a.status = p_status)),
    'data', coalesce((select jsonb_agg(private.application_json(x) order by x.created_at desc, x.id)
                        from (select a.*
                                from public.listing_applications a join public.listings l on l.id = a.listing_id
                               where a.organization_id = v_key.organization_id
                                 and (p_listing is null or l.slug = p_listing or l.id::text = p_listing)
                                 and (p_kind is null or l.kind = p_kind)
                                 and (p_status is null or a.status = p_status)
                               order by a.created_at desc, a.id
                               limit v_limit offset greatest(coalesce(p_offset, 0), 0)) x), '[]'::jsonb));
end;
$$;

create or replace function public.api_application(p_hash text, p_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_key public.api_keys := private.api_key(p_hash, 'applications');
  v_row public.listing_applications;
begin
  select * into v_row from public.listing_applications where id = p_id and organization_id = v_key.organization_id;
  if not found then
    raise exception 'Application not found.' using errcode = 'P0002';
  end if;
  return private.application_json(v_row) || jsonb_build_object('resume_file_id', v_row.resume_file_id);
end;
$$;

-- -----------------------------------------------------------------------------
-- Grants. Only the server (service role) may call the API functions.
-- -----------------------------------------------------------------------------
do $$
declare
  f text;
begin
  foreach f in array array[
    'public.api_authenticate(text, text, text)',
    'public.api_listings(text, text, text, text, text, integer, integer)',
    'public.api_listing(text, text)',
    'public.api_submit_application(text, text, text, text, text, jsonb, text, text)',
    'public.api_attach_resume(text, uuid, text, text, text)',
    'public.api_discard_application(text, uuid)',
    'public.api_applications(text, text, text, text, integer, integer)',
    'public.api_application(text, uuid)'
  ] loop
    execute format('revoke execute on function %s from public, anon, authenticated', f);
    execute format('grant execute on function %s to service_role', f);
  end loop;
end $$;

revoke all on public.listings, public.listing_applications, public.api_keys from anon;
revoke truncate, references, trigger on public.listings, public.listing_applications, public.api_keys from authenticated;
-- Applications come from the API; keys from create_api_key. Neither is written directly.
revoke insert on public.listing_applications from authenticated;
revoke insert, update, delete on public.api_keys from authenticated;
-- The key hash never leaves the database for a browser session.
revoke select on public.api_keys from authenticated;
grant select (id, organization_id, name, kind, prefix, allowed_origins, created_by, created_at, last_used_at, expires_at, revoked_at)
  on public.api_keys to authenticated;
grant all on public.listings, public.listing_applications, public.api_keys to service_role;
