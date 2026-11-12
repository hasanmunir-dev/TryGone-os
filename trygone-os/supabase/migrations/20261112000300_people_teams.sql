-- =============================================================================
-- TryGone OS — 0300 People, departments and teams
--
-- Person profiles are per organization (a user can be an employee in one org
-- and a mentor in another). They extend organization_memberships; the global
-- `profiles` row holds name/avatar. Composite FKs to
-- organization_memberships (organization_id, user_id) guarantee every person
-- row belongs to a member of the same organization.
-- =============================================================================

create type public.employment_type as enum ('full_time', 'part_time', 'contract', 'internship', 'volunteer');
create type public.team_role as enum ('lead', 'member');

-- -----------------------------------------------------------------------------
-- Departments and teams
-- -----------------------------------------------------------------------------
create table public.departments (
  id               uuid primary key default gen_random_uuid(),
  organization_id  uuid not null references public.organizations (id) on delete cascade,
  parent_id        uuid,
  name             text not null check (char_length(name) between 2 and 80),
  slug             text not null check (slug ~ '^[a-z0-9-]{2,60}$'),
  description      text,
  head_user_id     uuid,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  archived_at      timestamptz,
  unique (organization_id, slug),
  unique (id, organization_id),
  foreign key (parent_id, organization_id) references public.departments (id, organization_id),
  foreign key (organization_id, head_user_id) references public.organization_memberships (organization_id, user_id) on delete set null (head_user_id)
);

create table public.teams (
  id               uuid primary key default gen_random_uuid(),
  organization_id  uuid not null references public.organizations (id) on delete cascade,
  department_id    uuid,
  name             text not null check (char_length(name) between 2 and 80),
  slug             text not null check (slug ~ '^[a-z0-9-]{2,60}$'),
  description      text,
  is_private       boolean not null default false,
  created_by       uuid references auth.users (id) on delete set null,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  archived_at      timestamptz,
  unique (organization_id, slug),
  unique (id, organization_id),
  foreign key (department_id, organization_id) references public.departments (id, organization_id)
);
create index teams_department_idx on public.teams (department_id);

create table public.team_members (
  team_id          uuid not null,
  organization_id  uuid not null,
  user_id          uuid not null,
  role             public.team_role not null default 'member',
  added_by         uuid references auth.users (id) on delete set null,
  created_at       timestamptz not null default now(),
  primary key (team_id, user_id),
  foreign key (team_id, organization_id) references public.teams (id, organization_id) on delete cascade,
  foreign key (organization_id, user_id) references public.organization_memberships (organization_id, user_id) on delete cascade
);
create index team_members_user_idx on public.team_members (user_id);

alter table public.organization_invitations
  add foreign key (team_id, organization_id) references public.teams (id, organization_id) on delete set null (team_id);

-- -----------------------------------------------------------------------------
-- Person profiles (one table per kind; a member may have several kinds)
-- -----------------------------------------------------------------------------
create table public.employee_profiles (
  organization_id  uuid not null,
  user_id          uuid not null,
  employee_code    text,
  job_title        text,
  department_id    uuid,
  manager_user_id  uuid,
  employment_type  public.employment_type not null default 'full_time',
  executive_title  text,              -- CEO, CFO, COO … (display only; access comes from roles)
  work_location    text,
  start_date       date,
  end_date         date,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  primary key (organization_id, user_id),
  unique (organization_id, employee_code),
  foreign key (organization_id, user_id) references public.organization_memberships (organization_id, user_id) on delete cascade,
  foreign key (department_id, organization_id) references public.departments (id, organization_id),
  foreign key (organization_id, manager_user_id) references public.organization_memberships (organization_id, user_id) on delete set null (manager_user_id)
);
create index employee_profiles_manager_idx on public.employee_profiles (organization_id, manager_user_id);

create table public.intern_profiles (
  organization_id  uuid not null,
  user_id          uuid not null,
  institution      text,
  degree           text,
  graduation_year  smallint check (graduation_year between 1950 and 2100),
  department_id    uuid,
  start_date       date,
  end_date         date,
  status           text not null default 'active' check (status in ('onboarding', 'active', 'completed', 'withdrawn', 'alumni')),
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  primary key (organization_id, user_id),
  foreign key (organization_id, user_id) references public.organization_memberships (organization_id, user_id) on delete cascade,
  foreign key (department_id, organization_id) references public.departments (id, organization_id)
);

create table public.student_profiles (
  organization_id  uuid not null,
  user_id          uuid not null,
  institution      text,
  degree           text,
  graduation_year  smallint check (graduation_year between 1950 and 2100),
  status           text not null default 'active' check (status in ('active', 'completed', 'withdrawn', 'alumni')),
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  primary key (organization_id, user_id),
  foreign key (organization_id, user_id) references public.organization_memberships (organization_id, user_id) on delete cascade
);

create table public.trainer_profiles (
  organization_id  uuid not null,
  user_id          uuid not null,
  expertise        text[] not null default '{}',
  bio              text,
  max_batches      smallint,
  is_active        boolean not null default true,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  primary key (organization_id, user_id),
  foreign key (organization_id, user_id) references public.organization_memberships (organization_id, user_id) on delete cascade
);

create table public.mentor_profiles (
  organization_id  uuid not null,
  user_id          uuid not null,
  focus_areas      text[] not null default '{}',
  bio              text,
  availability     text,
  capacity         smallint not null default 5,
  is_accepting     boolean not null default true,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  primary key (organization_id, user_id),
  foreign key (organization_id, user_id) references public.organization_memberships (organization_id, user_id) on delete cascade
);

-- Triggers
do $$
declare t text;
begin
  foreach t in array array['departments','teams','employee_profiles','intern_profiles','student_profiles','trainer_profiles','mentor_profiles'] loop
    execute format('create trigger %1$s_updated_at before update on public.%1$s for each row execute function private.set_updated_at()', t);
    execute format('create trigger %1$s_lock_org before update on public.%1$s for each row execute function private.lock_organization_id()', t);
  end loop;
end $$;

-- -----------------------------------------------------------------------------
-- Helpers
-- -----------------------------------------------------------------------------
create or replace function private.my_team_ids()
returns setof uuid
language sql
stable
security definer
set search_path = ''
as $$
  select tm.team_id
  from public.team_members tm
  join public.organization_memberships m
    on m.organization_id = tm.organization_id and m.user_id = tm.user_id and m.status = 'active'
  where tm.user_id = (select auth.uid());
$$;

create or replace function private.my_led_team_ids()
returns setof uuid
language sql
stable
security definer
set search_path = ''
as $$
  select tm.team_id
  from public.team_members tm
  join public.organization_memberships m
    on m.organization_id = tm.organization_id and m.user_id = tm.user_id and m.status = 'active'
  where tm.user_id = (select auth.uid()) and tm.role = 'lead';
$$;

-- Accepting an invitation creates the matching person profile and team seat.
create or replace function private.after_invitation_accepted(p_invitation public.organization_invitations, p_user uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  case p_invitation.person_kind
    when 'employee' then
      insert into public.employee_profiles (organization_id, user_id) values (p_invitation.organization_id, p_user) on conflict do nothing;
    when 'intern' then
      insert into public.intern_profiles (organization_id, user_id, status) values (p_invitation.organization_id, p_user, 'onboarding') on conflict do nothing;
    when 'student' then
      insert into public.student_profiles (organization_id, user_id) values (p_invitation.organization_id, p_user) on conflict do nothing;
    when 'trainer' then
      insert into public.trainer_profiles (organization_id, user_id) values (p_invitation.organization_id, p_user) on conflict do nothing;
    when 'mentor' then
      insert into public.mentor_profiles (organization_id, user_id) values (p_invitation.organization_id, p_user) on conflict do nothing;
    else
      null;
  end case;

  if p_invitation.team_id is not null then
    insert into public.team_members (team_id, organization_id, user_id, added_by)
    values (p_invitation.team_id, p_invitation.organization_id, p_user, p_invitation.invited_by)
    on conflict do nothing;
  end if;
end;
$$;

-- -----------------------------------------------------------------------------
-- RLS
-- -----------------------------------------------------------------------------
alter table public.departments       enable row level security;
alter table public.teams             enable row level security;
alter table public.team_members      enable row level security;
alter table public.employee_profiles enable row level security;
alter table public.intern_profiles   enable row level security;
alter table public.student_profiles  enable row level security;
alter table public.trainer_profiles  enable row level security;
alter table public.mentor_profiles   enable row level security;

create policy "departments: members read" on public.departments for select to authenticated
  using (organization_id in (select private.my_org_ids()));
create policy "departments: manage" on public.departments for all to authenticated
  using (organization_id in (select private.orgs_with_permission('departments.manage')))
  with check (organization_id in (select private.orgs_with_permission('departments.manage')));

create policy "teams: members read public teams and their own" on public.teams for select to authenticated
  using (
    organization_id in (select private.my_org_ids())
    and (not is_private or id in (select private.my_team_ids())
         or organization_id in (select private.orgs_with_permission('teams.manage')))
  );
create policy "teams: manage" on public.teams for all to authenticated
  using (organization_id in (select private.orgs_with_permission('teams.manage')))
  with check (organization_id in (select private.orgs_with_permission('teams.manage')));
create policy "teams: leads update their team" on public.teams for update to authenticated
  using (id in (select private.my_led_team_ids()))
  with check (id in (select private.my_led_team_ids()));

create policy "team_members: read where team is visible" on public.team_members for select to authenticated
  using (team_id in (select id from public.teams));  -- inherits teams RLS
create policy "team_members: manage" on public.team_members for all to authenticated
  using (organization_id in (select private.orgs_with_permission('teams.manage')) or team_id in (select private.my_led_team_ids()))
  with check (organization_id in (select private.orgs_with_permission('teams.manage')) or team_id in (select private.my_led_team_ids()));

-- Person profiles: the whole org sees the directory card; HR/members.manage edit.
do $$
declare t text;
begin
  foreach t in array array['employee_profiles','intern_profiles','student_profiles','trainer_profiles','mentor_profiles'] loop
    execute format($f$
      create policy "%1$s: members read" on public.%1$s for select to authenticated
        using (organization_id in (select private.my_org_ids()));
      create policy "%1$s: manage" on public.%1$s for all to authenticated
        using (organization_id in (select private.orgs_with_permission('members.manage'))
               or organization_id in (select private.orgs_with_permission('hr.manage')))
        with check (organization_id in (select private.orgs_with_permission('members.manage'))
               or organization_id in (select private.orgs_with_permission('hr.manage')));
    $f$, t);
  end loop;
end $$;

-- Trainers and mentors keep their own public-facing bio current.
create policy "trainer_profiles: self update" on public.trainer_profiles for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy "mentor_profiles: self update" on public.mentor_profiles for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
