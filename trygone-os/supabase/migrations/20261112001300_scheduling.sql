-- =============================================================================
-- TryGone OS — 1300 Scheduling (pg_cron + pg_net + Vault)
--
-- Before running this file, in the Supabase SQL editor create two Vault
-- secrets (values are NOT stored in this migration):
--
--   select vault.create_secret('https://app.trygone.com', 'app_url');
--   select vault.create_secret('<long random string>', 'internal_api_secret');
--
-- `internal_api_secret` must equal INTERNAL_API_SECRET in Vercel. For preview
-- or local development point app_url at that deployment (or leave it unset:
-- dispatch is skipped and emails stay queued).
--
-- Reminder logic is pure SQL. Only email rendering/sending happens in Next.js.
-- =============================================================================

create table private.sent_reminders (
  key         text primary key,
  created_at  timestamptz not null default now()
);

-- Returns true the first time a key is seen.
create or replace function private.first_time(p_key text)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into private.sent_reminders (key) values (p_key);
  return true;
exception when unique_violation then
  return false;
end;
$$;

-- -----------------------------------------------------------------------------
-- Wake the Next.js email dispatcher (fire-and-forget, sent after commit).
-- -----------------------------------------------------------------------------
create or replace function private.dispatch_email_outbox_http()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_url    text;
  v_secret text;
begin
  if not exists (select 1 from pg_catalog.pg_extension where extname = 'pg_net')
     or not exists (select 1 from pg_catalog.pg_namespace where nspname = 'vault')
     or not exists (select 1 from public.email_outbox
                    where (status = 'queued' and next_attempt_at <= now())
                       or (status = 'processing' and locked_at < now() - interval '10 minutes')) then
    return;
  end if;
  execute $q$select decrypted_secret from vault.decrypted_secrets where name = 'app_url'$q$ into v_url;
  execute $q$select decrypted_secret from vault.decrypted_secrets where name = 'internal_api_secret'$q$ into v_secret;
  if v_url is null or v_secret is null then
    return;
  end if;
  execute 'select net.http_post(url := $1, body := $2, headers := $3, timeout_milliseconds := 5000)'
    using v_url || '/api/internal/email/dispatch',
          '{}'::jsonb,
          jsonb_build_object('Content-Type', 'application/json', 'Authorization', 'Bearer ' || v_secret);
end;
$$;

create or replace function private.on_email_enqueued()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform private.dispatch_email_outbox_http();
  return null;
end;
$$;
-- Statement-level: one wake-up per statement, however many rows it queued.
create trigger email_outbox_dispatch after insert on public.email_outbox
  for each statement execute function private.on_email_enqueued();

-- -----------------------------------------------------------------------------
-- Reminders
-- -----------------------------------------------------------------------------
create or replace function private.run_reminders()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  r record;
begin
  -- Task due within 24 hours
  for r in
    select t.id, t.title, t.number, t.due_at, t.organization_id, p.key, p.name as project_name, o.slug, a.user_id
      from public.tasks t
      join public.projects p on p.id = t.project_id
      join public.organizations o on o.id = t.organization_id
      join public.task_assignees a on a.task_id = t.id
     where t.deleted_at is null and t.completed_at is null
       and t.due_at between now() and now() + interval '24 hours'
  loop
    continue when not private.first_time('task.due:' || r.id || ':' || r.user_id || ':' || r.due_at::date);
    perform private.notify(r.user_id, r.organization_id, 'tasks', 'task.due_soon',
      r.key || '-' || r.number || ' is due soon', r.title,
      '/o/' || r.slug || '/projects/' || r.key || '/tasks/' || r.number,
      jsonb_build_object('task_id', r.id, 'due_at', r.due_at, 'task_title', r.title, 'project_name', r.project_name),
      'TASK_DUE_REMINDER', 'task.due:' || r.id || ':' || r.user_id || ':' || r.due_at::date);
  end loop;

  -- Overdue tasks (once per task and assignee)
  for r in
    select t.id, t.title, t.number, t.due_at, t.organization_id, p.key, o.slug, a.user_id
      from public.tasks t
      join public.projects p on p.id = t.project_id
      join public.organizations o on o.id = t.organization_id
      join public.task_assignees a on a.task_id = t.id
     where t.deleted_at is null and t.completed_at is null
       and t.due_at < now() and t.due_at > now() - interval '7 days'
  loop
    continue when not private.first_time('task.overdue:' || r.id || ':' || r.user_id);
    perform private.notify(r.user_id, r.organization_id, 'tasks', 'task.overdue',
      r.key || '-' || r.number || ' is overdue', r.title,
      '/o/' || r.slug || '/projects/' || r.key || '/tasks/' || r.number,
      jsonb_build_object('task_id', r.id, 'due_at', r.due_at, 'task_title', r.title),
      'TASK_OVERDUE', 'task.overdue:' || r.id || ':' || r.user_id);
  end loop;

  -- Todo reminders
  for r in
    update public.todo_reminders tr set sent_at = now()
      from public.todos td
     where td.id = tr.todo_id and tr.sent_at is null and tr.remind_at <= now() and td.completed_at is null
    returning tr.id, tr.user_id, td.title, td.organization_id, td.id as todo_id
  loop
    perform private.notify(r.user_id, r.organization_id, 'tasks', 'todo.reminder',
      'Reminder: ' || r.title, null, '/todos',
      jsonb_build_object('todo_id', r.todo_id, 'todo_title', r.title), 'TODO_REMINDER', 'todo.reminder:' || r.id);
  end loop;

  -- Assignment deadlines (learners who have not submitted)
  for r in
    select a.id, a.title, a.due_at, a.organization_id, o.slug, e.user_id
      from public.assignments a
      join public.organizations o on o.id = a.organization_id
      join public.enrollments e on e.batch_id = a.batch_id and e.status = 'active'
     where a.published_at is not null
       and a.due_at between now() and now() + interval '24 hours'
       and not exists (select 1 from public.submissions s
                       where s.assignment_id = a.id and s.user_id = e.user_id and s.status in ('submitted', 'graded'))
  loop
    continue when not private.first_time('assignment.due:' || r.id || ':' || r.user_id);
    perform private.notify(r.user_id, r.organization_id, 'academy', 'assignment.deadline',
      'Assignment due soon: ' || r.title, null, '/o/' || r.slug || '/academy/assignments/' || r.id,
      jsonb_build_object('assignment_id', r.id, 'due_at', r.due_at, 'assignment_title', r.title),
      'ASSIGNMENT_DEADLINE', 'assignment.due:' || r.id || ':' || r.user_id);
  end loop;

  -- Milestones due in 3 days -> project leads
  for r in
    select m.id, m.name, m.due_date, m.organization_id, p.key, p.name as project_name, o.slug, pm.user_id
      from public.milestones m
      join public.projects p on p.id = m.project_id and p.deleted_at is null
      join public.organizations o on o.id = m.organization_id
      join public.project_members pm on pm.project_id = p.id and pm.role = 'lead'
     where m.completed_at is null and m.due_date = current_date + 3
  loop
    continue when not private.first_time('milestone.due:' || r.id || ':' || r.user_id);
    perform private.notify(r.user_id, r.organization_id, 'projects', 'milestone.due_soon',
      'Milestone "' || r.name || '" is due in 3 days', r.project_name, '/o/' || r.slug || '/projects/' || r.key,
      jsonb_build_object('milestone_id', r.id, 'due_date', r.due_date, 'milestone_name', r.name, 'project_name', r.project_name),
      'MILESTONE_REMINDER', 'milestone.due:' || r.id || ':' || r.user_id);
  end loop;

  -- Documents expiring within 14 days -> owner
  for r in
    select d.id, d.title, d.expires_at, d.organization_id, d.owner_id, o.slug
      from public.documents d
      join public.organizations o on o.id = d.organization_id
     where d.deleted_at is null and d.owner_id is not null
       and d.expires_at between now() and now() + interval '14 days'
  loop
    continue when not private.first_time('document.expiry:' || r.id || ':' || r.expires_at::date);
    perform private.notify(r.owner_id, r.organization_id, 'documents', 'document.expiring',
      '"' || r.title || '" expires soon', null, '/o/' || r.slug || '/documents/' || r.id,
      jsonb_build_object('document_id', r.id, 'expires_at', r.expires_at, 'title', r.title),
      'DOCUMENT_EXPIRY_REMINDER', 'document.expiry:' || r.id || ':' || r.expires_at::date);
  end loop;
end;
$$;

create or replace function private.run_maintenance()
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.organization_invitations set status = 'expired'
   where status = 'pending' and expires_at <= now();
  perform private.prune_rate_limits();
  delete from private.sent_reminders where created_at < now() - interval '60 days';
  delete from public.notifications where archived_at < now() - interval '90 days';
  update public.email_outbox set status = 'cancelled', last_error = 'expired in queue'
   where status = 'queued' and created_at < now() - interval '3 days';
end;
$$;

-- -----------------------------------------------------------------------------
-- Schedules (only when pg_cron is available; re-running updates them by name)
-- -----------------------------------------------------------------------------
-- Easiest: enable "Cron" and "pg_net" under Database -> Extensions /
-- Integrations first. Otherwise this block tries to create them.
do $$
begin
  begin
    if exists (select 1 from pg_available_extensions where name = 'pg_cron') then
      create extension if not exists pg_cron;
    end if;
  exception when others then
    raise notice 'Could not create pg_cron (%). Enable it in the dashboard and re-run this block.', sqlerrm;
  end;
  begin
    if exists (select 1 from pg_available_extensions where name = 'pg_net') then
      create extension if not exists pg_net with schema extensions;
    end if;
  exception when others then
    raise notice 'Could not create pg_net (%). Enable it in the dashboard.', sqlerrm;
  end;

  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.schedule('trygone-reminders',      '*/5 * * * *', 'select private.run_reminders()');
    perform cron.schedule('trygone-email-dispatch', '* * * * *',   'select private.dispatch_email_outbox_http()');
    perform cron.schedule('trygone-maintenance',    '17 3 * * *',  'select private.run_maintenance()');
  else
    raise notice 'pg_cron not available: schedule private.run_reminders() and private.run_maintenance() elsewhere';
  end if;
end $$;
