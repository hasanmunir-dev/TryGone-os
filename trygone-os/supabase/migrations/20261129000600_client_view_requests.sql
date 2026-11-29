-- =============================================================================
-- TryGone OS — 20261129000600 View-only clients, access requests, one
-- organization per person
--
-- Requires 20261129000100 … 000500.
--
-- 1. Clients view and comment. They never edit a task, upload to a task or get
--    assigned work. They still write in the project discussion.
-- 2. Companies ask for TryGone OS on the public site; super admins approve or
--    decline in /admin/requests.
-- 3. One organization per person. Super admins are exempt.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. Clients view and comment
-- -----------------------------------------------------------------------------
update public.project_members pm set role = 'viewer'
 where pm.role <> 'viewer' and private.user_is_external(pm.user_id, pm.organization_id);
update public.project_role_access pra set access = 'viewer'
  from public.roles r
 where r.id = pra.role_id and r.is_external and pra.access <> 'viewer';
update public.organization_invitation_projects ip set access = 'viewer'
 where ip.access <> 'viewer'
   and not exists (select 1 from public.organization_invitation_roles ir
                   join public.roles r on r.id = ir.role_id
                   where ir.invitation_id = ip.invitation_id and not r.is_external);
delete from public.task_assignees a where private.user_is_external(a.user_id, a.organization_id);

-- A client's seat is always "viewer", however it was granted.
create or replace function private.guard_project_member()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if private.user_is_external(new.user_id, new.organization_id) then
    if new.role = 'lead' then
      raise exception 'A client cannot lead a project' using errcode = '42501';
    end if;
    new.role := 'viewer';
  end if;
  return new;
end;
$$;

create or replace function private.guard_project_role_access()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if exists (select 1 from public.roles where id = new.role_id and is_external) then
    new.access := 'viewer';
  end if;
  return new;
end;
$$;
create trigger project_role_access_zz_guard before insert or update on public.project_role_access
  for each row execute function private.guard_project_role_access();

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
   where organization_id = v_m.organization_id and user_id = v_m.user_id and role <> 'viewer';
  update public.projects set lead_user_id = null
   where organization_id = v_m.organization_id and lead_user_id = v_m.user_id;
  delete from public.task_assignees where organization_id = v_m.organization_id and user_id = v_m.user_id;
  delete from public.team_members where organization_id = v_m.organization_id and user_id = v_m.user_id;
  delete from public.conversation_members where organization_id = v_m.organization_id and user_id = v_m.user_id;
  return null;
end;
$$;

-- Only internal members can ever write to a project.
create or replace function private.my_writable_project_ids()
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
      or p.team_id in (select private.my_team_ids())
      or exists (select 1 from public.project_members pm
                 where pm.project_id = p.id and pm.user_id = (select auth.uid()) and pm.role in ('lead', 'member'))
      or exists (select 1 from public.project_role_access pra
                 where pra.project_id = p.id and pra.access = 'member'
                   and pra.role_id in (select private.my_role_ids()))
    );
$$;

create or replace function private.guard_task_assignee()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if private.user_is_external(new.user_id, new.organization_id) then
    raise exception 'Clients cannot be assigned to tasks' using errcode = '42501';
  end if;
  if not private.is_trusted() and not private.user_can_access_project(new.user_id, new.project_id) then
    raise exception 'That person does not have access to this project' using errcode = '42501';
  end if;
  return new;
end;
$$;

drop policy "task_attachments: viewers upload" on public.task_attachments;
create policy "task_attachments: staff upload" on public.task_attachments for insert to authenticated
  with check (organization_id in (select private.my_org_ids())
              and project_id in (select private.my_project_ids())
              and uploaded_by = (select auth.uid()));

create or replace function private.can_access_org_file(p_name text, p_write boolean)
returns boolean
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_parts  text[] := string_to_array(p_name, '/');
  v_org    uuid   := private.try_uuid(v_parts[1]);
  v_scope  text   := v_parts[2];
  v_id     uuid   := private.try_uuid(v_parts[3]);
begin
  if v_org is null or v_org not in (select private.my_member_org_ids()) then
    return false;
  end if;
  -- Everything except task and conversation files is for internal members.
  if v_scope not in ('tasks', 'conversations') and not private.is_org_member(v_org) then
    return false;
  end if;

  case v_scope
    when 'documents' then
      return (select organization_id from public.documents where id = v_id) = v_org
         and private.document_access_level(v_id) >= case when p_write then 3 else 1 end;
    when 'tasks' then
      -- Clients download task files; only internal members add them.
      if p_write and not private.is_org_member(v_org) then
        return false;
      end if;
      return exists (select 1 from public.tasks t where t.id = v_id and t.organization_id = v_org
                     and t.project_id in (select private.my_project_ids()));
    when 'conversations' then
      if not exists (select 1 from public.conversations c where c.id = v_id and c.organization_id = v_org) then
        return false;
      end if;
      if p_write then
        return v_id in (select private.my_conversation_ids());
      end if;
      return v_id in (select private.my_readable_conversation_ids());
    when 'applications' then
      return not p_write and private.has_permission(v_org, 'applications.review');
    when 'finance' then
      v_id := private.try_uuid(v_parts[4]);   -- finance/expenses/{expense_id}/file
      return v_parts[3] = 'expenses' and exists (
        select 1 from public.expenses e where e.id = v_id and e.organization_id = v_org
          and (e.submitted_by = (select auth.uid())
               or (not p_write and (private.has_permission(v_org, 'finance.view')
                                    or private.has_permission(v_org, 'expenses.approve')))));
    when 'hr' then
      return private.has_permission(v_org, case when p_write then 'hr.manage' else 'hr.view' end)
          or (not p_write and v_id = (select auth.uid()));
    when 'org' then
      return not p_write or private.has_permission(v_org, 'org.manage');
    else
      return false;
  end case;
end;
$$;

-- -----------------------------------------------------------------------------
-- 2. Access requests from companies
-- -----------------------------------------------------------------------------
create table public.access_requests (
  id                 uuid primary key default gen_random_uuid(),
  organization_name  text not null check (char_length(organization_name) between 2 and 120),
  contact_name       text not null check (char_length(contact_name) between 2 and 120),
  email              text not null check (email = lower(email) and email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  phone              text check (char_length(phone) <= 40),
  website            text check (char_length(website) <= 200),
  team_size          text check (char_length(team_size) <= 20),
  message            text check (char_length(message) <= 2000),
  status             text not null default 'pending' check (status in ('pending', 'approved', 'declined')),
  decision_note      text check (char_length(decision_note) <= 500),
  decided_by         uuid references auth.users (id) on delete set null,
  decided_at         timestamptz,
  organization_id    uuid references public.organizations (id) on delete set null,
  created_at         timestamptz not null default now()
);
create unique index access_requests_one_pending on public.access_requests (email) where status = 'pending';
create index access_requests_status_idx on public.access_requests (status, created_at desc);
alter table public.access_requests enable row level security;
-- No policies: the app reads and writes with the service role after its own checks.
revoke all on public.access_requests from anon, authenticated;
grant all on public.access_requests to service_role;

-- Why this person may not get (another) organization; null when they may.
create or replace function private.organization_limit(p_email text)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select case
    when exists (select 1 from auth.users u join public.platform_admins pa on pa.user_id = u.id
                 where lower(u.email) = p_email) then null
    when exists (select 1 from public.access_requests r
                 join public.organizations o on o.id = r.organization_id and o.deleted_at is null
                 where r.email = p_email and r.status = 'approved')
      or exists (select 1 from auth.users u
                 join public.organizations o on o.deleted_at is null
                 where lower(u.email) = p_email
                   and (o.created_by = u.id or private.user_is_owner(u.id, o.id)))
    then 'This person already has an organization'
  end;
$$;
revoke execute on function private.organization_limit(text) from public, anon, authenticated;

-- Called by the public form (through the server). Says nothing about whether
-- the address is already known: a second pending request is simply ignored.
create or replace function public.submit_access_request(
  p_organization_name text,
  p_contact_name      text,
  p_email             text,
  p_phone             text default null,
  p_website           text default null,
  p_team_size         text default null,
  p_message           text default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_email text := lower(trim(p_email));
  v_id    uuid;
  v_admin uuid;
begin
  perform private.check_rate_limit('access_request:all', 30, interval '1 hour');
  insert into public.access_requests
    (organization_name, contact_name, email, phone, website, team_size, message)
  values
    (trim(p_organization_name), trim(p_contact_name), v_email, nullif(trim(p_phone), ''),
     nullif(trim(p_website), ''), nullif(trim(p_team_size), ''), nullif(trim(p_message), ''))
  on conflict (email) where status = 'pending' do nothing
  returning id into v_id;
  if v_id is null then
    return null;
  end if;

  for v_admin in select user_id from public.platform_admins loop
    insert into public.notifications (user_id, category, type, title, body, link, data)
    values (v_admin, 'system', 'access_request.new',
            trim(p_organization_name) || ' asked for TryGone OS',
            trim(p_contact_name) || ' · ' || v_email,
            '/admin/requests', jsonb_build_object('request_id', v_id));
  end loop;
  return v_id;
end;
$$;
revoke execute on function public.submit_access_request(text, text, text, text, text, text, text) from public, anon, authenticated;
grant execute on function public.submit_access_request(text, text, text, text, text, text, text) to service_role;

-- A super admin approves: the organization is created and the requester is
-- invited as its Owner. The super admin does not become a member.
create or replace function public.approve_access_request(p_request_id uuid, p_name text, p_slug text)
returns table (organization_id uuid, token text, email text, expires_at timestamptz)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user  uuid := (select auth.uid());
  v_req   public.access_requests;
  v_org   public.organizations;
  v_inv   public.organization_invitations;
  v_token text := private.new_token();
  v_limit text;
begin
  if v_user is null or not private.is_super_admin() then
    raise exception 'Only super admins can approve requests' using errcode = '42501';
  end if;
  select * into v_req from public.access_requests r where r.id = p_request_id for update;
  if v_req.id is null or v_req.status <> 'pending' then
    raise exception 'This request is not waiting for a decision' using errcode = '22023';
  end if;
  v_limit := private.organization_limit(v_req.email);
  if v_limit is not null then
    raise exception '%', v_limit using errcode = '22023';
  end if;

  perform private.set_trusted(true);
  insert into public.organizations (name, slug, website, created_by)
  values (trim(p_name), lower(trim(p_slug)), v_req.website, null)
  returning * into v_org;
  insert into public.organization_settings (organization_id) values (v_org.id);
  perform private.seed_default_roles(v_org.id);

  insert into public.organization_invitations
    (organization_id, email, expires_at, invited_by, last_sent_at, send_count)
  values (v_org.id, v_req.email, now() + interval '14 days', v_user, now(), 1)
  returning * into v_inv;
  insert into public.organization_invitation_roles (invitation_id, role_id, organization_id)
  select v_inv.id, r.id, v_org.id from public.roles r where r.organization_id = v_org.id and r.key = 'owner';
  insert into private.invitation_tokens (invitation_id, token_hash)
  values (v_inv.id, private.hash_token(v_token));

  update public.access_requests
     set status = 'approved', decided_by = v_user, decided_at = now(), organization_id = v_org.id
   where id = p_request_id;
  perform private.set_trusted(false);

  return query select v_org.id, v_token, v_inv.email, v_inv.expires_at;
end;
$$;

create or replace function public.decline_access_request(p_request_id uuid, p_note text default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if (select auth.uid()) is null or not private.is_super_admin() then
    raise exception 'Only super admins can decline requests' using errcode = '42501';
  end if;
  update public.access_requests
     set status = 'declined', decided_by = (select auth.uid()), decided_at = now(), decision_note = nullif(trim(p_note), '')
   where id = p_request_id and status = 'pending';
  if not found then
    raise exception 'This request is not waiting for a decision' using errcode = '22023';
  end if;
end;
$$;
revoke execute on function public.approve_access_request(uuid, text, text) from public, anon;
revoke execute on function public.decline_access_request(uuid, text) from public, anon;
grant execute on function public.approve_access_request(uuid, text, text) to authenticated;
grant execute on function public.decline_access_request(uuid, text) to authenticated;

-- -----------------------------------------------------------------------------
-- 3. One organization per person
-- -----------------------------------------------------------------------------
create or replace function public.create_organization(p_name text, p_slug text)
returns public.organizations
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user  uuid := (select auth.uid());
  v_super boolean;
  v_org   public.organizations;
  v_membership uuid;
begin
  if v_user is null then
    raise exception 'Not authenticated' using errcode = '42501';
  end if;
  v_super := private.is_super_admin();
  if not v_super then
    if not coalesce((select open_organization_creation from private.app_settings), false) then
      raise exception 'Only TryGone can create organizations. Ask for an invitation.' using errcode = '42501';
    end if;
    if exists (select 1 from public.organizations o
               where o.deleted_at is null and (o.created_by = v_user or private.user_is_owner(v_user, o.id))) then
      raise exception 'You can only create one organization' using errcode = '42501';
    end if;
  end if;
  perform private.check_rate_limit('create_org:' || v_user, 20, interval '1 hour');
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
