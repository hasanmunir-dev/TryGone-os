-- =============================================================================
-- TryGone OS — 0200 Identity, organizations, RBAC, invitations
--
-- Authorization model
--   * A user (auth.users / profiles) can belong to many organizations.
--   * organization_memberships links a user to an organization.
--   * Roles are per organization; a membership can hold several roles.
--   * A role either grants_all (Owner) or holds a set of permission keys.
--   * RLS policies call private.* helpers; nobody reads a "role" column.
--   * Nobody can grant a role carrying permissions they do not hold themselves.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- Profiles (one per auth user; global, not per organization)
-- -----------------------------------------------------------------------------
create table public.profiles (
  id            uuid primary key references auth.users (id) on delete cascade,
  email         text not null,
  full_name     text check (char_length(full_name) <= 120),
  display_name  text check (char_length(display_name) <= 60),
  avatar_path   text,
  phone         text,
  headline      text check (char_length(headline) <= 160),
  bio           text check (char_length(bio) <= 2000),
  timezone      text not null default 'UTC',
  locale        text not null default 'en',
  onboarded_at  timestamptz,
  last_seen_at  timestamptz,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);
create unique index profiles_email_key on public.profiles (lower(email));
create index profiles_full_name_trgm on public.profiles using gin (full_name extensions.gin_trgm_ops);

create trigger profiles_updated_at before update on public.profiles
  for each row execute function private.set_updated_at();

-- Users may edit their own profile but not their email (synced from auth.users).
create or replace function private.guard_profile_update()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if (select auth.uid()) is not null and new.email is distinct from old.email then
    raise exception 'Change your email through account settings' using errcode = '42501';
  end if;
  return new;
end;
$$;
create trigger profiles_guard before update on public.profiles
  for each row execute function private.guard_profile_update();

create or replace function private.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id, email, full_name)
  values (new.id, lower(new.email), nullif(new.raw_user_meta_data ->> 'full_name', ''))
  on conflict (id) do nothing;
  return new;
end;
$$;

create or replace function private.handle_user_email_change()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.profiles set email = lower(new.email) where id = new.id;
  return new;
end;
$$;

create trigger on_auth_user_created after insert on auth.users
  for each row execute function private.handle_new_user();
create trigger on_auth_user_email_changed after update of email on auth.users
  for each row when (old.email is distinct from new.email)
  execute function private.handle_user_email_change();

-- -----------------------------------------------------------------------------
-- Organizations
-- -----------------------------------------------------------------------------
create table public.organizations (
  id          uuid primary key default gen_random_uuid(),
  name        text not null check (char_length(name) between 2 and 120),
  slug        text not null unique check (slug ~ '^[a-z0-9](?:[a-z0-9-]{0,46}[a-z0-9])?$'),
  logo_path   text,
  website     text,
  created_by  uuid references auth.users (id) on delete set null,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  deleted_at  timestamptz
);
create trigger organizations_updated_at before update on public.organizations
  for each row execute function private.set_updated_at();

create table public.organization_settings (
  organization_id   uuid primary key references public.organizations (id) on delete cascade,
  timezone          text not null default 'UTC',
  week_starts_on    smallint not null default 1 check (week_starts_on between 0 and 6),
  default_locale    text not null default 'en',
  email_sender_name text,
  features          jsonb not null default '{}'::jsonb,
  branding          jsonb not null default '{}'::jsonb,
  updated_at        timestamptz not null default now()
);
create trigger organization_settings_updated_at before update on public.organization_settings
  for each row execute function private.set_updated_at();

create table public.organization_memberships (
  id               uuid primary key default gen_random_uuid(),
  organization_id  uuid not null references public.organizations (id) on delete cascade,
  user_id          uuid not null references auth.users (id) on delete cascade,
  status           public.membership_status not null default 'active',
  title            text check (char_length(title) <= 120),
  invited_by       uuid references auth.users (id) on delete set null,
  joined_at        timestamptz not null default now(),
  removed_at       timestamptz,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  unique (organization_id, user_id),
  unique (id, organization_id)
);
create index organization_memberships_user_idx on public.organization_memberships (user_id) where status = 'active';
create trigger organization_memberships_updated_at before update on public.organization_memberships
  for each row execute function private.set_updated_at();
create trigger organization_memberships_lock_org before update on public.organization_memberships
  for each row execute function private.lock_organization_id();

-- -----------------------------------------------------------------------------
-- Permissions catalog (global) and roles (per organization)
-- -----------------------------------------------------------------------------
create table public.permissions (
  key          text primary key check (key ~ '^[a-z_]+\.[a-z_]+$'),
  domain       text not null,
  description  text not null,
  is_sensitive boolean not null default false
);

create table public.roles (
  id               uuid primary key default gen_random_uuid(),
  organization_id  uuid not null references public.organizations (id) on delete cascade,
  key              text not null check (key ~ '^[a-z0-9_]{2,40}$'),
  name             text not null check (char_length(name) between 2 and 60),
  description      text,
  is_system        boolean not null default false,
  grants_all       boolean not null default false,
  position         integer not null default 100,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  unique (organization_id, key),
  unique (id, organization_id)
);
create trigger roles_updated_at before update on public.roles
  for each row execute function private.set_updated_at();
create trigger roles_lock_org before update on public.roles
  for each row execute function private.lock_organization_id();

create table public.role_permissions (
  role_id          uuid not null,
  organization_id  uuid not null,
  permission_key   text not null references public.permissions (key) on delete cascade,
  created_at       timestamptz not null default now(),
  primary key (role_id, permission_key),
  foreign key (role_id, organization_id) references public.roles (id, organization_id) on delete cascade
);
create index role_permissions_org_idx on public.role_permissions (organization_id);

create table public.membership_roles (
  membership_id    uuid not null,
  role_id          uuid not null,
  organization_id  uuid not null,
  assigned_by      uuid references auth.users (id) on delete set null,
  created_at       timestamptz not null default now(),
  primary key (membership_id, role_id),
  foreign key (membership_id, organization_id) references public.organization_memberships (id, organization_id) on delete cascade,
  foreign key (role_id, organization_id) references public.roles (id, organization_id) on delete cascade
);
create index membership_roles_role_idx on public.membership_roles (role_id);
create index membership_roles_org_idx on public.membership_roles (organization_id);

-- -----------------------------------------------------------------------------
-- Invitations. Raw tokens never touch a table; only hashes, in `private`.
-- -----------------------------------------------------------------------------
create table public.organization_invitations (
  id               uuid primary key default gen_random_uuid(),
  organization_id  uuid not null references public.organizations (id) on delete cascade,
  email            text not null check (email = lower(email) and email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  person_kind      public.person_kind,
  team_id          uuid,  -- FK added in 0300 once teams exist
  message          text check (char_length(message) <= 1000),
  status           public.invitation_status not null default 'pending',
  expires_at       timestamptz not null,
  invited_by       uuid references auth.users (id) on delete set null,
  accepted_by      uuid references auth.users (id) on delete set null,
  accepted_at      timestamptz,
  revoked_by       uuid references auth.users (id) on delete set null,
  revoked_at       timestamptz,
  last_sent_at     timestamptz,
  send_count       integer not null default 0,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  unique (id, organization_id)
);
create unique index organization_invitations_pending_key
  on public.organization_invitations (organization_id, email) where status = 'pending';
create index organization_invitations_email_idx on public.organization_invitations (email);
create trigger organization_invitations_updated_at before update on public.organization_invitations
  for each row execute function private.set_updated_at();

create table public.organization_invitation_roles (
  invitation_id    uuid not null,
  role_id          uuid not null,
  organization_id  uuid not null,
  primary key (invitation_id, role_id),
  foreign key (invitation_id, organization_id) references public.organization_invitations (id, organization_id) on delete cascade,
  foreign key (role_id, organization_id) references public.roles (id, organization_id) on delete cascade
);

create table private.invitation_tokens (
  invitation_id uuid primary key references public.organization_invitations (id) on delete cascade,
  token_hash    text not null unique,
  created_at    timestamptz not null default now()
);

-- =============================================================================
-- Authorization helpers. SECURITY DEFINER so they read membership tables
-- without recursing into RLS. Policies call them as `col in (select fn())`
-- so Postgres evaluates them once per query, not once per row.
-- =============================================================================
create or replace function private.user_has_permission(p_user uuid, p_org uuid, p_permission text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.organization_memberships m
    join public.membership_roles mr on mr.membership_id = m.id
    join public.roles r on r.id = mr.role_id
    where m.organization_id = p_org
      and m.user_id = p_user
      and m.status = 'active'
      and (
        r.grants_all
        or exists (select 1 from public.role_permissions rp
                   where rp.role_id = r.id and rp.permission_key = p_permission)
      )
  );
$$;

create or replace function private.has_permission(p_org uuid, p_permission text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select private.user_has_permission((select auth.uid()), p_org, p_permission);
$$;

create or replace function private.user_is_owner(p_user uuid, p_org uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.organization_memberships m
    join public.membership_roles mr on mr.membership_id = m.id
    join public.roles r on r.id = mr.role_id and r.grants_all
    where m.organization_id = p_org and m.user_id = p_user and m.status = 'active'
  );
$$;

create or replace function private.is_org_member(p_org uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.organization_memberships
    where organization_id = p_org and user_id = (select auth.uid()) and status = 'active'
  );
$$;

-- Organizations where the current user is an active member.
create or replace function private.my_org_ids()
returns setof uuid
language sql
stable
security definer
set search_path = ''
as $$
  select organization_id from public.organization_memberships
  where user_id = (select auth.uid()) and status = 'active';
$$;

-- Organizations where the current user holds a permission.
create or replace function private.orgs_with_permission(p_permission text)
returns setof uuid
language sql
stable
security definer
set search_path = ''
as $$
  select distinct m.organization_id
  from public.organization_memberships m
  join public.membership_roles mr on mr.membership_id = m.id
  join public.roles r on r.id = mr.role_id
  where m.user_id = (select auth.uid())
    and m.status = 'active'
    and (
      r.grants_all
      or exists (select 1 from public.role_permissions rp
                 where rp.role_id = r.id and rp.permission_key = p_permission)
    );
$$;

-- Users who share at least one active organization with the current user.
create or replace function private.visible_user_ids()
returns setof uuid
language sql
stable
security definer
set search_path = ''
as $$
  select (select auth.uid())
  union
  select other.user_id
  from public.organization_memberships mine
  join public.organization_memberships other on other.organization_id = mine.organization_id
  where mine.user_id = (select auth.uid())
    and mine.status = 'active'
    and other.status <> 'removed';
$$;

-- Can the current user grant this role? Owners can grant anything; everyone
-- else only roles whose permissions are a subset of their own.
create or replace function private.can_grant_role(p_role uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.roles r
    where r.id = p_role
      and (
        private.user_is_owner((select auth.uid()), r.organization_id)
        or (
          not r.grants_all
          and not exists (
            select 1 from public.role_permissions rp
            where rp.role_id = r.id
              and not private.user_has_permission((select auth.uid()), r.organization_id, rp.permission_key)
          )
        )
      )
  );
$$;

-- =============================================================================
-- Guards: escalation and "last owner" protection.
-- Guards skip when auth.uid() is null (service role / SQL editor).
-- =============================================================================
create or replace function private.assert_org_has_owner(p_org uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not exists (select 1 from public.organizations where id = p_org) then
    return; -- organization is being deleted
  end if;
  if not exists (
    select 1
    from public.organization_memberships m
    join public.membership_roles mr on mr.membership_id = m.id
    join public.roles r on r.id = mr.role_id and r.grants_all
    where m.organization_id = p_org and m.status = 'active'
  ) then
    raise exception 'An organization must keep at least one active owner' using errcode = '42501';
  end if;
end;
$$;

create or replace function private.guard_membership_roles()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if private.is_trusted() then
    return coalesce(new, old);
  end if;

  if tg_op = 'INSERT' then
    if not private.can_grant_role(new.role_id) then
      raise exception 'You cannot grant a role with permissions you do not hold' using errcode = '42501';
    end if;
    new.assigned_by := (select auth.uid());
    return new;
  end if;

  -- DELETE
  if not private.can_grant_role(old.role_id) then
    raise exception 'You cannot remove a role with permissions you do not hold' using errcode = '42501';
  end if;
  return old;
end;
$$;
create trigger membership_roles_guard before insert or delete on public.membership_roles
  for each row execute function private.guard_membership_roles();

create or replace function private.after_membership_roles_delete()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not private.is_trusted() then
    perform private.assert_org_has_owner(old.organization_id);
  end if;
  return null;
end;
$$;
create trigger membership_roles_owner_check after delete on public.membership_roles
  for each row execute function private.after_membership_roles_delete();

create or replace function private.guard_membership_update()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if private.is_trusted() then
    return new;
  end if;
  if new.user_id is distinct from old.user_id then
    raise exception 'user_id cannot be changed' using errcode = '42501';
  end if;
  -- Only owners may change the status of an owner.
  if new.status is distinct from old.status
     and private.user_is_owner(old.user_id, old.organization_id)
     and not private.user_is_owner((select auth.uid()), old.organization_id) then
    raise exception 'Only an owner can change another owner''s membership' using errcode = '42501';
  end if;
  if new.status = 'removed' and old.status <> 'removed' then
    new.removed_at := now();
  elsif new.status = 'active' then
    new.removed_at := null;
  end if;
  return new;
end;
$$;
create trigger organization_memberships_guard before update on public.organization_memberships
  for each row execute function private.guard_membership_update();

create or replace function private.after_membership_update()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not private.is_trusted() and new.status <> 'active' and old.status = 'active' then
    perform private.assert_org_has_owner(new.organization_id);
  end if;
  return null;
end;
$$;
create trigger organization_memberships_owner_check after update on public.organization_memberships
  for each row execute function private.after_membership_update();

create or replace function private.guard_roles()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if private.is_trusted() then
    return coalesce(new, old);
  end if;
  if tg_op = 'DELETE' then
    if old.is_system then
      raise exception 'System roles cannot be deleted' using errcode = '42501';
    end if;
    return old;
  end if;
  if tg_op = 'INSERT' then
    new.is_system := false;
    new.grants_all := false;
    return new;
  end if;
  -- UPDATE
  if new.is_system is distinct from old.is_system
     or new.grants_all is distinct from old.grants_all
     or (old.is_system and new.key is distinct from old.key) then
    raise exception 'System role flags cannot be changed' using errcode = '42501';
  end if;
  return new;
end;
$$;
create trigger roles_guard before insert or update or delete on public.roles
  for each row execute function private.guard_roles();

create or replace function private.guard_role_permissions()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_row public.role_permissions := coalesce(new, old);
begin
  if private.is_trusted() then
    return coalesce(new, old);
  end if;
  if exists (select 1 from public.roles where id = v_row.role_id and grants_all) then
    raise exception 'The owner role always has every permission' using errcode = '42501';
  end if;
  if not private.user_is_owner((select auth.uid()), v_row.organization_id)
     and not private.user_has_permission((select auth.uid()), v_row.organization_id, v_row.permission_key) then
    raise exception 'You cannot change a permission you do not hold' using errcode = '42501';
  end if;
  return coalesce(new, old);
end;
$$;
create trigger role_permissions_guard before insert or delete on public.role_permissions
  for each row execute function private.guard_role_permissions();

-- =============================================================================
-- Permission catalog
-- =============================================================================
insert into public.permissions (key, domain, description, is_sensitive) values
  ('org.manage',            'organization', 'Edit organization profile and settings', true),
  ('org.billing',           'organization', 'View and manage subscription and billing', true),
  ('audit.view',            'organization', 'View the audit log', true),
  ('analytics.view',        'organization', 'View organization analytics', false),
  ('email.view_logs',       'organization', 'View email delivery logs', true),
  ('reports.run',           'organization', 'Run reports and large exports', false),
  ('members.invite',        'members',      'Invite people to the organization', false),
  ('members.manage',        'members',      'Suspend, remove and edit members', true),
  ('roles.manage',          'members',      'Create and edit roles', true),
  ('roles.assign',          'members',      'Assign roles to members', true),
  ('departments.manage',    'structure',    'Create and edit departments', false),
  ('teams.manage',          'structure',    'Create and edit any team', false),
  ('projects.create',       'projects',     'Create projects', false),
  ('projects.view_all',     'projects',     'View every project, including private ones', false),
  ('projects.manage_all',   'projects',     'Manage every project', false),
  ('channels.create',       'communication','Create channels', false),
  ('channels.manage',       'communication','Manage and moderate every channel', false),
  ('academy.view_all',      'academy',      'View every program, batch and learner', false),
  ('academy.manage',        'academy',      'Manage programs, batches, courses and enrollments', false),
  ('academy.evaluate',      'academy',      'Review submissions and record evaluations', false),
  ('applications.review',   'academy',      'Review program applications', true),
  ('certificates.issue',    'academy',      'Issue and revoke certificates', true),
  ('hr.view',               'hr',           'View HR records', true),
  ('hr.manage',             'hr',           'Manage HR records and employment details', true),
  ('attendance.manage',     'hr',           'Correct attendance for anyone', true),
  ('leave.approve',         'hr',           'Approve or reject leave requests', true),
  ('performance.manage',    'hr',           'Run performance reviews', true),
  ('finance.view',          'finance',      'View financial records', true),
  ('finance.manage',        'finance',      'Record transactions and manage finance settings', true),
  ('budgets.manage',        'finance',      'Create and edit budgets', true),
  ('invoices.manage',       'finance',      'Create invoices and record payments', true),
  ('expenses.submit',       'finance',      'Submit expense claims', false),
  ('expenses.approve',      'finance',      'Approve or reject expense claims', true),
  ('documents.manage',      'documents',    'Manage every document', true)
on conflict (key) do update
  set domain = excluded.domain, description = excluded.description, is_sensitive = excluded.is_sensitive;

-- Default roles copied into every new organization. Organizations may edit them.
create or replace function private.seed_default_roles(p_org uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.roles (organization_id, key, name, description, is_system, grants_all, position) values
    (p_org, 'owner',           'Owner',              'Full access, including finance and billing. CEO / founders.', true, true, 0),
    (p_org, 'admin',           'Administrator',      'Runs the workspace: people, structure, projects, academy.', true, false, 10),
    (p_org, 'finance_manager', 'Finance manager',    'Budgets, expenses, invoices and payments. CFO.', true, false, 20),
    (p_org, 'hr_manager',      'HR manager',         'People records, attendance, leave and reviews.', true, false, 30),
    (p_org, 'program_manager', 'Program manager',    'Runs academy programs, batches and certifications.', true, false, 40),
    (p_org, 'project_manager', 'Project manager',    'Creates and runs projects.', true, false, 50),
    (p_org, 'trainer',         'Trainer',            'Teaches courses and evaluates learners.', true, false, 60),
    (p_org, 'mentor',          'Mentor',             'Guides assigned learners.', true, false, 70),
    (p_org, 'employee',        'Employee',           'Standard team member.', true, false, 80),
    (p_org, 'intern',          'Intern',             'Intern on a TryGone program.', true, false, 90),
    (p_org, 'student',         'Student',            'Learner enrolled in a program.', true, false, 100)
  on conflict (organization_id, key) do nothing;

  insert into public.role_permissions (role_id, organization_id, permission_key)
  select r.id, p_org, p.key
  from public.roles r
  join (values
    ('admin', array['org.manage','analytics.view','audit.view','email.view_logs','reports.run',
                    'members.invite','members.manage','roles.manage','roles.assign',
                    'departments.manage','teams.manage',
                    'projects.create','projects.view_all','projects.manage_all',
                    'channels.create','channels.manage',
                    'academy.view_all','academy.manage','academy.evaluate','applications.review','certificates.issue',
                    'documents.manage','expenses.submit']),
    ('finance_manager', array['finance.view','finance.manage','budgets.manage','invoices.manage',
                              'expenses.submit','expenses.approve','org.billing','analytics.view','reports.run']),
    ('hr_manager', array['hr.view','hr.manage','attendance.manage','leave.approve','performance.manage',
                         'members.invite','members.manage','departments.manage','teams.manage',
                         'channels.create','expenses.submit','reports.run']),
    ('program_manager', array['academy.view_all','academy.manage','academy.evaluate','applications.review',
                              'certificates.issue','members.invite','projects.create','channels.create',
                              'expenses.submit','reports.run']),
    ('project_manager', array['projects.create','projects.view_all','channels.create','expenses.submit','analytics.view']),
    ('trainer',  array['academy.evaluate','channels.create','expenses.submit']),
    ('mentor',   array['academy.evaluate']),
    ('employee', array['channels.create','expenses.submit'])
  ) as d(role_key, perms) on d.role_key = r.key
  cross join lateral unnest(d.perms) as p(key)
  where r.organization_id = p_org
  on conflict do nothing;
end;
$$;

-- Hook replaced by later migrations (people profiles, team placement).
create or replace function private.after_invitation_accepted(p_invitation public.organization_invitations, p_user uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  return;
end;
$$;

-- =============================================================================
-- RPCs (called from Next.js Server Actions with the user's session)
-- =============================================================================

-- Create an organization; the caller becomes its owner.
create or replace function public.create_organization(p_name text, p_slug text)
returns public.organizations
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := (select auth.uid());
  v_org  public.organizations;
  v_membership uuid;
begin
  if v_user is null then
    raise exception 'Not authenticated' using errcode = '42501';
  end if;
  perform private.check_rate_limit('create_org:' || v_user, 5, interval '1 hour');
  perform private.set_trusted(true);

  insert into public.organizations (name, slug, created_by)
  values (trim(p_name), lower(trim(p_slug)), v_user)
  returning * into v_org;

  insert into public.organization_settings (organization_id) values (v_org.id);
  perform private.seed_default_roles(v_org.id);

  insert into public.organization_memberships (organization_id, user_id)
  values (v_org.id, v_user)
  returning id into v_membership;

  insert into public.membership_roles (membership_id, role_id, organization_id, assigned_by)
  select v_membership, r.id, v_org.id, v_user
  from public.roles r where r.organization_id = v_org.id and r.key = 'owner';

  perform private.set_trusted(false);
  return v_org;
end;
$$;

-- Create an invitation and return the raw token ONCE (to the server action
-- that emails it). Only the hash is stored.
create or replace function public.create_invitation(
  p_organization_id uuid,
  p_email           text,
  p_role_ids        uuid[],
  p_person_kind     public.person_kind default null,
  p_team_id         uuid default null,
  p_message         text default null,
  p_expires_in_days integer default 7
)
returns table (invitation_id uuid, token text, expires_at timestamptz)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user  uuid := (select auth.uid());
  v_email text := lower(trim(p_email));
  v_token text := private.new_token();
  v_inv   public.organization_invitations;
  v_role  uuid;
begin
  if v_user is null or not private.has_permission(p_organization_id, 'members.invite') then
    raise exception 'You do not have permission to invite members' using errcode = '42501';
  end if;
  if coalesce(array_length(p_role_ids, 1), 0) = 0 then
    raise exception 'Choose at least one role' using errcode = '22023';
  end if;
  if p_expires_in_days not between 1 and 30 then
    raise exception 'Expiry must be between 1 and 30 days' using errcode = '22023';
  end if;
  perform private.check_rate_limit('invite:' || v_user, 50, interval '1 hour');

  foreach v_role in array p_role_ids loop
    if not exists (select 1 from public.roles where id = v_role and organization_id = p_organization_id) then
      raise exception 'Unknown role' using errcode = '22023';
    end if;
    if not private.can_grant_role(v_role) then
      raise exception 'You cannot grant a role with permissions you do not hold' using errcode = '42501';
    end if;
  end loop;

  if exists (
    select 1 from public.organization_memberships m
    join public.profiles p on p.id = m.user_id
    where m.organization_id = p_organization_id and lower(p.email) = v_email and m.status = 'active'
  ) then
    raise exception 'This person is already a member' using errcode = '23505';
  end if;

  -- Expire stale pending invitations so the unique index does not block a new one.
  update public.organization_invitations i
     set status = 'expired'
   where i.organization_id = p_organization_id and i.email = v_email
     and i.status = 'pending' and i.expires_at <= now();

  if exists (select 1 from public.organization_invitations i
             where i.organization_id = p_organization_id and i.email = v_email and i.status = 'pending') then
    raise exception 'A pending invitation already exists. Resend it instead.' using errcode = '23505';
  end if;

  insert into public.organization_invitations
    (organization_id, email, person_kind, team_id, message, expires_at, invited_by, last_sent_at, send_count)
  values
    (p_organization_id, v_email, p_person_kind, p_team_id, p_message,
     now() + make_interval(days => p_expires_in_days), v_user, now(), 1)
  returning * into v_inv;

  insert into public.organization_invitation_roles (invitation_id, role_id, organization_id)
  select v_inv.id, r, p_organization_id from unnest(p_role_ids) as r
  on conflict do nothing;

  insert into private.invitation_tokens (invitation_id, token_hash)
  values (v_inv.id, private.hash_token(v_token));

  return query select v_inv.id, v_token, v_inv.expires_at;
end;
$$;

-- Rotate the token, extend expiry, and return the new raw token.
create or replace function public.resend_invitation(p_invitation_id uuid, p_expires_in_days integer default 7)
returns table (token text, expires_at timestamptz)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user  uuid := (select auth.uid());
  v_inv   public.organization_invitations;
  v_token text := private.new_token();
begin
  select * into v_inv from public.organization_invitations where id = p_invitation_id for update;
  if v_inv.id is null or v_user is null or not private.has_permission(v_inv.organization_id, 'members.invite') then
    raise exception 'Invitation not found' using errcode = '42501';
  end if;
  if v_inv.status not in ('pending', 'expired') then
    raise exception 'This invitation can no longer be resent' using errcode = '22023';
  end if;
  if p_expires_in_days not between 1 and 30 then
    raise exception 'Expiry must be between 1 and 30 days' using errcode = '22023';
  end if;
  perform private.check_rate_limit('invite_resend:' || p_invitation_id, 5, interval '1 hour');

  update public.organization_invitations
     set status = 'pending',
         expires_at = now() + make_interval(days => p_expires_in_days),
         last_sent_at = now(),
         send_count = send_count + 1
   where id = p_invitation_id
  returning * into v_inv;

  insert into private.invitation_tokens (invitation_id, token_hash)
  values (p_invitation_id, private.hash_token(v_token))
  on conflict (invitation_id) do update set token_hash = excluded.token_hash, created_at = now();

  return query select v_token, v_inv.expires_at;
end;
$$;

create or replace function public.revoke_invitation(p_invitation_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_org uuid;
begin
  select organization_id into v_org from public.organization_invitations where id = p_invitation_id;
  if v_org is null or not private.has_permission(v_org, 'members.invite') then
    raise exception 'Invitation not found' using errcode = '42501';
  end if;
  update public.organization_invitations
     set status = 'revoked', revoked_at = now(), revoked_by = (select auth.uid())
   where id = p_invitation_id and status = 'pending';
  delete from private.invitation_tokens where invitation_id = p_invitation_id;
end;
$$;

-- Public preview for the /invitations/accept page (works signed out).
create or replace function public.get_invitation(p_token text)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_result jsonb;
begin
  select jsonb_build_object(
           'id', i.id,
           'organization_id', o.id,
           'organization_name', o.name,
           'organization_slug', o.slug,
           'organization_logo_path', o.logo_path,
           'email', i.email,
           'status', case when i.status = 'pending' and i.expires_at <= now() then 'expired' else i.status::text end,
           'expires_at', i.expires_at,
           'invited_by_name', coalesce(p.full_name, p.email),
           'message', i.message,
           'roles', (select coalesce(jsonb_agg(r.name order by r.position), '[]'::jsonb)
                     from public.organization_invitation_roles ir
                     join public.roles r on r.id = ir.role_id
                     where ir.invitation_id = i.id),
           'has_account', exists (select 1 from auth.users u where lower(u.email) = i.email)
         )
    into v_result
    from private.invitation_tokens t
    join public.organization_invitations i on i.id = t.invitation_id
    join public.organizations o on o.id = i.organization_id
    left join public.profiles p on p.id = i.invited_by
   where t.token_hash = private.hash_token(p_token);
  return v_result; -- null when the token is unknown
end;
$$;

-- Accept an invitation as the signed-in user. The user's confirmed email must
-- match the invited address.
create or replace function public.accept_invitation(p_token text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user       uuid := (select auth.uid());
  v_email      text;
  v_confirmed  timestamptz;
  v_inv        public.organization_invitations;
  v_membership uuid;
begin
  if v_user is null then
    raise exception 'Sign in to accept this invitation' using errcode = '42501';
  end if;
  perform private.check_rate_limit('accept_invite:' || v_user, 20, interval '1 hour');

  select lower(email), email_confirmed_at into v_email, v_confirmed from auth.users where id = v_user;

  select i.* into v_inv
    from private.invitation_tokens t
    join public.organization_invitations i on i.id = t.invitation_id
   where t.token_hash = private.hash_token(p_token)
   for update of i;

  if v_inv.id is null then
    raise exception 'This invitation link is not valid' using errcode = 'P0002';
  end if;
  if v_inv.status <> 'pending' then
    raise exception 'This invitation has already been %', v_inv.status using errcode = '22023';
  end if;
  if v_inv.expires_at <= now() then
    raise exception 'This invitation has expired' using errcode = '22023';
  end if;
  if v_confirmed is null then
    raise exception 'Confirm your email address first' using errcode = '42501';
  end if;
  if v_email is distinct from v_inv.email then
    raise exception 'This invitation was sent to a different email address' using errcode = '42501';
  end if;

  -- Roles were authorized when the invitation was created.
  perform private.set_trusted(true);

  insert into public.organization_memberships (organization_id, user_id, invited_by)
  values (v_inv.organization_id, v_user, v_inv.invited_by)
  on conflict (organization_id, user_id) do update
    set status = 'active', removed_at = null
    where public.organization_memberships.status = 'removed'
  returning id into v_membership;

  if v_membership is null then
    -- Existing active or suspended membership.
    select id into v_membership from public.organization_memberships
     where organization_id = v_inv.organization_id and user_id = v_user and status = 'active';
    if v_membership is null then
      raise exception 'Your membership in this organization is suspended' using errcode = '42501';
    end if;
  end if;

  insert into public.membership_roles (membership_id, role_id, organization_id, assigned_by)
  select v_membership, ir.role_id, v_inv.organization_id, v_inv.invited_by
    from public.organization_invitation_roles ir
   where ir.invitation_id = v_inv.id
  on conflict do nothing;

  update public.organization_invitations
     set status = 'accepted', accepted_by = v_user, accepted_at = now()
   where id = v_inv.id;
  delete from private.invitation_tokens where invitation_id = v_inv.id;

  perform private.after_invitation_accepted(v_inv, v_user);
  perform private.set_trusted(false);
  return v_inv.organization_id;
end;
$$;

-- The current user's organizations, with permission keys, for the org switcher.
create or replace function public.my_organizations()
returns table (
  organization_id uuid, name text, slug text, logo_path text,
  membership_id uuid, role_keys text[], permissions text[], is_owner boolean
)
language sql
stable
security definer
set search_path = ''
as $$
  select o.id, o.name, o.slug, o.logo_path, m.id,
         coalesce(array_agg(distinct r.key) filter (where r.key is not null), '{}'),
         case when bool_or(r.grants_all) then (select array_agg(key order by key) from public.permissions)
              else coalesce(array_agg(distinct rp.permission_key) filter (where rp.permission_key is not null), '{}') end,
         coalesce(bool_or(r.grants_all), false)
    from public.organization_memberships m
    join public.organizations o on o.id = m.organization_id and o.deleted_at is null
    left join public.membership_roles mr on mr.membership_id = m.id
    left join public.roles r on r.id = mr.role_id
    left join public.role_permissions rp on rp.role_id = r.id
   where m.user_id = (select auth.uid()) and m.status = 'active'
   group by o.id, m.id
   order by o.name;
$$;

revoke execute on function public.create_organization(text, text) from public, anon;
revoke execute on function public.create_invitation(uuid, text, uuid[], public.person_kind, uuid, text, integer) from public, anon;
revoke execute on function public.resend_invitation(uuid, integer) from public, anon;
revoke execute on function public.revoke_invitation(uuid) from public, anon;
revoke execute on function public.accept_invitation(text) from public, anon;
revoke execute on function public.my_organizations() from public, anon;
revoke execute on function public.get_invitation(text) from public;
grant execute on function public.create_organization(text, text) to authenticated;
grant execute on function public.create_invitation(uuid, text, uuid[], public.person_kind, uuid, text, integer) to authenticated;
grant execute on function public.resend_invitation(uuid, integer) to authenticated;
grant execute on function public.revoke_invitation(uuid) to authenticated;
grant execute on function public.accept_invitation(text) to authenticated;
grant execute on function public.my_organizations() to authenticated;
grant execute on function public.get_invitation(text) to anon, authenticated;

-- =============================================================================
-- Row Level Security
-- =============================================================================
alter table public.profiles                     enable row level security;
alter table public.organizations                enable row level security;
alter table public.organization_settings        enable row level security;
alter table public.organization_memberships     enable row level security;
alter table public.permissions                  enable row level security;
alter table public.roles                        enable row level security;
alter table public.role_permissions             enable row level security;
alter table public.membership_roles             enable row level security;
alter table public.organization_invitations     enable row level security;
alter table public.organization_invitation_roles enable row level security;
alter table private.invitation_tokens           enable row level security;
alter table private.rate_limits                 enable row level security;

-- profiles
create policy "profiles: read people you share an organization with"
  on public.profiles for select to authenticated
  using (id in (select private.visible_user_ids()));
create policy "profiles: update own"
  on public.profiles for update to authenticated
  using (id = (select auth.uid())) with check (id = (select auth.uid()));

-- organizations
create policy "organizations: members read"
  on public.organizations for select to authenticated
  using (id in (select private.my_org_ids()));
create policy "organizations: org.manage updates"
  on public.organizations for update to authenticated
  using (id in (select private.orgs_with_permission('org.manage')))
  with check (id in (select private.orgs_with_permission('org.manage')));

-- organization_settings
create policy "organization_settings: members read"
  on public.organization_settings for select to authenticated
  using (organization_id in (select private.my_org_ids()));
create policy "organization_settings: org.manage updates"
  on public.organization_settings for update to authenticated
  using (organization_id in (select private.orgs_with_permission('org.manage')))
  with check (organization_id in (select private.orgs_with_permission('org.manage')));

-- organization_memberships
create policy "memberships: members read the directory"
  on public.organization_memberships for select to authenticated
  using (organization_id in (select private.my_org_ids()) or user_id = (select auth.uid()));
create policy "memberships: members.manage updates"
  on public.organization_memberships for update to authenticated
  using (organization_id in (select private.orgs_with_permission('members.manage')))
  with check (organization_id in (select private.orgs_with_permission('members.manage')));

-- permissions catalog
create policy "permissions: readable by signed-in users"
  on public.permissions for select to authenticated using (true);

-- roles
create policy "roles: members read"
  on public.roles for select to authenticated
  using (organization_id in (select private.my_org_ids()));
create policy "roles: roles.manage inserts"
  on public.roles for insert to authenticated
  with check (organization_id in (select private.orgs_with_permission('roles.manage')));
create policy "roles: roles.manage updates"
  on public.roles for update to authenticated
  using (organization_id in (select private.orgs_with_permission('roles.manage')))
  with check (organization_id in (select private.orgs_with_permission('roles.manage')));
create policy "roles: roles.manage deletes"
  on public.roles for delete to authenticated
  using (organization_id in (select private.orgs_with_permission('roles.manage')));

-- role_permissions
create policy "role_permissions: members read"
  on public.role_permissions for select to authenticated
  using (organization_id in (select private.my_org_ids()));
create policy "role_permissions: roles.manage inserts"
  on public.role_permissions for insert to authenticated
  with check (organization_id in (select private.orgs_with_permission('roles.manage')));
create policy "role_permissions: roles.manage deletes"
  on public.role_permissions for delete to authenticated
  using (organization_id in (select private.orgs_with_permission('roles.manage')));

-- membership_roles
create policy "membership_roles: members read"
  on public.membership_roles for select to authenticated
  using (organization_id in (select private.my_org_ids()));
create policy "membership_roles: roles.assign inserts"
  on public.membership_roles for insert to authenticated
  with check (organization_id in (select private.orgs_with_permission('roles.assign')));
create policy "membership_roles: roles.assign deletes"
  on public.membership_roles for delete to authenticated
  using (organization_id in (select private.orgs_with_permission('roles.assign')));

-- invitations: read-only to inviters; all writes go through RPCs
create policy "invitations: inviters read"
  on public.organization_invitations for select to authenticated
  using (organization_id in (select private.orgs_with_permission('members.invite')));
create policy "invitation_roles: inviters read"
  on public.organization_invitation_roles for select to authenticated
  using (organization_id in (select private.orgs_with_permission('members.invite')));
