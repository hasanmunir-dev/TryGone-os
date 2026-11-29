-- =============================================================================
-- TryGone OS — 20261129000100 Clients, super admin, project access
--
-- Requires 20261113000100_platform_admin.sql.
--
-- 1. Super admin: platform admins (public.platform_admins) can now work inside
--    every active organization with every permission, without a membership.
--    Direct messages and private groups they were not added to stay private.
--    Suspended and archived organizations stay locked.
--
-- 2. Client role (roles.is_external). A membership whose roles are all external
--    is "external": it sees only the projects it was added to (directly or
--    through a role), their tasks, comments and discussion, and the people on
--    them. A membership with no role at all is treated as external too.
--
--      private.my_org_ids()         organizations where I am INTERNAL
--      private.my_member_org_ids()  organizations where I have any membership
--
--    Every existing "members can read" policy uses my_org_ids(), so clients are
--    excluded by default; access for them is added explicitly below.
--
-- 3. Project access by organization role, invitations that add the person to
--    projects, and one discussion thread per project.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- External roles
-- -----------------------------------------------------------------------------
alter table public.roles add column is_external boolean not null default false;
alter table public.roles add constraint roles_external_not_grants_all check (not (is_external and grants_all));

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
    new.is_external := false;
    return new;
  end if;
  -- UPDATE
  if new.is_system is distinct from old.is_system
     or new.grants_all is distinct from old.grants_all
     or new.is_external is distinct from old.is_external
     or (old.is_system and new.key is distinct from old.key) then
    raise exception 'System role flags cannot be changed' using errcode = '42501';
  end if;
  return new;
end;
$$;

-- External roles never carry organization permissions, not even for owners.
create or replace function private.guard_external_role_permissions()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if exists (select 1 from public.roles where id = new.role_id and is_external) then
    raise exception 'Client roles cannot hold organization permissions' using errcode = '42501';
  end if;
  return new;
end;
$$;
create trigger role_permissions_external_guard before insert or update on public.role_permissions
  for each row execute function private.guard_external_role_permissions();

create or replace function private.ensure_client_role(p_org uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.roles (organization_id, key, name, description, is_system, grants_all, is_external, position)
  values (p_org, 'client', 'Client',
          'External customer. Sees only the projects they are added to.', true, false, true, 110)
  on conflict (organization_id, key) do update set is_external = true, grants_all = false, is_system = true;

  delete from public.role_permissions rp
   using public.roles r
   where r.id = rp.role_id and r.organization_id = p_org and r.key = 'client';
end;
$$;
revoke execute on function private.ensure_client_role(uuid) from public, anon, authenticated;

-- New organizations get the Client role along with the other defaults.
alter function private.seed_default_roles(uuid) rename to seed_internal_roles;

create or replace function private.seed_default_roles(p_org uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform private.seed_internal_roles(p_org);
  perform private.ensure_client_role(p_org);
end;
$$;

do $$
declare o record;
begin
  for o in select id from public.organizations loop
    perform private.ensure_client_role(o.id);
  end loop;
end $$;

-- -----------------------------------------------------------------------------
-- Identity helpers
-- -----------------------------------------------------------------------------
create or replace function private.is_super_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from public.platform_admins where user_id = (select auth.uid()));
$$;

create or replace function private.membership_is_internal(p_membership uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.membership_roles mr
    join public.roles r on r.id = mr.role_id
    where mr.membership_id = p_membership and not r.is_external
  );
$$;

-- True for an active member who only holds external roles (or none).
create or replace function private.user_is_external(p_user uuid, p_org uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select not exists (select 1 from public.platform_admins where user_id = p_user)
     and exists (
       select 1 from public.organization_memberships m
       where m.organization_id = p_org and m.user_id = p_user and m.status = 'active'
         and not private.membership_is_internal(m.id)
     );
$$;

create or replace function private.user_has_permission(p_user uuid, p_org uuid, p_permission text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.organizations o
    where o.id = p_org and o.suspended_at is null and o.deleted_at is null
      and (
        exists (select 1 from public.platform_admins pa where pa.user_id = p_user)
        or exists (
          select 1
          from public.organization_memberships m
          join public.membership_roles mr on mr.membership_id = m.id
          join public.roles r on r.id = mr.role_id
          where m.organization_id = p_org and m.user_id = p_user and m.status = 'active'
            and (r.grants_all
                 or exists (select 1 from public.role_permissions rp
                            where rp.role_id = r.id and rp.permission_key = p_permission))
        )
      )
  );
$$;

create or replace function private.orgs_with_permission(p_permission text)
returns setof uuid
language sql
stable
security definer
set search_path = ''
as $$
  select m.organization_id
  from public.organization_memberships m
  join public.organizations o on o.id = m.organization_id and o.suspended_at is null and o.deleted_at is null
  join public.membership_roles mr on mr.membership_id = m.id
  join public.roles r on r.id = mr.role_id
  where m.user_id = (select auth.uid())
    and m.status = 'active'
    and (r.grants_all
         or exists (select 1 from public.role_permissions rp
                    where rp.role_id = r.id and rp.permission_key = p_permission))
  union
  select id from public.organizations
  where suspended_at is null and deleted_at is null and (select private.is_super_admin());
$$;

-- INTERNAL organizations only.
create or replace function private.my_org_ids()
returns setof uuid
language sql
stable
security definer
set search_path = ''
as $$
  select m.organization_id
  from public.organization_memberships m
  join public.organizations o on o.id = m.organization_id and o.suspended_at is null and o.deleted_at is null
  where m.user_id = (select auth.uid()) and m.status = 'active'
    and private.membership_is_internal(m.id)
  union
  select id from public.organizations
  where suspended_at is null and deleted_at is null and (select private.is_super_admin());
$$;

-- Every organization I belong to, internally or as a client.
create or replace function private.my_member_org_ids()
returns setof uuid
language sql
stable
security definer
set search_path = ''
as $$
  select m.organization_id
  from public.organization_memberships m
  join public.organizations o on o.id = m.organization_id and o.suspended_at is null and o.deleted_at is null
  where m.user_id = (select auth.uid()) and m.status = 'active'
  union
  select id from public.organizations
  where suspended_at is null and deleted_at is null and (select private.is_super_admin());
$$;

-- "Member" here means internal member: used for direct messages and file access.
create or replace function private.is_org_member(p_org uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select p_org in (select private.my_org_ids());
$$;

create or replace function private.my_role_ids()
returns setof uuid
language sql
stable
security definer
set search_path = ''
as $$
  select mr.role_id
  from public.organization_memberships m
  join public.membership_roles mr on mr.membership_id = m.id
  where m.user_id = (select auth.uid()) and m.status = 'active';
$$;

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
        private.is_super_admin()
        or private.user_is_owner((select auth.uid()), r.organization_id)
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
  -- Only owners (and super admins) may change the status of an owner.
  if new.status is distinct from old.status
     and private.user_is_owner(old.user_id, old.organization_id)
     and not private.user_is_owner((select auth.uid()), old.organization_id)
     and not private.is_super_admin() then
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

-- Clients may read the basic row of an organization they belong to.
create policy "organizations: clients read their own" on public.organizations for select to authenticated
  using (id in (select private.my_member_org_ids()));

-- -----------------------------------------------------------------------------
-- Project access by organization role
-- -----------------------------------------------------------------------------
create table public.project_role_access (
  project_id       uuid not null,
  organization_id  uuid not null,
  role_id          uuid not null,
  access           public.project_role not null default 'member' check (access <> 'lead'),
  added_by         uuid default auth.uid() references auth.users (id) on delete set null,
  created_at       timestamptz not null default now(),
  primary key (project_id, role_id),
  foreign key (project_id, organization_id) references public.projects (id, organization_id) on delete cascade,
  foreign key (role_id, organization_id) references public.roles (id, organization_id) on delete cascade
);
create index project_role_access_role_idx on public.project_role_access (role_id);

create trigger project_role_access_fill_scope before insert on public.project_role_access
  for each row execute function private.fill_project_scope();
create trigger project_role_access_lock_org before update on public.project_role_access
  for each row execute function private.lock_organization_id();

create or replace function private.my_project_ids()
returns setof uuid
language sql
stable
security definer
set search_path = ''
as $$
  select p.id
  from public.projects p
  where p.organization_id in (select private.my_member_org_ids())
    and (
      -- internal members
      (p.organization_id in (select private.my_org_ids())
       and (p.visibility = 'organization'
            or p.organization_id in (select private.orgs_with_permission('projects.view_all'))
            or p.team_id in (select private.my_team_ids())))
      -- anyone explicitly added, including clients
      or exists (select 1 from public.project_members pm
                 where pm.project_id = p.id and pm.user_id = (select auth.uid()))
      or exists (select 1 from public.project_role_access pra
                 where pra.project_id = p.id and pra.role_id in (select private.my_role_ids()))
    );
$$;

create or replace function private.my_writable_project_ids()
returns setof uuid
language sql
stable
security definer
set search_path = ''
as $$
  select p.id
  from public.projects p
  where p.organization_id in (select private.my_member_org_ids())
    and (
      p.organization_id in (select private.orgs_with_permission('projects.manage_all'))
      or (p.organization_id in (select private.my_org_ids()) and p.team_id in (select private.my_team_ids()))
      or exists (select 1 from public.project_members pm
                 where pm.project_id = p.id and pm.user_id = (select auth.uid()) and pm.role in ('lead', 'member'))
      or exists (select 1 from public.project_role_access pra
                 where pra.project_id = p.id and pra.access = 'member'
                   and pra.role_id in (select private.my_role_ids()))
    );
$$;

-- Clients never manage a project.
create or replace function private.my_managed_project_ids()
returns setof uuid
language sql
stable
security definer
set search_path = ''
as $$
  select p.id
  from public.projects p
  where p.organization_id in (select private.my_org_ids())
    and (
      p.organization_id in (select private.orgs_with_permission('projects.manage_all'))
      or p.lead_user_id = (select auth.uid())
      or exists (select 1 from public.project_members pm
                 where pm.project_id = p.id and pm.user_id = (select auth.uid()) and pm.role = 'lead')
    );
$$;

-- The same read rule for an arbitrary user (assignees and mentions).
create or replace function private.user_can_access_project(p_user uuid, p_project uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.projects p
    join public.organizations o on o.id = p.organization_id and o.suspended_at is null and o.deleted_at is null
    where p.id = p_project
      and (
        exists (select 1 from public.platform_admins pa where pa.user_id = p_user)
        or exists (
          select 1 from public.organization_memberships m
          where m.organization_id = p.organization_id and m.user_id = p_user and m.status = 'active'
            and (
              (private.membership_is_internal(m.id)
               and (p.visibility = 'organization'
                    or private.user_has_permission(p_user, p.organization_id, 'projects.view_all')
                    or exists (select 1 from public.team_members tm
                               where tm.team_id = p.team_id and tm.user_id = p_user)))
              or exists (select 1 from public.project_members pm
                         where pm.project_id = p.id and pm.user_id = p_user)
              or exists (select 1 from public.project_role_access pra
                         join public.membership_roles mr on mr.role_id = pra.role_id
                         where pra.project_id = p.id and mr.membership_id = m.id)
            )
        )
      )
  );
$$;

create or replace function private.guard_project_member()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.role = 'lead' and private.user_is_external(new.user_id, new.organization_id) then
    raise exception 'A client cannot lead a project' using errcode = '42501';
  end if;
  return new;
end;
$$;
-- "zz": runs after project_members_fill_scope.
create trigger project_members_zz_guard before insert or update on public.project_members
  for each row execute function private.guard_project_member();

create or replace function private.guard_project_lead()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.lead_user_id is not null
     and (tg_op = 'INSERT' or new.lead_user_id is distinct from old.lead_user_id)
     and private.user_is_external(new.lead_user_id, new.organization_id) then
    raise exception 'A client cannot lead a project' using errcode = '42501';
  end if;
  return new;
end;
$$;
create trigger projects_zz_guard_lead before insert or update on public.projects
  for each row execute function private.guard_project_lead();

-- Assigning someone notifies them with the task title, so they must have access.
create or replace function private.guard_task_assignee()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not private.is_trusted() and not private.user_can_access_project(new.user_id, new.project_id) then
    raise exception 'That person does not have access to this project' using errcode = '42501';
  end if;
  return new;
end;
$$;
create trigger task_assignees_zz_guard before insert on public.task_assignees
  for each row execute function private.guard_task_assignee();

create or replace function private.before_task_comment()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_project uuid;
begin
  if tg_op = 'INSERT' then
    new.author_id := (select auth.uid());
  elsif new.body is distinct from old.body then
    new.edited_at := now();
  end if;
  select project_id into v_project from public.tasks where id = new.task_id;
  select coalesce(array_agg(distinct u), '{}') into new.mentioned_user_ids
    from unnest(new.mentioned_user_ids) u
   where private.user_can_access_project(u, v_project);
  return new;
end;
$$;

-- Editing or deleting requires current access to the project.
drop policy "task_comments: authors edit" on public.task_comments;
create policy "task_comments: authors edit" on public.task_comments for update to authenticated
  using (author_id = (select auth.uid()) and project_id in (select private.my_project_ids()))
  with check (author_id = (select auth.uid()) and project_id in (select private.my_project_ids()));
drop policy "task_comments: authors or managers delete" on public.task_comments;
create policy "task_comments: authors or managers delete" on public.task_comments for delete to authenticated
  using ((author_id = (select auth.uid()) and project_id in (select private.my_project_ids()))
         or project_id in (select private.my_managed_project_ids()));

drop policy "time_entries: own update" on public.time_entries;
create policy "time_entries: own update" on public.time_entries for update to authenticated
  using (user_id = (select auth.uid()) and project_id in (select private.my_project_ids()))
  with check (user_id = (select auth.uid()) and project_id in (select private.my_project_ids()));

-- Clients don't see other people's time tracking.
drop policy "time_entries: read" on public.time_entries;
create policy "time_entries: read" on public.time_entries for select to authenticated
  using (project_id in (select private.my_project_ids())
         and (user_id = (select auth.uid()) or organization_id in (select private.my_org_ids())));

alter table public.project_role_access enable row level security;
create policy "project_role_access: read" on public.project_role_access for select to authenticated
  using (project_id in (select private.my_project_ids()));
create policy "project_role_access: managers write" on public.project_role_access for all to authenticated
  using (project_id in (select private.my_managed_project_ids()))
  with check (project_id in (select private.my_managed_project_ids()));

-- -----------------------------------------------------------------------------
-- One discussion thread per project: everyone with access to the project can
-- read and post. Access follows the project, so there are no member rows.
-- -----------------------------------------------------------------------------
alter table public.conversations add column is_project_thread boolean not null default false;
alter table public.conversations add constraint conversations_project_thread_kind
  check (not is_project_thread or kind = 'group');
create unique index conversations_project_thread_key on public.conversations (project_id) where is_project_thread;

create or replace function private.guard_project_thread()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  -- Depth > 1: written by another trigger (project creation or deletion).
  if private.is_trusted() or pg_trigger_depth() > 1 then
    return new;
  end if;
  if tg_op = 'INSERT' then
    new.is_project_thread := false;
    return new;
  end if;
  if new.is_project_thread is distinct from old.is_project_thread
     or (old.is_project_thread and (new.project_id is distinct from old.project_id or new.kind is distinct from old.kind)) then
    raise exception 'A project discussion cannot be moved or converted' using errcode = '42501';
  end if;
  return new;
end;
$$;
create trigger conversations_project_thread_guard before insert or update on public.conversations
  for each row execute function private.guard_project_thread();

create or replace function private.create_project_thread()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.conversations (organization_id, kind, is_private, project_id, is_project_thread, created_by)
  values (new.organization_id, 'group', true, new.id, true, null);
  return null;
end;
$$;
create trigger projects_create_thread after insert on public.projects
  for each row execute function private.create_project_thread();

create or replace function private.delete_project_thread()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  delete from public.conversations where project_id = old.id and is_project_thread;
  return old;
end;
$$;
create trigger projects_delete_thread before delete on public.projects
  for each row execute function private.delete_project_thread();

insert into public.conversations (organization_id, kind, is_private, project_id, is_project_thread, created_by)
select p.organization_id, 'group', true, p.id, true, null from public.projects p
on conflict do nothing;

create or replace function private.my_conversation_ids()
returns setof uuid
language sql
stable
security definer
set search_path = ''
as $$
  select cm.conversation_id
  from public.conversation_members cm
  where cm.user_id = (select auth.uid())
    and cm.organization_id in (select private.my_member_org_ids())
  union
  select c.id from public.conversations c
  where c.is_project_thread and c.project_id in (select private.my_project_ids());
$$;

-- Only internal members add people to groups, and never to a project thread.
drop policy "conversation_members: join public channels or add as moderator" on public.conversation_members;
create policy "conversation_members: join public channels or add as moderator" on public.conversation_members for insert to authenticated
  with check (
    conversation_id in (select private.my_moderated_conversation_ids())
    or (conversation_id in (select c.id from public.conversations c where c.kind = 'group' and not c.is_project_thread)
        and conversation_id in (select private.my_conversation_ids())
        and organization_id in (select private.my_org_ids()))
    or (user_id = (select auth.uid())
        and conversation_id in (select c.id from public.conversations c
                                where c.kind = 'channel' and not c.is_private
                                  and c.organization_id in (select private.my_org_ids())))
  );

create or replace function private.before_message_write()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_is_mod  boolean;
  v_can_pin boolean;
begin
  if tg_op = 'INSERT' then
    select organization_id into new.organization_id from public.conversations where id = new.conversation_id;
    if not private.is_trusted() then
      new.author_id := (select auth.uid());
      new.is_system := false;
      new.pinned_at := null;
      new.pinned_by := null;
      new.reply_count := 0;
    end if;
    if new.parent_id is not null and exists (select 1 from public.messages where id = new.parent_id and parent_id is not null) then
      raise exception 'Replies cannot be nested' using errcode = '22023';
    end if;
  else
    if not private.is_trusted() then
      v_is_mod := old.conversation_id in (select private.my_moderated_conversation_ids());
      -- Pinning: moderators anywhere; any member in direct/group conversations.
      v_can_pin := v_is_mod or exists (
        select 1 from public.conversations c
        join public.conversation_members cm on cm.conversation_id = c.id and cm.user_id = (select auth.uid())
        where c.id = old.conversation_id and c.kind <> 'channel');
      if new.pinned_at is distinct from old.pinned_at and not v_can_pin then
        raise exception 'You cannot pin messages here' using errcode = '42501';
      end if;
      if old.author_id is distinct from (select auth.uid()) then
        if new.body is distinct from old.body or new.mentioned_user_ids is distinct from old.mentioned_user_ids then
          raise exception 'You can only edit your own messages' using errcode = '42501';
        end if;
        if new.deleted_at is distinct from old.deleted_at and not v_is_mod then
          raise exception 'You can only delete your own messages' using errcode = '42501';
        end if;
      end if;
      if new.author_id is distinct from old.author_id or new.parent_id is distinct from old.parent_id
         or new.conversation_id is distinct from old.conversation_id or new.is_system is distinct from old.is_system
         or new.reply_count is distinct from old.reply_count then
        raise exception 'Protected message fields cannot be changed' using errcode = '42501';
      end if;
    end if;
    if new.body is distinct from old.body then
      new.edited_at := now();
    end if;
    if new.pinned_at is not null and old.pinned_at is null then
      new.pinned_by := (select auth.uid());
    end if;
  end if;

  -- Keep only mentions of people who can read this conversation.
  select coalesce(array_agg(distinct u), '{}') into new.mentioned_user_ids
    from unnest(new.mentioned_user_ids) u
   where exists (select 1 from public.conversation_members cm where cm.conversation_id = new.conversation_id and cm.user_id = u)
      or exists (select 1 from public.conversations c
                 join public.organization_memberships m on m.organization_id = c.organization_id and m.user_id = u and m.status = 'active'
                 where c.id = new.conversation_id and c.kind = 'channel' and not c.is_private
                   and private.membership_is_internal(m.id))
      or exists (select 1 from public.conversations c
                 where c.id = new.conversation_id and c.is_project_thread
                   and private.user_can_access_project(u, c.project_id));
  return new;
end;
$$;

create or replace function private.notify_message_mentions()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_conv    public.conversations;
  v_project public.projects;
  v_slug    text;
  v_user    uuid;
begin
  if coalesce(array_length(new.mentioned_user_ids, 1), 0) = 0 then
    return null;
  end if;
  select * into v_conv from public.conversations where id = new.conversation_id;
  select * into v_project from public.projects where id = v_conv.project_id;
  select slug into v_slug from public.organizations where id = new.organization_id;
  foreach v_user in array new.mentioned_user_ids loop
    -- Respect a member's per-conversation "none" setting.
    continue when exists (select 1 from public.conversation_members
                          where conversation_id = new.conversation_id and user_id = v_user and notify = 'none');
    perform private.notify(
      v_user, new.organization_id, 'messaging', 'message.mentioned',
      'You were mentioned in ' || case when v_conv.is_project_thread then v_project.name
                                       else coalesce('#' || v_conv.name, 'a conversation') end,
      left(new.body, 280),
      case when v_conv.is_project_thread then '/o/' || v_slug || '/projects/' || v_project.key || '/discussion'
           else '/o/' || v_slug || '/messages/' || new.conversation_id || '?m=' || new.id end,
      jsonb_build_object('conversation_id', new.conversation_id, 'message_id', new.id),
      'MESSAGE_MENTION',
      'message.mentioned:' || new.id || ':' || v_user
    );
  end loop;
  return null;
end;
$$;

-- -----------------------------------------------------------------------------
-- Whose profiles can I see? Internal members: the whole organization.
-- Clients: only the people they work with on their projects and conversations.
-- -----------------------------------------------------------------------------
create or replace function private.visible_user_ids()
returns setof uuid
language sql
stable
security definer
set search_path = ''
as $$
  select (select auth.uid())
  union
  select m.user_id from public.organization_memberships m
   where m.organization_id in (select private.my_org_ids()) and m.status <> 'removed'
  union
  select id from public.profiles where (select private.is_super_admin())
  union
  select pm.user_id from public.project_members pm
   where pm.project_id in (select private.my_project_ids())
  union
  select m.user_id
    from public.project_role_access pra
    join public.membership_roles mr on mr.role_id = pra.role_id
    join public.organization_memberships m on m.id = mr.membership_id and m.status = 'active'
   where pra.project_id in (select private.my_project_ids())
  union
  select tm.user_id
    from public.projects p
    join public.team_members tm on tm.team_id = p.team_id
   where p.id in (select private.my_project_ids())
  union
  select a.user_id from public.task_assignees a
   where a.project_id in (select private.my_project_ids())
  union
  select c.author_id from public.task_comments c
   where c.project_id in (select private.my_project_ids())
  union
  select cm.user_id from public.conversation_members cm
   where cm.conversation_id in (select private.my_conversation_ids())
  union
  select msg.author_id from public.messages msg
   where msg.author_id is not null and msg.conversation_id in (select private.my_conversation_ids());
$$;

-- -----------------------------------------------------------------------------
-- Membership clean-up
-- -----------------------------------------------------------------------------
-- A member who becomes a client loses leads, teams and internal conversations.
create or replace function private.apply_external_limits()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_row public.membership_roles := coalesce(new, old);
  v_m   public.organization_memberships;
begin
  select * into v_m from public.organization_memberships where id = v_row.membership_id;
  if v_m.id is null
     or private.membership_is_internal(v_m.id)
     or not exists (select 1 from public.membership_roles mr join public.roles r on r.id = mr.role_id
                    where mr.membership_id = v_m.id and r.is_external) then
    return null;
  end if;
  update public.project_members set role = 'viewer'
   where organization_id = v_m.organization_id and user_id = v_m.user_id and role = 'lead';
  update public.projects set lead_user_id = null
   where organization_id = v_m.organization_id and lead_user_id = v_m.user_id;
  delete from public.team_members where organization_id = v_m.organization_id and user_id = v_m.user_id;
  delete from public.conversation_members where organization_id = v_m.organization_id and user_id = v_m.user_id;
  return null;
end;
$$;
create trigger membership_roles_zz_external after insert or delete on public.membership_roles
  for each row execute function private.apply_external_limits();

-- Removing a member also removes their roles and project seats, so a later
-- invitation grants exactly what it says and nothing left over.
create or replace function private.after_membership_removed()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_was_trusted text := coalesce(current_setting('trygone.trusted', true), '');
begin
  perform private.set_trusted(true);
  delete from public.membership_roles where membership_id = new.id;
  delete from public.project_members where organization_id = new.organization_id and user_id = new.user_id;
  delete from public.conversation_members where organization_id = new.organization_id and user_id = new.user_id;
  delete from public.team_members where organization_id = new.organization_id and user_id = new.user_id;
  update public.projects set lead_user_id = null
   where organization_id = new.organization_id and lead_user_id = new.user_id;
  perform private.set_trusted(v_was_trusted = 'on');
  return null;
end;
$$;
create trigger organization_memberships_removed_cleanup after update of status on public.organization_memberships
  for each row when (new.status = 'removed' and old.status <> 'removed')
  execute function private.after_membership_removed();

delete from public.membership_roles mr
 using public.organization_memberships m
 where m.id = mr.membership_id and m.status = 'removed';

-- Replace a member's roles with one role, atomically.
create or replace function public.set_member_role(p_membership_id uuid, p_role_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := (select auth.uid());
  v_m    public.organization_memberships;
  v_old  uuid;
begin
  select * into v_m from public.organization_memberships where id = p_membership_id for update;
  if v_m.id is null or v_user is null or not private.has_permission(v_m.organization_id, 'roles.assign') then
    raise exception 'You do not have permission to change roles' using errcode = '42501';
  end if;
  if v_m.status <> 'active' then
    raise exception 'This person is not an active member' using errcode = '22023';
  end if;
  if not exists (select 1 from public.roles where id = p_role_id and organization_id = v_m.organization_id) then
    raise exception 'Unknown role' using errcode = '22023';
  end if;
  if not private.can_grant_role(p_role_id) then
    raise exception 'You cannot grant a role with permissions you do not hold' using errcode = '42501';
  end if;
  for v_old in select role_id from public.membership_roles where membership_id = v_m.id and role_id <> p_role_id loop
    if not private.can_grant_role(v_old) then
      raise exception 'You cannot remove a role with permissions you do not hold' using errcode = '42501';
    end if;
  end loop;

  perform private.set_trusted(true);
  insert into public.membership_roles (membership_id, role_id, organization_id, assigned_by)
  values (v_m.id, p_role_id, v_m.organization_id, v_user)
  on conflict do nothing;
  delete from public.membership_roles where membership_id = v_m.id and role_id <> p_role_id;
  perform private.assert_org_has_owner(v_m.organization_id);
  perform private.set_trusted(false);
end;
$$;

-- -----------------------------------------------------------------------------
-- Invitations that add the person to projects
-- -----------------------------------------------------------------------------
create table public.organization_invitation_projects (
  invitation_id    uuid not null,
  project_id       uuid not null,
  organization_id  uuid not null,
  access           public.project_role not null default 'viewer' check (access <> 'lead'),
  primary key (invitation_id, project_id),
  foreign key (invitation_id, organization_id) references public.organization_invitations (id, organization_id) on delete cascade,
  foreign key (project_id, organization_id) references public.projects (id, organization_id) on delete cascade
);

alter table public.organization_invitation_projects enable row level security;
create policy "invitation_projects: inviters read" on public.organization_invitation_projects for select to authenticated
  using (organization_id in (select private.orgs_with_permission('members.invite')));

create or replace function public.set_invitation_projects(
  p_invitation_id uuid, p_project_ids uuid[], p_access public.project_role default 'viewer'
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_inv     public.organization_invitations;
  v_project uuid;
begin
  select * into v_inv from public.organization_invitations where id = p_invitation_id for update;
  if v_inv.id is null or (select auth.uid()) is null
     or not private.has_permission(v_inv.organization_id, 'members.invite') then
    raise exception 'Invitation not found' using errcode = '42501';
  end if;
  if v_inv.status <> 'pending' then
    raise exception 'This invitation can no longer be changed' using errcode = '22023';
  end if;
  if p_access = 'lead' then
    raise exception 'Invitations cannot grant project lead' using errcode = '22023';
  end if;
  foreach v_project in array coalesce(p_project_ids, '{}') loop
    if not exists (select 1 from public.projects where id = v_project and organization_id = v_inv.organization_id)
       or v_project not in (select private.my_managed_project_ids()) then
      raise exception 'You can only add people to projects you manage' using errcode = '42501';
    end if;
  end loop;

  delete from public.organization_invitation_projects where invitation_id = p_invitation_id;
  insert into public.organization_invitation_projects (invitation_id, project_id, organization_id, access)
  select p_invitation_id, p, v_inv.organization_id, p_access
    from unnest(coalesce(p_project_ids, '{}')) as p
  on conflict do nothing;
end;
$$;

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

  insert into public.project_members (project_id, organization_id, user_id, role, added_by)
  select ip.project_id, ip.organization_id, p_user, ip.access, p_invitation.invited_by
    from public.organization_invitation_projects ip
   where ip.invitation_id = p_invitation.id
  on conflict do nothing;
end;
$$;

-- -----------------------------------------------------------------------------
-- Project helpers for the app
-- -----------------------------------------------------------------------------
create or replace function public.my_project_access(p_project_id uuid)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select case
    when p_project_id in (select private.my_managed_project_ids()) then 'manage'
    when p_project_id in (select private.my_writable_project_ids()) then 'write'
    when p_project_id in (select private.my_project_ids()) then 'view'
  end;
$$;

-- Everyone working on a project: members, role grants, team and lead.
-- Callable only by someone who can see the project.
create or replace function public.project_people(p_project_id uuid)
returns table (user_id uuid, full_name text, email text, access text, is_external boolean)
language sql
stable
security definer
set search_path = ''
as $$
  with project as (
    select * from public.projects
     where id = p_project_id and id in (select private.my_project_ids())
  ),
  seats as (
    select pm.user_id, pm.role as access
      from public.project_members pm join project p on p.id = pm.project_id
    union all
    select m.user_id, pra.access
      from public.project_role_access pra
      join project p on p.id = pra.project_id
      join public.membership_roles mr on mr.role_id = pra.role_id
      join public.organization_memberships m on m.id = mr.membership_id
    union all
    select tm.user_id, 'member'::public.project_role
      from project p join public.team_members tm on tm.team_id = p.team_id
    union all
    select p.lead_user_id, 'lead'::public.project_role from project p where p.lead_user_id is not null
  )
  select s.user_id, pr.full_name, pr.email,
         -- enum order is lead, member, viewer: min() is the strongest
         min(s.access)::text,
         private.user_is_external(s.user_id, p.organization_id)
    from seats s
    cross join project p
    join public.organization_memberships m
      on m.organization_id = p.organization_id and m.user_id = s.user_id and m.status = 'active'
    join public.profiles pr on pr.id = s.user_id
   group by s.user_id, pr.full_name, pr.email, p.organization_id
   order by coalesce(pr.full_name, pr.email);
$$;

revoke execute on function public.set_member_role(uuid, uuid) from public, anon;
revoke execute on function public.set_invitation_projects(uuid, uuid[], public.project_role) from public, anon;
revoke execute on function public.my_project_access(uuid) from public, anon;
revoke execute on function public.project_people(uuid) from public, anon;
grant execute on function public.set_member_role(uuid, uuid) to authenticated;
grant execute on function public.set_invitation_projects(uuid, uuid[], public.project_role) to authenticated;
grant execute on function public.my_project_access(uuid) to authenticated;
grant execute on function public.project_people(uuid) to authenticated;

-- -----------------------------------------------------------------------------
-- New tables: inactive-organization lockout and grants
-- -----------------------------------------------------------------------------
do $$
declare t text;
begin
  foreach t in array array['project_role_access', 'organization_invitation_projects'] loop
    execute format(
      'create policy "inactive organization lockout" on public.%I as restrictive for all to authenticated
         using (organization_id <> all ((select private.inactive_org_ids())::uuid[]))
         with check (organization_id <> all ((select private.inactive_org_ids())::uuid[]))',
      t);
  end loop;
end $$;

revoke all on public.project_role_access, public.organization_invitation_projects from anon, authenticated;
grant select, insert, update, delete on public.project_role_access to authenticated;
grant select on public.organization_invitation_projects to authenticated;
grant all on public.project_role_access, public.organization_invitation_projects to service_role;
