-- =============================================================================
-- TryGone OS — 20261130000300 Personal details
--
-- Requires 20261112000100 … 20261130000200. Safe to run again.
--
-- Date of birth, address and emergency contact. They are kept apart from
-- `profiles`, which colleagues can read: only the person and HR see these.
-- =============================================================================

create table if not exists public.profile_details (
  user_id                    uuid primary key references public.profiles (id) on delete cascade,
  date_of_birth              date check (date_of_birth between date '1900-01-01' and date '2100-01-01'),
  gender                     text check (gender in ('female', 'male', 'other', 'undisclosed')),
  address                    text check (char_length(address) <= 300),
  city                       text check (char_length(city) <= 80),
  country                    text check (char_length(country) <= 80),
  emergency_contact_name     text check (char_length(emergency_contact_name) <= 120),
  emergency_contact_relation text check (char_length(emergency_contact_relation) <= 60),
  emergency_contact_phone    text check (char_length(emergency_contact_phone) <= 40),
  created_at                 timestamptz not null default now(),
  updated_at                 timestamptz not null default now()
);

drop trigger if exists profile_details_updated_at on public.profile_details;
create trigger profile_details_updated_at before update on public.profile_details
  for each row execute function private.set_updated_at();

alter table public.profile_details enable row level security;
revoke all on public.profile_details from anon;
grant select, insert, update, delete on public.profile_details to authenticated;
grant all on public.profile_details to service_role;

drop policy if exists "profile_details: own" on public.profile_details;
create policy "profile_details: own" on public.profile_details for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

-- HR reads (never writes) the details of people in their own organization.
drop policy if exists "profile_details: hr reads" on public.profile_details;
create policy "profile_details: hr reads" on public.profile_details for select to authenticated
  using (user_id in (
    select m.user_id from public.organization_memberships m
     where m.status <> 'removed'
       and m.organization_id in (select private.orgs_with_permission('hr.view'))
  ));
