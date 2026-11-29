-- =============================================================================
-- TryGone OS — 20261129000500 Hardening
--
-- Requires 20261129000100 … 000400.
--
-- 1. Only super admins (TryGone) create organizations. Others join by
--    invitation. To open it up again:
--      update private.app_settings set open_organization_creation = true;
-- 2. Internal notes: task comments clients can't see, and a team-only thread
--    next to each project's client discussion.
-- 3. Leave can't exceed what is left of the yearly allowance.
-- 4. public.app_errors: server errors, readable by super admins in /admin.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. Who may create organizations
-- -----------------------------------------------------------------------------
create table private.app_settings (
  id                          boolean primary key default true check (id),
  open_organization_creation  boolean not null default false
);
insert into private.app_settings default values;
alter table private.app_settings enable row level security;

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
  if not exists (select 1 from public.platform_admins where user_id = v_user)
     and not coalesce((select open_organization_creation from private.app_settings), false) then
    raise exception 'Only TryGone can create organizations. Ask for an invitation.' using errcode = '42501';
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

-- -----------------------------------------------------------------------------
-- 2a. Internal task comments
-- -----------------------------------------------------------------------------
alter table public.task_comments add column is_internal boolean not null default false;

drop policy "task_comments: read" on public.task_comments;
create policy "task_comments: read" on public.task_comments for select to authenticated
  using (project_id in (select private.my_project_ids())
         and (not is_internal or organization_id in (select private.my_org_ids())));
drop policy "task_comments: viewers comment" on public.task_comments;
create policy "task_comments: viewers comment" on public.task_comments for insert to authenticated
  with check (project_id in (select private.my_project_ids())
              and (not is_internal or organization_id in (select private.my_org_ids())));
drop policy "task_comments: authors edit" on public.task_comments;
create policy "task_comments: authors edit" on public.task_comments for update to authenticated
  using (author_id = (select auth.uid()) and project_id in (select private.my_project_ids()))
  with check (author_id = (select auth.uid()) and project_id in (select private.my_project_ids())
              and (not is_internal or organization_id in (select private.my_org_ids())));

create or replace function private.before_task_comment()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_project uuid;
  v_org     uuid;
begin
  if tg_op = 'INSERT' then
    new.author_id := (select auth.uid());
  elsif new.body is distinct from old.body then
    new.edited_at := now();
  end if;
  select project_id, organization_id into v_project, v_org from public.tasks where id = new.task_id;
  -- Mentions notify with the text: only people who may read this comment.
  select coalesce(array_agg(distinct u), '{}') into new.mentioned_user_ids
    from unnest(new.mentioned_user_ids) u
   where private.user_can_access_project(u, v_project)
     and (not new.is_internal or not private.user_is_external(u, v_org));
  return new;
end;
$$;

-- -----------------------------------------------------------------------------
-- 2b. A team-only thread for every project
-- -----------------------------------------------------------------------------
alter table public.conversations add column is_internal boolean not null default false;
alter table public.conversations add constraint conversations_internal_is_thread
  check (not is_internal or is_project_thread);
drop index public.conversations_project_thread_key;
create unique index conversations_project_thread_key
  on public.conversations (project_id, is_internal) where is_project_thread;

create or replace function private.create_project_thread()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.conversations
    (organization_id, kind, is_private, project_id, is_project_thread, is_internal, created_by)
  values (new.organization_id, 'group', true, new.id, true, false, null),
         (new.organization_id, 'group', true, new.id, true, true, null);
  return null;
end;
$$;

insert into public.conversations
  (organization_id, kind, is_private, project_id, is_project_thread, is_internal, created_by)
select p.organization_id, 'group', true, p.id, true, true, null from public.projects p
on conflict do nothing;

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
    new.is_internal := false;
    return new;
  end if;
  if new.is_project_thread is distinct from old.is_project_thread
     or new.is_internal is distinct from old.is_internal
     or (old.is_project_thread and (new.project_id is distinct from old.project_id or new.kind is distinct from old.kind)) then
    raise exception 'A project discussion cannot be moved or converted' using errcode = '42501';
  end if;
  return new;
end;
$$;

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
  where c.is_project_thread and c.project_id in (select private.my_project_ids())
    and (not c.is_internal or c.organization_id in (select private.my_org_ids()));
$$;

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
                   and private.user_can_access_project(u, c.project_id)
                   and (not c.is_internal or not private.user_is_external(u, c.organization_id)));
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
      case when v_conv.is_project_thread
           then '/o/' || v_slug || '/projects/' || v_project.key || '/discussion'
                || case when v_conv.is_internal then '?tab=team' else '?tab=client' end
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
-- 3. Leave stays within the allowance
-- -----------------------------------------------------------------------------
create or replace function private.count_leave_days()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_days      integer;
  v_year      integer := extract(year from new.starts_on);
  v_allowance numeric;
  v_taken     numeric;
begin
  if private.is_trusted() or new.status = 'cancelled' then
    return new;
  end if;
  if new.ends_on < new.starts_on then
    raise exception 'The end date is before the start date' using errcode = '22023';
  end if;
  if new.ends_on - new.starts_on > 366 then
    raise exception 'A request can cover at most one year' using errcode = '22023';
  end if;
  if not exists (select 1 from public.leave_types t
                 where t.id = new.leave_type_id and t.organization_id = new.organization_id and t.archived_at is null) then
    raise exception 'That leave type is not available' using errcode = '22023';
  end if;
  if new.half_day and new.ends_on <> new.starts_on then
    raise exception 'A half day starts and ends on the same date' using errcode = '22023';
  end if;

  select count(*) into v_days
    from generate_series(new.starts_on::timestamp, new.ends_on::timestamp, interval '1 day') as d
   where extract(isodow from d) < 6
     and not exists (select 1 from public.holidays h
                     where h.organization_id = new.organization_id and h.holiday_date = d::date);
  if v_days = 0 then
    raise exception 'Those dates are all weekends or holidays' using errcode = '22023';
  end if;
  new.days := case when new.half_day then 0.5 else v_days end;

  if exists (select 1 from public.leave_requests r
             where r.organization_id = new.organization_id and r.user_id = new.user_id and r.id <> new.id
               and r.status in ('pending', 'approved')
               and r.starts_on <= new.ends_on and r.ends_on >= new.starts_on) then
    raise exception 'You already have leave requested on some of those dates' using errcode = '22023';
  end if;

  -- A personal allocation for the year replaces the leave type's default.
  select coalesce(
           (select b.allocated_days + b.carried_over from public.leave_balances b
             where b.organization_id = new.organization_id and b.user_id = new.user_id
               and b.leave_type_id = new.leave_type_id and b.year = v_year),
           (select t.annual_allowance_days from public.leave_types t where t.id = new.leave_type_id))
    into v_allowance;
  if v_allowance is not null then
    select coalesce(sum(r.days), 0) into v_taken from public.leave_requests r
     where r.organization_id = new.organization_id and r.user_id = new.user_id
       and r.leave_type_id = new.leave_type_id and r.id <> new.id
       and r.status in ('pending', 'approved') and extract(year from r.starts_on) = v_year;
    if v_taken + new.days > v_allowance then
      raise exception 'Not enough leave left: % day(s) available', trim_scale(greatest(v_allowance - v_taken, 0))
        using errcode = '22023';
    end if;
  end if;
  return new;
end;
$$;

-- -----------------------------------------------------------------------------
-- 4. Server errors
-- -----------------------------------------------------------------------------
create table public.app_errors (
  id          bigint generated always as identity primary key,
  message     text not null check (char_length(message) <= 2000),
  digest      text,
  method      text,
  path        text,
  stack       text check (char_length(stack) <= 8000),
  created_at  timestamptz not null default now()
);
create index app_errors_created_idx on public.app_errors (created_at desc);
alter table public.app_errors enable row level security;
-- No policies: only the service role reads or writes.
revoke all on public.app_errors from anon, authenticated;
revoke all on sequence public.app_errors_id_seq from anon, authenticated;
grant all on public.app_errors to service_role;
grant usage, select on sequence public.app_errors_id_seq to service_role;
