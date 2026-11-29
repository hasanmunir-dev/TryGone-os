-- =============================================================================
-- TryGone OS — 20261129000300 Administrator control, client privacy, repairs
--
-- Requires 20261129000100 and 20261129000200.
--
-- 1. Repair: "projects: read visible" (some databases have an older version
--    without the creator clause, so creating a project and reading it back
--    fails).
-- 2. Administrators hold every organization permission, now and for permissions
--    added later. Only an Owner can change another Owner.
-- 3. Clients see the work, never the staff: no internal names or emails,
--    assignees, activity or role grants; no direct messages or channels. They
--    talk to the team in the project discussion and task comments.
-- 4. public.schema_fingerprint(): lets scripts/check-schema.mjs compare this
--    database with the migration files.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. Repair
-- -----------------------------------------------------------------------------
drop policy if exists "projects: read visible" on public.projects;
create policy "projects: read visible" on public.projects for select to authenticated
  using (
    id in (select private.my_project_ids())
    -- lets insert(...).select() return a just-created private project
    or (created_by = (select auth.uid()) and organization_id in (select private.my_org_ids()))
  );

-- -----------------------------------------------------------------------------
-- 2. Administrators control the whole organization
-- -----------------------------------------------------------------------------
create or replace function private.grant_all_to_admin(p_org uuid)
returns void
language sql
security definer
set search_path = ''
as $$
  insert into public.role_permissions (role_id, organization_id, permission_key)
  select r.id, r.organization_id, p.key
    from public.roles r cross join public.permissions p
   where r.organization_id = p_org and r.key = 'admin' and r.is_system
  on conflict do nothing;
  update public.roles set description = 'Full control of the organization.'
   where organization_id = p_org and key = 'admin' and is_system;
$$;
revoke execute on function private.grant_all_to_admin(uuid) from public, anon, authenticated;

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
end;
$$;

do $$
declare o record;
begin
  for o in select id from public.organizations loop
    perform private.grant_all_to_admin(o.id);
  end loop;
end $$;

create or replace function private.grant_new_permission_to_admins()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.role_permissions (role_id, organization_id, permission_key)
  select r.id, r.organization_id, new.key from public.roles r where r.key = 'admin' and r.is_system
  on conflict do nothing;
  return null;
end;
$$;
create trigger permissions_grant_admins after insert on public.permissions
  for each row execute function private.grant_new_permission_to_admins();

create or replace function private.guard_admin_permissions()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not private.is_trusted()
     and exists (select 1 from public.roles where id = old.role_id and key = 'admin' and is_system) then
    raise exception 'The Administrator role always has full access' using errcode = '42501';
  end if;
  return old;
end;
$$;
create trigger role_permissions_zz_admin before delete on public.role_permissions
  for each row execute function private.guard_admin_permissions();

create or replace function public.save_role(
  p_organization_id uuid,
  p_role_id         uuid,
  p_name            text,
  p_description     text,
  p_permissions     text[]
)
returns uuid
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_id    uuid := p_role_id;
  v_base  text;
  v_key   text;
  v_n     integer := 1;
  v_rows  integer;
  v_perms text[] := coalesce(p_permissions, '{}');
begin
  if v_id is null then
    v_base := trim(both '_' from regexp_replace(lower(p_name), '[^a-z0-9]+', '_', 'g'));
    if char_length(v_base) < 2 then
      v_base := 'role';
    end if;
    v_base := left(v_base, 34);
    v_key := v_base;
    while exists (select 1 from public.roles where organization_id = p_organization_id and key = v_key) loop
      v_n := v_n + 1;
      v_key := v_base || '_' || v_n;
    end loop;
    v_id := gen_random_uuid();
    insert into public.roles (id, organization_id, key, name, description)
    values (v_id, p_organization_id, v_key, trim(p_name), nullif(trim(p_description), ''));
  else
    update public.roles set name = trim(p_name), description = nullif(trim(p_description), '')
     where id = v_id and organization_id = p_organization_id
       and not grants_all and not is_external and not (is_system and key = 'admin');
    get diagnostics v_rows = row_count;
    if v_rows = 0 then
      raise exception 'This role cannot be edited' using errcode = '42501';
    end if;
  end if;

  delete from public.role_permissions where role_id = v_id and permission_key <> all (v_perms);
  insert into public.role_permissions (role_id, organization_id, permission_key)
  select v_id, p_organization_id, k
    from unnest(v_perms) as k
   where not exists (select 1 from public.role_permissions rp where rp.role_id = v_id and rp.permission_key = k);
  return v_id;
end;
$$;

-- -----------------------------------------------------------------------------
-- 3. Clients see the work, never the staff
-- -----------------------------------------------------------------------------

-- Profiles: internal members see colleagues (and anyone who worked in their
-- organization). Clients see themselves and other clients on the same project.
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
  select c.author_id from public.task_comments c
   where c.organization_id in (select private.my_org_ids())
  union
  select msg.author_id from public.messages msg
   where msg.author_id is not null
     and msg.organization_id in (select private.my_org_ids())
     and msg.conversation_id in (select private.my_conversation_ids())
  union
  select pm.user_id from public.project_members pm
   where pm.project_id in (select private.my_project_ids())
     and private.user_is_external(pm.user_id, pm.organization_id);
$$;

drop policy "project_members: read" on public.project_members;
create policy "project_members: read" on public.project_members for select to authenticated
  using (
    project_id in (select private.my_project_ids())
    and (organization_id in (select private.my_org_ids())
         or user_id = (select auth.uid())
         or private.user_is_external(user_id, organization_id))
  );

drop policy "project_role_access: read" on public.project_role_access;
create policy "project_role_access: read" on public.project_role_access for select to authenticated
  using (organization_id in (select private.my_org_ids()) and project_id in (select private.my_project_ids()));

drop policy "task_assignees: read" on public.task_assignees;
create policy "task_assignees: read" on public.task_assignees for select to authenticated
  using (project_id in (select private.my_project_ids())
         and (organization_id in (select private.my_org_ids()) or user_id = (select auth.uid())));
drop policy "task_assignees: writers insert" on public.task_assignees;
create policy "task_assignees: writers insert" on public.task_assignees for insert to authenticated
  with check (organization_id in (select private.my_org_ids())
              and project_id in (select private.my_writable_project_ids()));
drop policy "task_assignees: writers delete" on public.task_assignees;
create policy "task_assignees: writers delete" on public.task_assignees for delete to authenticated
  using (organization_id in (select private.my_org_ids())
         and project_id in (select private.my_writable_project_ids()));

drop policy "task_activity: read" on public.task_activity;
create policy "task_activity: read" on public.task_activity for select to authenticated
  using (organization_id in (select private.my_org_ids()) and project_id in (select private.my_project_ids()));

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
   -- Clients get other clients (and themselves), never staff.
   where p.organization_id in (select private.my_org_ids())
      or s.user_id = (select auth.uid())
      or private.user_is_external(s.user_id, p.organization_id)
   group by s.user_id, pr.full_name, pr.email, p.organization_id
   order by coalesce(pr.full_name, pr.email);
$$;

-- No direct messages, groups or channels with clients.
delete from public.conversation_members cm
 where private.user_is_external(cm.user_id, cm.organization_id);

create or replace function private.guard_client_conversation()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if private.user_is_external(new.user_id, new.organization_id) then
    raise exception 'Clients talk to the team in the project discussion' using errcode = '42501';
  end if;
  return new;
end;
$$;
-- "zz": runs after conversation_members_guard has filled the organization.
create trigger conversation_members_zz_client before insert or update on public.conversation_members
  for each row execute function private.guard_client_conversation();

-- The live project feed carries assignee changes, so it is internal only.
-- Restrictive: it narrows whatever 20261112001200_realtime.sql allows.
create or replace function private.project_topic_allowed(p_topic text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select split_part(p_topic, ':', 1) <> 'project'
      or exists (select 1 from public.projects p
                 where p.id = private.try_uuid(split_part(p_topic, ':', 2))
                   and p.organization_id in (select private.my_org_ids()));
$$;
drop policy if exists "realtime: project feed is internal" on realtime.messages;
create policy "realtime: project feed is internal" on realtime.messages as restrictive for select to authenticated
  using (private.project_topic_allowed((select realtime.topic())));

-- Notifications and emails to clients name the organization, not the person.
create or replace function private.notify(
  p_user            uuid,
  p_organization_id uuid,
  p_category        public.notification_category,
  p_type            text,
  p_title           text,
  p_body            text default null,
  p_link            text default null,
  p_data            jsonb default '{}'::jsonb,
  p_email_template  text default null,
  p_idempotency_key text default null
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor uuid := (select auth.uid());
  v_hide  boolean := false;
  v_email text;
  v_org   public.organizations;
begin
  if p_user is null or p_user = v_actor then
    return;
  end if;
  select * into v_org from public.organizations where id = p_organization_id;
  if p_organization_id is not null and private.user_is_external(p_user, p_organization_id) then
    v_hide := v_actor is null or not private.user_is_external(v_actor, p_organization_id);
  end if;

  if not exists (select 1 from public.notification_preferences
                 where user_id = p_user and category = p_category and not in_app) then
    insert into public.notifications (user_id, organization_id, category, type, title, body, link, data, actor_id)
    values (p_user, p_organization_id, p_category, p_type, p_title, p_body, p_link, p_data,
            case when v_hide then null else v_actor end);
  end if;

  if p_email_template is not null then
    select email into v_email from auth.users where id = p_user;
    perform private.enqueue_email(
      p_email_template, v_email, p_category,
      p_data || jsonb_build_object(
        'title', p_title, 'body', p_body, 'link', p_link,
        'organization_name', v_org.name, 'organization_slug', v_org.slug,
        'actor_name', case when v_hide then v_org.name || ' team'
                           else (select coalesce(full_name, email) from public.profiles where id = v_actor) end
      ),
      p_user, p_organization_id, false, p_idempotency_key
    );
  end if;
end;
$$;

delete from public.notifications n
 where n.type = 'message.direct' and private.user_is_external(n.user_id, n.organization_id);
update public.notifications n set actor_id = null
 where n.actor_id is not null and n.organization_id is not null
   and private.user_is_external(n.user_id, n.organization_id)
   and not private.user_is_external(n.actor_id, n.organization_id);

-- A client's invitation names the organization as the inviter.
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
           'invited_by_name', case
              when exists (select 1 from public.organization_invitation_roles ir
                           join public.roles r on r.id = ir.role_id
                           where ir.invitation_id = i.id and not r.is_external)
              then coalesce(p.full_name, p.email)
              else o.name end,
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

-- -----------------------------------------------------------------------------
-- 4. Schema check (service role only)
-- -----------------------------------------------------------------------------
create or replace function public.schema_fingerprint()
returns table (kind text, name text, hash text)
language sql
stable
security definer
set search_path = ''
as $$
  select 'policy', p.schemaname || '.' || p.tablename || ': ' || p.policyname,
         md5(regexp_replace(lower(p.cmd || p.permissive || coalesce(p.qual, '') || coalesce(p.with_check, '')), '\s+', '', 'g'))
    from pg_catalog.pg_policies p
   where p.schemaname in ('public', 'storage', 'realtime')
  union all
  select 'function', n.nspname || '.' || f.proname || '(' || pg_catalog.pg_get_function_identity_arguments(f.oid) || ')',
         md5(regexp_replace(f.prosrc, '\s+', '', 'g'))
    from pg_catalog.pg_proc f
    join pg_catalog.pg_namespace n on n.oid = f.pronamespace
   where n.nspname in ('public', 'private')
     and not exists (select 1 from pg_catalog.pg_depend d where d.objid = f.oid and d.deptype = 'e')
  union all
  select 'trigger', c.relname || ': ' || t.tgname, md5(t.tgenabled::text)
    from pg_catalog.pg_trigger t
    join pg_catalog.pg_class c on c.oid = t.tgrelid
    join pg_catalog.pg_namespace n on n.oid = c.relnamespace
   where n.nspname = 'public' and not t.tgisinternal;
$$;
revoke execute on function public.schema_fingerprint() from public, anon, authenticated;
grant execute on function public.schema_fingerprint() to service_role;
