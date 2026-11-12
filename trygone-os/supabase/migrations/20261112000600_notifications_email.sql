-- =============================================================================
-- TryGone OS — 0600 Notifications and email
--
-- Flow
--   domain trigger / server action
--     -> private.notify()          in-app row (+ realtime) and, if allowed,
--     -> public.email_outbox       one row per email to send
--   pg_net webhook / cron -> Next.js /api/internal/email/dispatch
--     -> renders React Email template from the registry, sends via Resend
--     -> public.email_logs         one row per provider send (provider id)
--   Resend webhook -> /api/webhooks/resend
--     -> public.email_events       raw events, idempotent on svix-id
--     -> email_logs.status, email_suppressions
--
-- Supabase Auth emails (signup, reset, magic link…) go through Resend SMTP
-- configured in the dashboard; they do not use these tables.
-- =============================================================================

create type public.notification_category as enum (
  'security', 'account', 'organization', 'members', 'teams', 'projects', 'tasks', 'messaging',
  'academy', 'onboarding', 'hr', 'finance', 'documents', 'billing', 'system'
);
create type public.digest_frequency as enum ('off', 'daily', 'weekly');
create type public.outbox_status    as enum ('queued', 'processing', 'sent', 'failed', 'cancelled', 'suppressed');
create type public.email_status     as enum ('accepted', 'sent', 'delivered', 'delivery_delayed', 'bounced', 'complained', 'failed');

-- -----------------------------------------------------------------------------
-- In-app notifications
-- -----------------------------------------------------------------------------
create table public.notifications (
  id               uuid primary key default gen_random_uuid(),
  user_id          uuid not null references auth.users (id) on delete cascade,
  organization_id  uuid references public.organizations (id) on delete cascade,
  category         public.notification_category not null,
  type             text not null,                 -- e.g. task.assigned
  title            text not null,
  body             text,
  link             text,                          -- app-relative path
  data             jsonb not null default '{}'::jsonb,
  actor_id         uuid references auth.users (id) on delete set null,
  read_at          timestamptz,
  archived_at      timestamptz,
  created_at       timestamptz not null default now()
);
create index notifications_user_idx on public.notifications (user_id, created_at desc) where archived_at is null;
create index notifications_unread_idx on public.notifications (user_id) where read_at is null;

-- Per-category channel switches. A missing row means "use defaults".
create table public.notification_preferences (
  user_id     uuid not null references auth.users (id) on delete cascade,
  category    public.notification_category not null,
  in_app      boolean not null default true,
  email       boolean not null default true,
  updated_at  timestamptz not null default now(),
  primary key (user_id, category)
);

create table public.notification_settings (
  user_id           uuid primary key references auth.users (id) on delete cascade,
  digest_frequency  public.digest_frequency not null default 'daily',
  emails_paused     boolean not null default false,   -- pauses optional email only
  updated_at        timestamptz not null default now()
);

-- -----------------------------------------------------------------------------
-- Email infrastructure (server-only tables)
-- -----------------------------------------------------------------------------
create table public.email_outbox (
  id               uuid primary key default gen_random_uuid(),
  organization_id  uuid references public.organizations (id) on delete set null,
  template         text not null check (template ~ '^[A-Z][A-Z0-9_]+$'),   -- EMAIL_TEMPLATES key
  to_email         text not null check (to_email = lower(to_email)),
  to_user_id       uuid references auth.users (id) on delete set null,
  variables        jsonb not null default '{}'::jsonb,
  category         public.notification_category not null,
  is_essential     boolean not null default false,
  idempotency_key  text unique,
  status           public.outbox_status not null default 'queued',
  attempts         integer not null default 0,
  max_attempts     integer not null default 5,
  scheduled_for    timestamptz not null default now(),
  next_attempt_at  timestamptz not null default now(),
  locked_at        timestamptz,
  last_error       text,
  sent_at          timestamptz,
  created_by       uuid references auth.users (id) on delete set null,
  created_at       timestamptz not null default now()
);
create index email_outbox_due_idx on public.email_outbox (next_attempt_at) where status = 'queued';

create table public.email_logs (
  id                   uuid primary key default gen_random_uuid(),
  outbox_id            uuid references public.email_outbox (id) on delete set null,
  organization_id      uuid references public.organizations (id) on delete set null,
  template             text not null,
  category             public.notification_category not null,
  to_email             text not null,
  from_email           text not null,
  subject              text not null,
  provider             text not null default 'resend',
  provider_message_id  text unique,
  status               public.email_status not null default 'accepted',
  status_updated_at    timestamptz not null default now(),
  failure_reason       text,
  tags                 jsonb not null default '{}'::jsonb,
  created_at           timestamptz not null default now()
);
create index email_logs_org_idx on public.email_logs (organization_id, created_at desc);
create index email_logs_to_idx on public.email_logs (to_email, created_at desc);
create index email_logs_status_idx on public.email_logs (status, created_at desc);

create table public.email_events (
  id                   bigint generated always as identity primary key,
  provider_event_id    text not null unique,      -- svix-id header; makes webhook handling idempotent
  provider_message_id  text,
  email_log_id         uuid references public.email_logs (id) on delete set null,
  type                 text not null,             -- email.sent, email.delivered, email.bounced, …
  payload              jsonb not null,
  occurred_at          timestamptz,
  received_at          timestamptz not null default now()
);
create index email_events_message_idx on public.email_events (provider_message_id);

create table public.email_suppressions (
  email       text primary key check (email = lower(email)),
  reason      text not null check (reason in ('bounced', 'complained', 'manual')),
  source      text,
  created_at  timestamptz not null default now()
);

create trigger notification_preferences_updated_at before update on public.notification_preferences
  for each row execute function private.set_updated_at();
create trigger notification_settings_updated_at before update on public.notification_settings
  for each row execute function private.set_updated_at();

-- =============================================================================
-- Core helpers
-- =============================================================================

-- Enqueue one email. Respects suppressions and (for optional mail) the
-- recipient's preferences. Returns the outbox id or null when skipped.
create or replace function private.enqueue_email(
  p_template        text,
  p_to_email        text,
  p_category        public.notification_category,
  p_variables       jsonb default '{}'::jsonb,
  p_to_user_id      uuid default null,
  p_organization_id uuid default null,
  p_is_essential    boolean default false,
  p_idempotency_key text default null,
  p_scheduled_for   timestamptz default now()
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_email text := lower(trim(p_to_email));
  v_id    uuid;
begin
  if v_email is null or v_email = '' then
    return null;
  end if;
  if exists (select 1 from public.email_suppressions where email = v_email) then
    return null;
  end if;
  if not p_is_essential and p_to_user_id is not null then
    if exists (select 1 from public.notification_settings where user_id = p_to_user_id and emails_paused)
       or exists (select 1 from public.notification_preferences
                  where user_id = p_to_user_id and category = p_category and not email) then
      return null;
    end if;
  end if;

  insert into public.email_outbox
    (template, to_email, to_user_id, variables, category, is_essential, organization_id,
     idempotency_key, scheduled_for, next_attempt_at, created_by)
  values
    (p_template, v_email, p_to_user_id, p_variables, p_category, p_is_essential, p_organization_id,
     p_idempotency_key, p_scheduled_for, p_scheduled_for, (select auth.uid()))
  on conflict (idempotency_key) do nothing
  returning id into v_id;
  return v_id;
end;
$$;

-- In-app notification + optional email. Never notifies the actor.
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
  v_email text;
  v_org   public.organizations;
begin
  if p_user is null or p_user = v_actor then
    return;
  end if;

  if not exists (select 1 from public.notification_preferences
                 where user_id = p_user and category = p_category and not in_app) then
    insert into public.notifications (user_id, organization_id, category, type, title, body, link, data, actor_id)
    values (p_user, p_organization_id, p_category, p_type, p_title, p_body, p_link, p_data, v_actor);
  end if;

  if p_email_template is not null then
    select email into v_email from auth.users where id = p_user;
    select * into v_org from public.organizations where id = p_organization_id;
    perform private.enqueue_email(
      p_email_template, v_email, p_category,
      p_data || jsonb_build_object(
        'title', p_title, 'body', p_body, 'link', p_link,
        'organization_name', v_org.name, 'organization_slug', v_org.slug,
        'actor_name', (select coalesce(full_name, email) from public.profiles where id = v_actor)
      ),
      p_user, p_organization_id, false, p_idempotency_key
    );
  end if;
end;
$$;

-- =============================================================================
-- Domain notification triggers (tasks, messages). Other domains add theirs.
-- =============================================================================
create or replace function private.notify_task_assigned()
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
  select * into v_task from public.tasks where id = new.task_id;
  select * into v_project from public.projects where id = new.project_id;
  select slug into v_slug from public.organizations where id = new.organization_id;
  perform private.notify(
    new.user_id, new.organization_id, 'tasks', 'task.assigned',
    v_project.key || '-' || v_task.number || ': ' || v_task.title,
    'You were assigned a task in ' || v_project.name,
    '/o/' || v_slug || '/projects/' || v_project.key || '/tasks/' || v_task.number,
    jsonb_build_object('task_id', v_task.id, 'project_id', v_project.id, 'due_at', v_task.due_at,
                       'priority', v_task.priority, 'project_name', v_project.name),
    'TASK_ASSIGNED',
    'task.assigned:' || new.task_id || ':' || new.user_id || ':' || extract(epoch from new.created_at)::bigint
  );
  return null;
end;
$$;
create trigger task_assignees_notify after insert on public.task_assignees
  for each row execute function private.notify_task_assigned();

create or replace function private.notify_task_comment_mentions()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_task    public.tasks;
  v_project public.projects;
  v_slug    text;
  v_user    uuid;
begin
  if coalesce(array_length(new.mentioned_user_ids, 1), 0) = 0 then
    return null;
  end if;
  select * into v_task from public.tasks where id = new.task_id;
  select * into v_project from public.projects where id = new.project_id;
  select slug into v_slug from public.organizations where id = new.organization_id;
  foreach v_user in array new.mentioned_user_ids loop
    perform private.notify(
      v_user, new.organization_id, 'tasks', 'task.mentioned',
      'You were mentioned on ' || v_project.key || '-' || v_task.number,
      left(new.body, 280),
      '/o/' || v_slug || '/projects/' || v_project.key || '/tasks/' || v_task.number || '#comment-' || new.id,
      jsonb_build_object('task_id', v_task.id, 'comment_id', new.id, 'task_title', v_task.title),
      'TASK_COMMENT_MENTION',
      'task.mentioned:' || new.id || ':' || v_user
    );
  end loop;
  return null;
end;
$$;
create trigger task_comments_notify after insert on public.task_comments
  for each row execute function private.notify_task_comment_mentions();

create or replace function private.notify_message_mentions()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_conv public.conversations;
  v_slug text;
  v_user uuid;
begin
  if coalesce(array_length(new.mentioned_user_ids, 1), 0) = 0 then
    return null;
  end if;
  select * into v_conv from public.conversations where id = new.conversation_id;
  select slug into v_slug from public.organizations where id = new.organization_id;
  foreach v_user in array new.mentioned_user_ids loop
    -- Respect a member's per-conversation "none" setting.
    continue when exists (select 1 from public.conversation_members
                          where conversation_id = new.conversation_id and user_id = v_user and notify = 'none');
    perform private.notify(
      v_user, new.organization_id, 'messaging', 'message.mentioned',
      'You were mentioned in ' || coalesce('#' || v_conv.name, 'a conversation'),
      left(new.body, 280),
      '/o/' || v_slug || '/messages/' || new.conversation_id || '?m=' || new.id,
      jsonb_build_object('conversation_id', new.conversation_id, 'message_id', new.id),
      'MESSAGE_MENTION',
      'message.mentioned:' || new.id || ':' || v_user
    );
  end loop;
  return null;
end;
$$;
create trigger messages_notify after insert on public.messages
  for each row execute function private.notify_message_mentions();

-- Users may only mark notifications read / archived.
create or replace function private.guard_notification_update()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if private.is_trusted() then
    return new;
  end if;
  if (to_jsonb(new) - 'read_at' - 'archived_at') is distinct from (to_jsonb(old) - 'read_at' - 'archived_at') then
    raise exception 'Only read and archived state can change' using errcode = '42501';
  end if;
  return new;
end;
$$;
create trigger notifications_guard before update on public.notifications
  for each row execute function private.guard_notification_update();

create or replace function public.mark_all_notifications_read(p_organization_id uuid default null)
returns integer
language sql
security invoker
set search_path = ''
as $$
  with updated as (
    update public.notifications set read_at = now()
     where user_id = (select auth.uid()) and read_at is null
       and (p_organization_id is null or organization_id = p_organization_id)
    returning 1
  )
  select count(*)::integer from updated;
$$;
revoke execute on function public.mark_all_notifications_read(uuid) from public, anon;
grant execute on function public.mark_all_notifications_read(uuid) to authenticated;

-- =============================================================================
-- Outbox worker API (service role only). The dispatcher claims a batch with
-- SKIP LOCKED so concurrent invocations never send the same email twice.
-- =============================================================================
create or replace function public.claim_email_outbox(p_limit integer default 25)
returns setof public.email_outbox
language sql
security definer
set search_path = ''
as $$
  update public.email_outbox o
     set status = 'processing', locked_at = now(), attempts = o.attempts + 1
   where o.id in (
     select id from public.email_outbox
      where (status = 'queued' and next_attempt_at <= now())
         or (status = 'processing' and locked_at < now() - interval '10 minutes')  -- crashed worker
      order by next_attempt_at
      limit p_limit
      for update skip locked
   )
  returning o.*;
$$;

create or replace function public.complete_email_outbox(
  p_outbox_id uuid, p_success boolean, p_error text default null
)
returns void
language sql
security definer
set search_path = ''
as $$
  update public.email_outbox
     set status = case
                    when p_success then 'sent'::public.outbox_status
                    when attempts >= max_attempts then 'failed'::public.outbox_status
                    else 'queued'::public.outbox_status
                  end,
         sent_at = case when p_success then now() else sent_at end,
         last_error = p_error,
         locked_at = null,
         -- exponential backoff: 1, 4, 9, 16 … minutes
         next_attempt_at = case when p_success then next_attempt_at
                                else now() + make_interval(mins => attempts * attempts) end
   where id = p_outbox_id;
$$;

revoke execute on function public.claim_email_outbox(integer) from public, anon, authenticated;
revoke execute on function public.complete_email_outbox(uuid, boolean, text) from public, anon, authenticated;
grant execute on function public.claim_email_outbox(integer) to service_role;
grant execute on function public.complete_email_outbox(uuid, boolean, text) to service_role;

-- Server actions that send their own email (e.g. invitations) enqueue through this.
create or replace function public.enqueue_email(
  p_template text, p_to_email text, p_category public.notification_category,
  p_variables jsonb default '{}'::jsonb, p_to_user_id uuid default null,
  p_organization_id uuid default null, p_is_essential boolean default false,
  p_idempotency_key text default null
)
returns uuid
language sql
security definer
set search_path = ''
as $$
  select private.enqueue_email(p_template, p_to_email, p_category, p_variables, p_to_user_id,
                               p_organization_id, p_is_essential, p_idempotency_key);
$$;
revoke execute on function public.enqueue_email(text, text, public.notification_category, jsonb, uuid, uuid, boolean, text) from public, anon, authenticated;
grant execute on function public.enqueue_email(text, text, public.notification_category, jsonb, uuid, uuid, boolean, text) to service_role;

-- =============================================================================
-- RLS
-- =============================================================================
alter table public.notifications            enable row level security;
alter table public.notification_preferences enable row level security;
alter table public.notification_settings    enable row level security;
alter table public.email_outbox             enable row level security;
alter table public.email_logs               enable row level security;
alter table public.email_events             enable row level security;
alter table public.email_suppressions       enable row level security;

create policy "notifications: own read" on public.notifications for select to authenticated
  using (user_id = (select auth.uid()));
create policy "notifications: own update" on public.notifications for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy "notifications: own delete" on public.notifications for delete to authenticated
  using (user_id = (select auth.uid()));

create policy "notification_preferences: own" on public.notification_preferences for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy "notification_settings: own" on public.notification_settings for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

-- Email dashboard (read-only, per organization).
create policy "email_logs: email.view_logs reads" on public.email_logs for select to authenticated
  using (organization_id in (select private.orgs_with_permission('email.view_logs')));
-- email_outbox has no client policy: its variables may hold personal data.
-- Never put secrets (invitation tokens, magic links) in outbox variables;
-- those emails are sent directly by the server action and only logged.
create policy "email_events: email.view_logs reads" on public.email_events for select to authenticated
  using (email_log_id in (select id from public.email_logs));   -- inherits email_logs RLS
-- email_suppressions: no client access (service role only).
