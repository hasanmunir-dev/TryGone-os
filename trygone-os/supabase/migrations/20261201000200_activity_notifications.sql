-- =============================================================================
-- TryGone OS — 20261201000200 Notifications for everything else that happens
--
-- Requires 20261201000100. Safe to run again.
--
-- In-app notifications (which the app also shows as browser notifications) for
-- task changes, comments and files, projects, sprints, teams, groups and
-- channels, invitations, roles, HR and access requests. No new emails.
-- private.notify() already skips whoever did it, respects each person's
-- choices and hides staff names from clients.
--
-- Deletions only notify when a person made them directly: when a whole
-- organization, project or account is removed, nothing is written.
-- =============================================================================

-- Everyone who follows a task: assignees, its creator and earlier commenters,
-- as long as they can still open the project.
create or replace function private.task_followers(p_task uuid)
returns setof uuid
language sql
stable
security definer
set search_path = ''
as $$
  select f.user_id
    from public.tasks t
    cross join lateral (
      select a.user_id from public.task_assignees a where a.task_id = t.id
      union
      select t.created_by
      union
      select c.author_id from public.task_comments c where c.task_id = t.id and c.deleted_at is null
    ) f
    join public.organization_memberships m
      on m.organization_id = t.organization_id and m.user_id = f.user_id and m.status = 'active'
   where t.id = p_task and private.user_can_access_project(f.user_id, t.project_id);
$$;
revoke execute on function private.task_followers(uuid) from public, anon, authenticated;

-- The people named on a project: members, its team and its lead.
create or replace function private.project_followers(p_project uuid)
returns setof uuid
language sql
stable
security definer
set search_path = ''
as $$
  select f.user_id
    from public.projects p
    cross join lateral (
      select pm.user_id from public.project_members pm where pm.project_id = p.id
      union
      select tm.user_id from public.team_members tm where tm.team_id = p.team_id
      union
      select p.lead_user_id
    ) f
    join public.organization_memberships m
      on m.organization_id = p.organization_id and m.user_id = f.user_id and m.status = 'active'
   where p.id = p_project;
$$;
revoke execute on function private.project_followers(uuid) from public, anon, authenticated;

create or replace function private.person_name(p_user uuid)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce((select coalesce(full_name, email) from public.profiles where id = p_user), 'Someone');
$$;
revoke execute on function private.person_name(uuid) from public, anon, authenticated;

-- -----------------------------------------------------------------------------
-- Tasks
-- -----------------------------------------------------------------------------
create or replace function private.notify_task_activity()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_task    public.tasks;
  v_project public.projects;
  v_slug    text;
  v_link    text;
  v_ref     text;
  v_user    uuid;
  v_changes text[] := '{}';
  v_data    jsonb;
begin
  if tg_table_name = 'tasks' then
    v_task := new;
  else
    select * into v_task from public.tasks where id = new.task_id;
  end if;
  select * into v_project from public.projects where id = v_task.project_id;
  select slug into v_slug from public.organizations where id = v_task.organization_id;
  if v_task.id is null or v_project.id is null or v_slug is null then
    return null;
  end if;
  v_ref  := v_project.key || '-' || v_task.number;
  v_link := '/o/' || v_slug || '/projects/' || v_project.key || '/tasks/' || v_task.number;
  v_data := jsonb_build_object('task_id', v_task.id, 'project_id', v_project.id);

  if tg_table_name = 'task_comments' then
    for v_user in select private.task_followers(v_task.id) loop
      continue when v_user = new.author_id or v_user = any (new.mentioned_user_ids);
      continue when new.is_internal and private.user_is_external(v_user, v_task.organization_id);
      perform private.notify(v_user, v_task.organization_id, 'tasks', 'task.commented',
        'New comment on ' || v_ref || ': ' || v_task.title, left(private.plain_text(new.body), 280),
        v_link || '#comment-' || new.id, v_data);
    end loop;
  elsif tg_table_name = 'task_attachments' then
    for v_user in select private.task_followers(v_task.id) loop
      continue when v_user = new.uploaded_by;
      perform private.notify(v_user, v_task.organization_id, 'tasks', 'task.file_added',
        'A file was added to ' || v_ref, new.file_name, v_link, v_data);
    end loop;
  elsif tg_op = 'INSERT' then
    if v_project.lead_user_id is not null and (select auth.uid()) is not null then
      perform private.notify(v_project.lead_user_id, v_task.organization_id, 'projects', 'task.created',
        'New task ' || v_ref || ': ' || v_task.title, 'In ' || v_project.name, v_link, v_data);
    end if;
  else
    -- Background jobs don't announce their changes.
    if (select auth.uid()) is null then
      return null;
    end if;
    if new.deleted_at is not null and old.deleted_at is null then
      v_changes := array['Deleted'];
      v_link := '/o/' || v_slug || '/projects/' || v_project.key;
    elsif new.deleted_at is null then
      if new.status_id is distinct from old.status_id then
        v_changes := v_changes || ('Status: ' || (select name from public.task_statuses where id = new.status_id));
      end if;
      if new.priority is distinct from old.priority then
        v_changes := v_changes || ('Priority: ' || initcap(new.priority::text));
      end if;
      if new.due_at is distinct from old.due_at then
        v_changes := v_changes || ('Due date: ' || coalesce(to_char(new.due_at, 'FMDD Mon YYYY'), 'removed'));
      end if;
      if new.title is distinct from old.title then
        v_changes := v_changes || 'Title changed'::text;
      end if;
      if new.description is distinct from old.description then
        v_changes := v_changes || 'Description changed'::text;
      end if;
    end if;
    if cardinality(v_changes) = 0 then
      return null;
    end if;
    for v_user in
      select f from private.task_followers(v_task.id) f
       -- Commenters alone aren't told about every field.
       where f = v_task.created_by
          or exists (select 1 from public.task_assignees a where a.task_id = v_task.id and a.user_id = f)
    loop
      perform private.notify(v_user, v_task.organization_id, 'tasks', 'task.updated',
        v_ref || ': ' || v_task.title, array_to_string(v_changes, ' · '), v_link, v_data);
    end loop;
  end if;
  return null;
end;
$$;
drop trigger if exists task_comments_zz_activity on public.task_comments;
create trigger task_comments_zz_activity after insert on public.task_comments
  for each row execute function private.notify_task_activity();
drop trigger if exists task_attachments_zz_activity on public.task_attachments;
create trigger task_attachments_zz_activity after insert on public.task_attachments
  for each row execute function private.notify_task_activity();
drop trigger if exists tasks_zz_activity on public.tasks;
create trigger tasks_zz_activity after insert or update on public.tasks
  for each row execute function private.notify_task_activity();

create or replace function private.notify_task_unassigned()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_task    public.tasks;
  v_project public.projects;
  v_slug    text;
begin
  if (select auth.uid()) is null then
    return null;
  end if;
  select * into v_task from public.tasks where id = old.task_id and deleted_at is null;
  select * into v_project from public.projects where id = old.project_id;
  select slug into v_slug from public.organizations where id = old.organization_id;
  if v_task.id is null or v_project.id is null or v_slug is null
     or not exists (select 1 from public.organization_memberships m
                    where m.organization_id = old.organization_id and m.user_id = old.user_id and m.status = 'active')
     or not private.user_can_access_project(old.user_id, old.project_id) then
    return null;
  end if;
  perform private.notify(old.user_id, old.organization_id, 'tasks', 'task.unassigned',
    v_project.key || '-' || v_task.number || ': ' || v_task.title, 'You were unassigned',
    '/o/' || v_slug || '/projects/' || v_project.key || '/tasks/' || v_task.number,
    jsonb_build_object('task_id', v_task.id));
  return null;
end;
$$;
drop trigger if exists task_assignees_zz_removed on public.task_assignees;
create trigger task_assignees_zz_removed after delete on public.task_assignees
  for each row execute function private.notify_task_unassigned();

-- -----------------------------------------------------------------------------
-- Projects and sprints
-- -----------------------------------------------------------------------------
create or replace function private.notify_project_member()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_row     public.project_members := coalesce(new, old);
  v_project public.projects;
  v_slug    text;
begin
  select * into v_project from public.projects where id = v_row.project_id and deleted_at is null;
  select slug into v_slug from public.organizations where id = v_row.organization_id;
  if (select auth.uid()) is null or v_project.id is null or v_slug is null
     or not exists (select 1 from public.organization_memberships m
                    where m.organization_id = v_row.organization_id and m.user_id = v_row.user_id
                      and m.status = 'active') then
    return null;
  end if;
  if tg_op = 'INSERT' then
    perform private.notify(v_row.user_id, v_row.organization_id, 'projects', 'project.added',
      'You were added to ' || v_project.name, null,
      '/o/' || v_slug || '/projects/' || v_project.key, jsonb_build_object('project_id', v_project.id));
  else
    perform private.notify(v_row.user_id, v_row.organization_id, 'projects', 'project.removed',
      'You were removed from ' || v_project.name, null,
      '/o/' || v_slug || '/projects', jsonb_build_object('project_id', v_project.id));
  end if;
  return null;
end;
$$;
drop trigger if exists project_members_zz_notify on public.project_members;
create trigger project_members_zz_notify after insert or delete on public.project_members
  for each row execute function private.notify_project_member();

create or replace function private.notify_project_progress()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_project public.projects;
  v_slug    text;
  v_user    uuid;
  v_title   text;
begin
  if (select auth.uid()) is null or new.status is not distinct from old.status then
    return null;
  end if;
  if tg_table_name = 'projects' then
    v_project := new;
    v_title := new.name || ' is now ' || replace(new.status::text, '_', ' ');
  else
    if new.status not in ('active', 'completed') then
      return null;
    end if;
    select * into v_project from public.projects where id = new.project_id;
    v_title := new.name || case when new.status = 'active' then ' started' else ' was completed' end;
  end if;
  select slug into v_slug from public.organizations where id = v_project.organization_id;
  for v_user in select private.project_followers(v_project.id) loop
    -- Sprints are how the team works; clients aren't told.
    continue when tg_table_name = 'sprints' and private.user_is_external(v_user, v_project.organization_id);
    perform private.notify(v_user, v_project.organization_id, 'projects',
      case when tg_table_name = 'projects' then 'project.status' else 'sprint.status' end,
      v_title, case when tg_table_name = 'sprints' then 'In ' || v_project.name end,
      '/o/' || v_slug || '/projects/' || v_project.key
        || case when tg_table_name = 'sprints' then '/sprints' else '' end,
      jsonb_build_object('project_id', v_project.id));
  end loop;
  return null;
end;
$$;
drop trigger if exists projects_zz_progress on public.projects;
create trigger projects_zz_progress after update of status on public.projects
  for each row execute function private.notify_project_progress();
drop trigger if exists sprints_zz_progress on public.sprints;
create trigger sprints_zz_progress after update of status on public.sprints
  for each row execute function private.notify_project_progress();

-- -----------------------------------------------------------------------------
-- Teams, departments, groups and channels
-- -----------------------------------------------------------------------------
create or replace function private.notify_team_member()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_row   public.team_members := coalesce(new, old);
  v_name  text;
  v_slug  text;
  v_title text;
begin
  select name into v_name from public.teams where id = v_row.team_id and archived_at is null;
  select slug into v_slug from public.organizations where id = v_row.organization_id;
  if (select auth.uid()) is null or v_name is null or v_slug is null
     or not exists (select 1 from public.organization_memberships m
                    where m.organization_id = v_row.organization_id and m.user_id = v_row.user_id
                      and m.status = 'active') then
    return null;
  end if;
  if tg_op = 'INSERT' then
    v_title := 'You joined the team ' || v_name || case when new.role = 'lead' then ' as its lead' else '' end;
  elsif tg_op = 'DELETE' then
    v_title := 'You were removed from the team ' || v_name;
  elsif new.role is distinct from old.role then
    v_title := case when new.role = 'lead' then 'You now lead the team ' else 'You no longer lead the team ' end || v_name;
  else
    return null;
  end if;
  perform private.notify(v_row.user_id, v_row.organization_id, 'teams', 'team.membership', v_title, null,
    '/o/' || v_slug || '/teams' || case when tg_op = 'DELETE' then '' else '/' || v_row.team_id end,
    jsonb_build_object('team_id', v_row.team_id));
  return null;
end;
$$;
drop trigger if exists team_members_zz_notify on public.team_members;
create trigger team_members_zz_notify after insert or update or delete on public.team_members
  for each row execute function private.notify_team_member();

create or replace function private.notify_department_head()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_slug text;
begin
  if (select auth.uid()) is null or new.head_user_id is null
     or (tg_op = 'UPDATE' and new.head_user_id is not distinct from old.head_user_id) then
    return null;
  end if;
  select slug into v_slug from public.organizations where id = new.organization_id;
  perform private.notify(new.head_user_id, new.organization_id, 'teams', 'department.head',
    'You head the ' || new.name || ' department', null, '/o/' || v_slug || '/teams',
    jsonb_build_object('department_id', new.id));
  return null;
end;
$$;
drop trigger if exists departments_zz_head on public.departments;
create trigger departments_zz_head after insert or update of head_user_id on public.departments
  for each row execute function private.notify_department_head();

create or replace function private.notify_conversation_added()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_conv public.conversations;
  v_slug text;
begin
  if (select auth.uid()) is null or new.user_id = (select auth.uid()) then
    return null;
  end if;
  select * into v_conv from public.conversations where id = new.conversation_id;
  if v_conv.id is null or v_conv.kind = 'direct' or v_conv.is_project_thread then
    return null;
  end if;
  select slug into v_slug from public.organizations where id = new.organization_id;
  perform private.notify(new.user_id, new.organization_id, 'messaging', 'conversation.added',
    'You were added to ' || case when v_conv.kind = 'channel' then '#' else '' end || coalesce(v_conv.name, 'a group'),
    'By ' || private.person_name((select auth.uid())),
    '/o/' || v_slug || '/messages/' || v_conv.id,
    jsonb_build_object('conversation_id', v_conv.id));
  return null;
end;
$$;
drop trigger if exists conversation_members_zz_added on public.conversation_members;
create trigger conversation_members_zz_added after insert on public.conversation_members
  for each row execute function private.notify_conversation_added();

-- -----------------------------------------------------------------------------
-- People: invitations and roles
-- -----------------------------------------------------------------------------
create or replace function private.notify_invitation_accepted()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_org public.organizations;
begin
  if new.status <> 'accepted' or old.status = 'accepted' or new.invited_by is null
     or not exists (select 1 from public.organization_memberships m
                    where m.organization_id = new.organization_id and m.user_id = new.invited_by
                      and m.status = 'active') then
    return null;
  end if;
  select * into v_org from public.organizations where id = new.organization_id;
  perform private.notify(new.invited_by, new.organization_id, 'members', 'invitation.accepted',
    new.email || ' joined ' || v_org.name, 'They accepted your invitation',
    '/o/' || v_org.slug || '/people', jsonb_build_object('invitation_id', new.id));
  return null;
end;
$$;
drop trigger if exists organization_invitations_zz_accepted on public.organization_invitations;
create trigger organization_invitations_zz_accepted after update of status on public.organization_invitations
  for each row execute function private.notify_invitation_accepted();

create or replace function private.notify_role_change()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_member public.organization_memberships;
  v_role   text;
  v_slug   text;
begin
  select * into v_member from public.organization_memberships where id = new.membership_id and status = 'active';
  -- A role given while joining isn't a change.
  if (select auth.uid()) is null or v_member.id is null or v_member.joined_at > now() - interval '1 minute' then
    return null;
  end if;
  select name into v_role from public.roles where id = new.role_id;
  select slug into v_slug from public.organizations where id = new.organization_id;
  perform private.notify(v_member.user_id, new.organization_id, 'members', 'member.role',
    'Your role is now ' || v_role, null, '/o/' || v_slug, jsonb_build_object('role_id', new.role_id));
  return null;
end;
$$;
drop trigger if exists membership_roles_zz_notify on public.membership_roles;
create trigger membership_roles_zz_notify after insert on public.membership_roles
  for each row execute function private.notify_role_change();

-- -----------------------------------------------------------------------------
-- HR
-- -----------------------------------------------------------------------------
create or replace function private.notify_hr_activity()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor uuid := (select auth.uid());
  v_slug  text;
  v_user  uuid;
begin
  if v_actor is null then
    return null;
  end if;
  select slug into v_slug from public.organizations where id = new.organization_id;

  if tg_table_name = 'leave_requests' then
    if new.status = 'cancelled' and old.status <> 'cancelled' then
      for v_user in select private.users_with_permission(new.organization_id, 'leave.approve') loop
        continue when v_user = new.user_id;
        perform private.notify(v_user, new.organization_id, 'hr', 'leave.cancelled',
          private.person_name(new.user_id) || ' cancelled a leave request',
          to_char(new.starts_on, 'FMDD Mon') || ' to ' || to_char(new.ends_on, 'FMDD Mon YYYY'),
          '/o/' || v_slug || '/hr/leave/' || new.id, jsonb_build_object('leave_request_id', new.id));
      end loop;
    end if;
  elsif tg_table_name = 'attendance' then
    if new.source <> 'self' and new.user_id <> v_actor then
      perform private.notify(new.user_id, new.organization_id, 'hr', 'attendance.corrected',
        'Your attendance for ' || to_char(new.work_date, 'FMDD Mon YYYY') || ' was updated', null,
        '/o/' || v_slug || '/hr', jsonb_build_object('attendance_id', new.id));
    end if;
  elsif tg_table_name = 'employee_profiles' then
    if tg_op = 'UPDATE' and (to_jsonb(new) - 'updated_at') = (to_jsonb(old) - 'updated_at') then
      return null;
    end if;
    perform private.notify(new.user_id, new.organization_id, 'hr', 'employee.updated',
      'Your work details were updated', null, '/account/work', '{}'::jsonb);
  elsif tg_table_name = 'employment_records' then
    perform private.notify(new.user_id, new.organization_id, 'hr', 'employment.record',
      'A record was added to your employment history', null, '/account/work',
      jsonb_build_object('record_id', new.id));
  elsif tg_table_name = 'holidays' then
    if new.holiday_date >= current_date then
      for v_user in
        select m.user_id from public.organization_memberships m
         where m.organization_id = new.organization_id and m.status = 'active'
           and not private.user_is_external(m.user_id, new.organization_id)
      loop
        perform private.notify(v_user, new.organization_id, 'hr', 'holiday.added',
          'Holiday: ' || new.name, to_char(new.holiday_date, 'FMDay, FMDD Month YYYY'),
          '/o/' || v_slug || '/hr', jsonb_build_object('holiday_id', new.id));
      end loop;
    end if;
  elsif tg_table_name = 'performance_reviews' then
    if new.reviewee_id = v_actor and coalesce(old.self_assessment, '') = ''
       and coalesce(new.self_assessment, '') <> '' then
      perform private.notify(new.reviewer_id, new.organization_id, 'hr', 'review.self_written',
        private.person_name(new.reviewee_id) || ' wrote their self review', new.cycle,
        '/o/' || v_slug || '/hr/reviews/' || new.id, jsonb_build_object('review_id', new.id));
    end if;
  end if;
  return null;
end;
$$;
drop trigger if exists leave_requests_zz_activity on public.leave_requests;
create trigger leave_requests_zz_activity after update of status on public.leave_requests
  for each row execute function private.notify_hr_activity();
drop trigger if exists attendance_zz_activity on public.attendance;
create trigger attendance_zz_activity after insert or update on public.attendance
  for each row execute function private.notify_hr_activity();
drop trigger if exists employee_profiles_zz_activity on public.employee_profiles;
create trigger employee_profiles_zz_activity after insert or update on public.employee_profiles
  for each row execute function private.notify_hr_activity();
drop trigger if exists employment_records_zz_activity on public.employment_records;
create trigger employment_records_zz_activity after insert on public.employment_records
  for each row execute function private.notify_hr_activity();
drop trigger if exists holidays_zz_activity on public.holidays;
create trigger holidays_zz_activity after insert on public.holidays
  for each row execute function private.notify_hr_activity();
drop trigger if exists performance_reviews_zz_activity on public.performance_reviews;
create trigger performance_reviews_zz_activity after update on public.performance_reviews
  for each row execute function private.notify_hr_activity();

-- -----------------------------------------------------------------------------
-- Certificates withdrawn, and companies asking for access
-- -----------------------------------------------------------------------------
create or replace function private.notify_certificate_revoked()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.revoked_at is not null and old.revoked_at is null and new.user_id is not null
     and exists (select 1 from public.organization_memberships m
                 where m.organization_id = new.organization_id and m.user_id = new.user_id and m.status = 'active') then
    perform private.notify(new.user_id, new.organization_id, 'academy', 'academy.certificate_revoked',
      'A certificate was revoked', new.title, '/account/work', jsonb_build_object('certificate_id', new.id));
  end if;
  return null;
end;
$$;
drop trigger if exists certificates_zz_revoked on public.certificates;
create trigger certificates_zz_revoked after update of revoked_at on public.certificates
  for each row execute function private.notify_certificate_revoked();

create or replace function private.notify_access_request()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid;
begin
  for v_user in select pa.user_id from public.platform_admins pa loop
    perform private.notify(v_user, null, 'organization', 'access.requested',
      'New access request: ' || new.organization_name, new.contact_name || ' (' || new.email || ')',
      '/admin/requests', jsonb_build_object('request_id', new.id));
  end loop;
  return null;
end;
$$;
drop trigger if exists access_requests_zz_notify on public.access_requests;
create trigger access_requests_zz_notify after insert on public.access_requests
  for each row execute function private.notify_access_request();
