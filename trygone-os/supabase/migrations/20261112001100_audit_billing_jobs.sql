-- =============================================================================
-- TryGone OS — 1100 Audit log, SaaS billing, heavy-backend jobs
-- =============================================================================

-- -----------------------------------------------------------------------------
-- Audit log (append-only, written by triggers)
-- -----------------------------------------------------------------------------
create table public.audit_logs (
  id               bigint generated always as identity primary key,
  organization_id  uuid references public.organizations (id) on delete cascade,
  domain           text not null,                 -- core | finance | hr | academy | documents
  actor_id         uuid references auth.users (id) on delete set null,
  table_name       text not null,
  record_id        text,
  action           text not null check (action in ('INSERT', 'UPDATE', 'DELETE')),
  old_data         jsonb,
  new_data         jsonb,
  changed_fields   text[],
  created_at       timestamptz not null default now()
);
create index audit_logs_org_idx on public.audit_logs (organization_id, created_at desc);
create index audit_logs_record_idx on public.audit_logs (table_name, record_id);

create or replace function private.audit_row()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_old     jsonb := case when tg_op <> 'INSERT' then to_jsonb(old) end;
  v_new     jsonb := case when tg_op <> 'DELETE' then to_jsonb(new) end;
  v_row     jsonb := coalesce(v_new, v_old);
  v_org     uuid;
  v_changed text[];
begin
  v_org := case when tg_table_name = 'organizations' then (v_row ->> 'id')::uuid
                else (v_row ->> 'organization_id')::uuid end;
  if tg_op = 'UPDATE' then
    select array_agg(k) into v_changed
      from jsonb_object_keys(v_new) k
     where k not in ('updated_at') and v_new -> k is distinct from v_old -> k;
    if v_changed is null then
      return null;   -- nothing meaningful changed
    end if;
  end if;
  -- Organization being deleted: its audit rows go with it.
  if tg_op = 'DELETE' and not exists (select 1 from public.organizations where id = v_org) then
    return null;
  end if;
  insert into public.audit_logs (organization_id, domain, actor_id, table_name, record_id, action, old_data, new_data, changed_fields)
  values (v_org, tg_argv[0], (select auth.uid()), tg_table_name,
          coalesce(v_row ->> 'id', v_row ->> 'membership_id', v_row ->> 'role_id'),
          tg_op, v_old, v_new, v_changed);
  return null;
end;
$$;

do $$
declare
  r record;
begin
  for r in select * from (values
    ('organizations', 'core'), ('organization_settings', 'core'), ('organization_memberships', 'core'),
    ('membership_roles', 'core'), ('roles', 'core'), ('role_permissions', 'core'),
    ('organization_invitations', 'core'), ('departments', 'core'), ('teams', 'core'),
    ('employment_records', 'hr'), ('leave_requests', 'hr'), ('attendance', 'hr'), ('performance_reviews', 'hr'),
    ('budgets', 'finance'), ('expenses', 'finance'), ('expense_approvals', 'finance'), ('invoices', 'finance'),
    ('payments', 'finance'), ('financial_transactions', 'finance'), ('expense_categories', 'finance'),
    ('applications', 'academy'), ('enrollments', 'academy'), ('certificates', 'academy'), ('evaluations', 'academy'),
    ('documents', 'documents'), ('document_permissions', 'documents')
  ) as t(tbl, dom)
  loop
    execute format('create trigger %1$s_audit after insert or update or delete on public.%1$s
                    for each row execute function private.audit_row(%2$L)', r.tbl, r.dom);
  end loop;
end $$;

create trigger audit_logs_append_only before update or delete on public.audit_logs
  for each row execute function private.forbid_change();

-- -----------------------------------------------------------------------------
-- SaaS billing (written by the payment-provider webhook with the service role)
-- -----------------------------------------------------------------------------
create table public.subscriptions (
  id                        uuid primary key default gen_random_uuid(),
  organization_id           uuid not null unique references public.organizations (id) on delete cascade,
  plan                      text not null default 'free',
  status                    text not null default 'active'
                            check (status in ('trialing', 'active', 'past_due', 'canceled', 'incomplete', 'paused')),
  seats                     integer,
  provider                  text,
  provider_customer_id      text,
  provider_subscription_id  text unique,
  current_period_start      timestamptz,
  current_period_end        timestamptz,
  trial_ends_at             timestamptz,
  cancel_at                 timestamptz,
  created_at                timestamptz not null default now(),
  updated_at                timestamptz not null default now()
);
create trigger subscriptions_updated_at before update on public.subscriptions
  for each row execute function private.set_updated_at();

create table public.subscription_events (
  id                 bigint generated always as identity primary key,
  organization_id    uuid references public.organizations (id) on delete cascade,
  provider           text not null,
  provider_event_id  text not null,
  type               text not null,
  payload            jsonb not null,
  processed_at       timestamptz,
  created_at         timestamptz not null default now(),
  unique (provider, provider_event_id)
);

create table public.usage_records (
  id               bigint generated always as identity primary key,
  organization_id  uuid not null references public.organizations (id) on delete cascade,
  metric           text not null,           -- active_members, storage_bytes, emails_sent …
  quantity         numeric not null,
  period_start     date not null,
  period_end       date not null,
  recorded_at      timestamptz not null default now(),
  unique (organization_id, metric, period_start)
);

-- -----------------------------------------------------------------------------
-- Heavy-backend jobs. Next.js inserts a row (as the user, under RLS); a trigger
-- enqueues {job_id} on the pgmq queue `heavy_jobs`; the FastAPI worker reads
-- the queue, re-checks authorization, processes, and writes results here.
-- -----------------------------------------------------------------------------
create table public.jobs (
  id               uuid primary key default gen_random_uuid(),
  organization_id  uuid not null references public.organizations (id) on delete cascade,
  type             text not null check (type in (
                     'report.generate', 'export.csv', 'export.xlsx', 'import.members',
                     'document.process', 'analytics.rollup', 'certificates.bulk_issue', 'email.digest')),
  status           text not null default 'queued' check (status in ('queued', 'running', 'succeeded', 'failed', 'cancelled')),
  params           jsonb not null default '{}'::jsonb,
  progress         smallint not null default 0 check (progress between 0 and 100),
  result           jsonb,
  result_path      text,                    -- exports/{org}/{job_id}/{file}
  error            text,
  attempts         integer not null default 0,
  requested_by     uuid default auth.uid() references auth.users (id) on delete set null,
  created_at       timestamptz not null default now(),
  started_at       timestamptz,
  finished_at      timestamptz,
  expires_at       timestamptz default now() + interval '7 days'
);
create index jobs_org_idx on public.jobs (organization_id, created_at desc);
create index jobs_requester_idx on public.jobs (requested_by, created_at desc);

-- Which permission a job type needs (null = any member).
create or replace function private.job_permission(p_type text)
returns text
language sql
immutable
set search_path = ''
as $$
  select case
    when p_type in ('report.generate', 'export.csv', 'export.xlsx', 'analytics.rollup') then 'reports.run'
    when p_type = 'import.members' then 'members.invite'
    when p_type = 'certificates.bulk_issue' then 'certificates.issue'
    when p_type = 'email.digest' then 'org.manage'
    else null
  end;
$$;

create or replace function private.guard_job()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if private.is_trusted() then
    return new;
  end if;
  if tg_op = 'INSERT' then
    new.requested_by := (select auth.uid());
    new.status := 'queued'; new.progress := 0; new.result := null; new.result_path := null;
    new.error := null; new.attempts := 0; new.started_at := null; new.finished_at := null;
    return new;
  end if;
  -- Requesters may only cancel.
  if new.status = 'cancelled' and old.status in ('queued', 'running')
     and (to_jsonb(new) - 'status') = (to_jsonb(old) - 'status') then
    new.finished_at := now();
    return new;
  end if;
  raise exception 'Jobs can only be cancelled by users' using errcode = '42501';
end;
$$;
create trigger jobs_guard before insert or update on public.jobs
  for each row execute function private.guard_job();

create or replace function private.enqueue_job()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if exists (select 1 from pg_catalog.pg_extension where extname = 'pgmq') then
    perform pgmq.send('heavy_jobs', jsonb_build_object('job_id', new.id, 'type', new.type));
  end if;
  return null;
end;
$$;
create trigger jobs_enqueue after insert on public.jobs
  for each row execute function private.enqueue_job();

-- Worker-side authorization re-check (the worker runs as a privileged role).
create or replace function public.job_is_authorized(p_job_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.jobs j
    join public.organization_memberships m
      on m.organization_id = j.organization_id and m.user_id = j.requested_by and m.status = 'active'
    where j.id = p_job_id
      and (private.job_permission(j.type) is null
           or private.user_has_permission(j.requested_by, j.organization_id, private.job_permission(j.type)))
  );
$$;
revoke execute on function public.job_is_authorized(uuid) from public, anon, authenticated;
grant execute on function public.job_is_authorized(uuid) to service_role;

-- Supabase Queues (pgmq). Enable "Queues" in the dashboard first, or this
-- block creates the extension when it is available.
do $$
begin
  if exists (select 1 from pg_available_extensions where name = 'pgmq') then
    create extension if not exists pgmq;
    if not exists (select 1 from pgmq.list_queues() where queue_name = 'heavy_jobs') then
      perform pgmq.create('heavy_jobs');
    end if;
  else
    raise notice 'pgmq not available: jobs will be stored but not queued';
  end if;
end $$;

-- -----------------------------------------------------------------------------
-- RLS
-- -----------------------------------------------------------------------------
alter table public.audit_logs          enable row level security;
alter table public.subscriptions       enable row level security;
alter table public.subscription_events enable row level security;
alter table public.usage_records       enable row level security;
alter table public.jobs                enable row level security;

-- Finance/HR audit rows also require the domain's view permission.
create policy "audit_logs: audit.view reads" on public.audit_logs for select to authenticated
  using (
    organization_id in (select private.orgs_with_permission('audit.view'))
    and (domain not in ('finance', 'hr')
         or (domain = 'finance' and organization_id in (select private.orgs_with_permission('finance.view')))
         or (domain = 'hr' and organization_id in (select private.orgs_with_permission('hr.view'))))
  );

create policy "subscriptions: org.billing reads" on public.subscriptions for select to authenticated
  using (organization_id in (select private.orgs_with_permission('org.billing')));
create policy "usage_records: org.billing reads" on public.usage_records for select to authenticated
  using (organization_id in (select private.orgs_with_permission('org.billing')));
-- subscription_events: service role only.

create policy "jobs: requester or org.manage reads" on public.jobs for select to authenticated
  using ((requested_by = (select auth.uid()) and organization_id in (select private.my_org_ids()))
         or organization_id in (select private.orgs_with_permission('org.manage')));
create policy "jobs: authorized members submit" on public.jobs for insert to authenticated
  with check (
    organization_id in (select private.my_org_ids())
    and (private.job_permission(type) is null
         or organization_id in (select private.orgs_with_permission(private.job_permission(type))))
  );
create policy "jobs: requester cancels" on public.jobs for update to authenticated
  using (requested_by = (select auth.uid())) with check (requested_by = (select auth.uid()));

-- exports bucket: requester reads files of their own job.
create policy "exports: requester reads" on storage.objects for select to authenticated
  using (bucket_id = 'exports' and exists (
    select 1 from public.jobs j
     where j.id = private.try_uuid((storage.foldername(name))[2])
       and j.organization_id = private.try_uuid((storage.foldername(name))[1])
       and j.requested_by = (select auth.uid())
       and j.organization_id in (select private.my_org_ids())));
