-- =============================================================================
-- TryGone OS — 20261129000200 HR, messages, teams, role editor, attachments
--
-- Requires 20261129000100_clients_superadmin_projects.sql.
-- The tables already exist; this adds the rules the screens depend on.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- Files (org-files bucket)
--   path: {org}/tasks/{task_id}/{file}  or  {org}/conversations/{id}/{file}
-- Clients may use task and conversation files they can see. Replacing or
-- deleting a file there needs to be its uploader or a manager/moderator.
-- -----------------------------------------------------------------------------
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

create or replace function private.can_change_org_file(p_name text, p_owner text)
returns boolean
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_parts text[] := string_to_array(p_name, '/');
  v_id    uuid   := private.try_uuid(v_parts[3]);
begin
  if not private.can_access_org_file(p_name, true) then
    return false;
  end if;
  case v_parts[2]
    when 'tasks' then
      return coalesce(p_owner = (select auth.uid())::text, false)
          or exists (select 1 from public.tasks t where t.id = v_id
                     and t.project_id in (select private.my_managed_project_ids()));
    when 'conversations' then
      return coalesce(p_owner = (select auth.uid())::text, false)
          or v_id in (select private.my_moderated_conversation_ids());
    else
      return true;
  end case;
end;
$$;

drop policy "org-files: update" on storage.objects;
create policy "org-files: update" on storage.objects for update to authenticated
  using (bucket_id = 'org-files' and private.can_change_org_file(name, owner_id))
  with check (bucket_id = 'org-files' and private.can_change_org_file(name, owner_id));
drop policy "org-files: delete" on storage.objects;
create policy "org-files: delete" on storage.objects for delete to authenticated
  using (bucket_id = 'org-files' and private.can_change_org_file(name, owner_id));

-- An attachment row must point inside its own task's or conversation's folder.
create or replace function private.guard_attachment_path()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_row    jsonb := to_jsonb(new);
  v_prefix text;
begin
  if private.is_trusted() then
    return new;
  end if;
  v_prefix := (v_row ->> 'organization_id') || '/' || tg_argv[0] || '/' || (v_row ->> tg_argv[1]) || '/';
  if position(v_prefix in new.storage_path) <> 1 or new.storage_path like '%..%' then
    raise exception 'The file is not in the right folder' using errcode = '42501';
  end if;
  return new;
end;
$$;
-- "zz": runs after the *_fill_scope triggers.
create trigger task_attachments_zz_path before insert or update on public.task_attachments
  for each row execute function private.guard_attachment_path('tasks', 'task_id');
create trigger message_attachments_zz_path before insert or update on public.message_attachments
  for each row execute function private.guard_attachment_path('conversations', 'conversation_id');

drop policy "task_attachments: uploader or managers delete" on public.task_attachments;
create policy "task_attachments: uploader or managers delete" on public.task_attachments for delete to authenticated
  using ((uploaded_by = (select auth.uid()) and project_id in (select private.my_project_ids()))
         or project_id in (select private.my_managed_project_ids()));

drop policy "message_attachments: members upload" on public.message_attachments;
create policy "message_attachments: authors attach" on public.message_attachments for insert to authenticated
  with check (
    uploaded_by = (select auth.uid())
    and conversation_id in (select private.my_conversation_ids())
    and exists (select 1 from public.messages m where m.id = message_id and m.author_id = (select auth.uid()))
  );
drop policy "message_attachments: uploader deletes" on public.message_attachments;
create policy "message_attachments: uploader or moderator deletes" on public.message_attachments for delete to authenticated
  using ((uploaded_by = (select auth.uid()) and conversation_id in (select private.my_conversation_ids()))
         or conversation_id in (select private.my_moderated_conversation_ids()));

-- -----------------------------------------------------------------------------
-- Messages
-- -----------------------------------------------------------------------------
-- A super admin who is not a member can create a channel without a seat in it.
create or replace function private.after_conversation_created()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.created_by is not null and new.kind <> 'direct' then
    insert into public.conversation_members (conversation_id, organization_id, user_id, role)
    select new.id, new.organization_id, new.created_by, 'owner'
     where exists (select 1 from public.organization_memberships
                   where organization_id = new.organization_id and user_id = new.created_by)
    on conflict do nothing;
  end if;
  return null;
end;
$$;

create or replace function private.notify_direct_message()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_conv public.conversations;
  v_slug text;
  v_name text;
  v_user uuid;
begin
  select * into v_conv from public.conversations where id = new.conversation_id;
  if v_conv.kind <> 'direct' then
    return null;
  end if;
  select slug into v_slug from public.organizations where id = new.organization_id;
  select coalesce(full_name, email) into v_name from public.profiles where id = new.author_id;
  for v_user in
    select cm.user_id from public.conversation_members cm
     where cm.conversation_id = new.conversation_id and cm.user_id is distinct from new.author_id
       and cm.notify <> 'none'
  loop
    continue when v_user = any (new.mentioned_user_ids);  -- already notified as a mention
    -- One unread notification per conversation, however many messages arrive.
    continue when exists (select 1 from public.notifications n
                          where n.user_id = v_user and n.type = 'message.direct' and n.read_at is null
                            and n.data ->> 'conversation_id' = new.conversation_id::text);
    perform private.notify(
      v_user, new.organization_id, 'messaging', 'message.direct',
      'New message from ' || coalesce(v_name, 'a colleague'), left(new.body, 280),
      '/o/' || v_slug || '/messages/' || new.conversation_id,
      jsonb_build_object('conversation_id', new.conversation_id));
  end loop;
  return null;
end;
$$;
create trigger messages_notify_direct after insert on public.messages
  for each row execute function private.notify_direct_message();

-- -----------------------------------------------------------------------------
-- Teams
-- -----------------------------------------------------------------------------
create or replace function private.guard_team_member()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if private.user_is_external(new.user_id, new.organization_id) then
    raise exception 'Clients cannot join teams' using errcode = '42501';
  end if;
  return new;
end;
$$;
create trigger team_members_zz_guard before insert or update on public.team_members
  for each row execute function private.guard_team_member();

-- -----------------------------------------------------------------------------
-- Role editor
-- -----------------------------------------------------------------------------
-- Create or change a role and its permissions in one step. SECURITY INVOKER:
-- row policies and the escalation guards decide what the caller may do.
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
     where id = v_id and organization_id = p_organization_id and not grants_all and not is_external;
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

-- Deleting needs checks the caller can't make alone (invitations in flight).
create or replace function public.delete_role(p_role_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_role public.roles;
begin
  select * into v_role from public.roles where id = p_role_id for update;
  if v_role.id is null or (select auth.uid()) is null
     or not private.has_permission(v_role.organization_id, 'roles.manage') then
    raise exception 'You do not have permission to delete roles' using errcode = '42501';
  end if;
  if v_role.is_system then
    raise exception 'System roles cannot be deleted' using errcode = '42501';
  end if;
  if not private.can_grant_role(p_role_id) then
    raise exception 'You cannot delete a role with permissions you do not hold' using errcode = '42501';
  end if;
  if exists (select 1 from public.membership_roles where role_id = p_role_id) then
    raise exception 'People still have this role. Give them another one first.' using errcode = '22023';
  end if;
  if exists (select 1 from public.organization_invitation_roles ir
             join public.organization_invitations i on i.id = ir.invitation_id
             where ir.role_id = p_role_id and i.status in ('pending', 'expired')) then
    raise exception 'A pending invitation uses this role. Revoke it first.' using errcode = '22023';
  end if;
  perform private.set_trusted(true);
  delete from public.roles where id = p_role_id;
  perform private.set_trusted(false);
end;
$$;

revoke execute on function public.save_role(uuid, uuid, text, text, text[]) from public, anon;
revoke execute on function public.delete_role(uuid) from public, anon;
grant execute on function public.save_role(uuid, uuid, text, text, text[]) to authenticated;
grant execute on function public.delete_role(uuid) to authenticated;

-- -----------------------------------------------------------------------------
-- HR: attendance times come from the server
-- -----------------------------------------------------------------------------
create or replace function private.guard_attendance()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if private.is_trusted()
     or new.organization_id in (select private.orgs_with_permission('attendance.manage')) then
    if new.source <> 'self' then
      new.corrected_by := (select auth.uid());
    end if;
    return new;
  end if;
  if new.user_id <> (select auth.uid()) then
    raise exception 'You can only record your own attendance' using errcode = '42501';
  end if;
  if new.work_date not between current_date - 1 and current_date + 1 then
    raise exception 'Attendance can only be recorded for today' using errcode = '42501';
  end if;
  if tg_op = 'UPDATE' and (old.source <> 'self' or new.work_date <> old.work_date) then
    raise exception 'This attendance record was corrected by HR' using errcode = '42501';
  end if;
  new.source := 'self';
  new.corrected_by := null;
  if new.status not in ('present', 'remote', 'half_day') then
    raise exception 'Use a leave request for absences' using errcode = '42501';
  end if;

  if tg_op = 'INSERT' then
    new.check_in_at := now();
    new.check_out_at := null;
  else
    new.check_in_at := coalesce(old.check_in_at, now());
    if new.check_out_at is distinct from old.check_out_at then
      if old.check_out_at is not null then
        raise exception 'You have already checked out' using errcode = '42501';
      end if;
      new.check_out_at := now();
    end if;
  end if;
  return new;
end;
$$;

-- -----------------------------------------------------------------------------
-- HR: leave days are counted by the database (weekdays minus holidays) and
-- requests can't overlap.
-- -----------------------------------------------------------------------------
create or replace function private.count_leave_days()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_days integer;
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
  return new;
end;
$$;
-- "zz": runs after leave_requests_guard has set the requester.
create trigger leave_requests_zz_days before insert or update on public.leave_requests
  for each row execute function private.count_leave_days();

-- -----------------------------------------------------------------------------
-- HR: performance reviews
--   * nobody reviews themselves or writes their own manager assessment
--   * the employee never sees a draft assessment while writing their own
-- -----------------------------------------------------------------------------
create or replace function private.guard_review_content()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if private.is_trusted() then
    return new;
  end if;
  if new.reviewee_id = new.reviewer_id then
    raise exception 'The reviewer must be someone else' using errcode = '22023';
  end if;
  if new.status = 'self_review' and (new.manager_assessment is not null or new.rating is not null) then
    raise exception 'Add the assessment and rating after the self review' using errcode = '22023';
  end if;
  if tg_op = 'UPDATE' then
    if (new.reviewee_id is distinct from old.reviewee_id or new.reviewer_id is distinct from old.reviewer_id)
       and new.organization_id not in (select private.orgs_with_permission('performance.manage')) then
      raise exception 'You cannot change who is in this review' using errcode = '42501';
    end if;
    if old.reviewee_id = (select auth.uid())
       and (new.manager_assessment is distinct from old.manager_assessment
            or new.rating is distinct from old.rating
            or new.status is distinct from old.status) then
      raise exception 'You can only write your self assessment' using errcode = '42501';
    end if;
  end if;
  return new;
end;
$$;
create trigger performance_reviews_zz_content before insert or update on public.performance_reviews
  for each row execute function private.guard_review_content();

create or replace function private.notify_review()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_slug text;
begin
  if tg_op = 'UPDATE' and new.status = old.status then
    return null;
  end if;
  if new.status not in ('self_review', 'shared') then
    return null;
  end if;
  select slug into v_slug from public.organizations where id = new.organization_id;
  perform private.notify(
    new.reviewee_id, new.organization_id, 'hr', 'review.' || new.status,
    case when new.status = 'self_review' then 'Write your self review for ' || new.cycle
         else 'Your ' || new.cycle || ' review is ready' end,
    null, '/o/' || v_slug || '/hr/reviews/' || new.id, jsonb_build_object('review_id', new.id));
  return null;
end;
$$;
create trigger performance_reviews_notify after insert or update of status on public.performance_reviews
  for each row execute function private.notify_review();
