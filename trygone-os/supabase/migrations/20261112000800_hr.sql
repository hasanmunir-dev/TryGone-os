-- =============================================================================
-- TryGone OS — 0800 HR: attendance, leave, employment records, reviews
--
-- Access
--   self      : own attendance (check in/out today), own leave requests, own records
--   managers  : read their direct reports (employee_profiles.manager_user_id)
--   hr.view   : read all HR data;  hr.manage / attendance.manage : write
--   leave.approve : decide leave (never their own) via decide_leave_request()
-- =============================================================================

-- Generic: active members of an org holding a permission (for fan-out notifications).
create or replace function private.users_with_permission(p_org uuid, p_permission text)
returns setof uuid
language sql
stable
security definer
set search_path = ''
as $$
  select distinct m.user_id
  from public.organization_memberships m
  join public.membership_roles mr on mr.membership_id = m.id
  join public.roles r on r.id = mr.role_id
  where m.organization_id = p_org and m.status = 'active'
    and (r.grants_all or exists (select 1 from public.role_permissions rp
                                 where rp.role_id = r.id and rp.permission_key = p_permission));
$$;

create or replace function private.my_report_user_ids()
returns setof uuid
language sql
stable
security definer
set search_path = ''
as $$
  select ep.user_id from public.employee_profiles ep
  where ep.manager_user_id = (select auth.uid()) and ep.organization_id in (select private.my_org_ids());
$$;

-- -----------------------------------------------------------------------------
-- Tables
-- -----------------------------------------------------------------------------
create table public.holidays (
  id               uuid primary key default gen_random_uuid(),
  organization_id  uuid not null references public.organizations (id) on delete cascade,
  holiday_date     date not null,
  name             text not null,
  unique (organization_id, holiday_date)
);

create table public.attendance (
  id               uuid primary key default gen_random_uuid(),
  organization_id  uuid not null,
  user_id          uuid not null default auth.uid(),
  work_date        date not null default current_date,
  check_in_at      timestamptz,
  check_out_at     timestamptz,
  status           text not null default 'present'
                   check (status in ('present', 'remote', 'absent', 'half_day', 'on_leave', 'holiday')),
  source           text not null default 'self' check (source in ('self', 'manual', 'import')),
  note             text,
  corrected_by     uuid references auth.users (id) on delete set null,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  unique (organization_id, user_id, work_date),
  check (check_out_at is null or check_in_at is null or check_out_at >= check_in_at),
  foreign key (organization_id, user_id) references public.organization_memberships (organization_id, user_id) on delete cascade
);
create index attendance_org_date_idx on public.attendance (organization_id, work_date);

create table public.leave_types (
  id                     uuid primary key default gen_random_uuid(),
  organization_id        uuid not null references public.organizations (id) on delete cascade,
  name                   text not null,
  code                   text not null check (code ~ '^[a-z0-9_]{2,30}$'),
  is_paid                boolean not null default true,
  annual_allowance_days  numeric(5, 1),
  requires_approval      boolean not null default true,
  color                  text not null default '#9BAE91',
  archived_at            timestamptz,
  unique (organization_id, code),
  unique (id, organization_id)
);

create table public.leave_balances (
  organization_id  uuid not null,
  user_id          uuid not null,
  leave_type_id    uuid not null,
  year             smallint not null,
  allocated_days   numeric(5, 1) not null default 0,
  carried_over     numeric(5, 1) not null default 0,
  primary key (organization_id, user_id, leave_type_id, year),
  foreign key (organization_id, user_id) references public.organization_memberships (organization_id, user_id) on delete cascade,
  foreign key (leave_type_id, organization_id) references public.leave_types (id, organization_id) on delete cascade
);

create table public.leave_requests (
  id               uuid primary key default gen_random_uuid(),
  organization_id  uuid not null,
  user_id          uuid not null default auth.uid(),
  leave_type_id    uuid not null,
  starts_on        date not null,
  ends_on          date not null,
  half_day         boolean not null default false,
  days             numeric(5, 1) not null check (days > 0),
  reason           text,
  status           text not null default 'pending' check (status in ('pending', 'approved', 'rejected', 'cancelled')),
  decided_by       uuid references auth.users (id) on delete set null,
  decided_at       timestamptz,
  decision_note    text,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  check (ends_on >= starts_on),
  foreign key (organization_id, user_id) references public.organization_memberships (organization_id, user_id) on delete cascade,
  foreign key (leave_type_id, organization_id) references public.leave_types (id, organization_id)
);
create index leave_requests_org_status_idx on public.leave_requests (organization_id, status, starts_on);
create index leave_requests_user_idx on public.leave_requests (user_id, starts_on desc);

create table public.employment_records (
  id               uuid primary key default gen_random_uuid(),
  organization_id  uuid not null,
  user_id          uuid not null,
  effective_date   date not null,
  kind             text not null check (kind in ('hire', 'promotion', 'transfer', 'compensation', 'contract_change', 'termination', 'note')),
  job_title        text,
  department_id    uuid,
  employment_type  public.employment_type,
  salary_amount    numeric(14, 2),
  salary_currency  char(3),
  salary_period    text check (salary_period in ('hourly', 'monthly', 'annual', 'stipend')),
  notes            text,
  created_by       uuid default auth.uid() references auth.users (id) on delete set null,
  created_at       timestamptz not null default now(),
  foreign key (organization_id, user_id) references public.organization_memberships (organization_id, user_id) on delete cascade,
  foreign key (department_id, organization_id) references public.departments (id, organization_id) on delete set null (department_id)
);
create index employment_records_user_idx on public.employment_records (organization_id, user_id, effective_date desc);

create table public.performance_reviews (
  id                  uuid primary key default gen_random_uuid(),
  organization_id     uuid not null,
  reviewee_id         uuid not null,
  reviewer_id         uuid not null,
  cycle               text not null,               -- e.g. 2026-H2
  period_start        date,
  period_end          date,
  status              text not null default 'draft'
                      check (status in ('draft', 'self_review', 'manager_review', 'shared', 'closed')),
  self_assessment     text,
  manager_assessment  text,
  rating              numeric(3, 1) check (rating between 1 and 5),
  goals               jsonb not null default '[]'::jsonb,
  shared_at           timestamptz,
  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now(),
  unique (organization_id, reviewee_id, cycle),
  foreign key (organization_id, reviewee_id) references public.organization_memberships (organization_id, user_id) on delete cascade,
  foreign key (organization_id, reviewer_id) references public.organization_memberships (organization_id, user_id) on delete cascade
);

do $$
declare t text;
begin
  foreach t in array array['attendance','leave_requests','performance_reviews'] loop
    execute format('create trigger %1$s_updated_at before update on public.%1$s for each row execute function private.set_updated_at()', t);
  end loop;
  foreach t in array array['holidays','attendance','leave_types','leave_balances','leave_requests','employment_records','performance_reviews'] loop
    execute format('create trigger %1$s_lock_org before update on public.%1$s for each row execute function private.lock_organization_id()', t);
  end loop;
end $$;

-- -----------------------------------------------------------------------------
-- Guards
-- -----------------------------------------------------------------------------

-- Self-service attendance: today (±1 day for timezones), own row, self source.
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
  return new;
end;
$$;
create trigger attendance_guard before insert or update on public.attendance
  for each row execute function private.guard_attendance();

-- Requesters may edit or cancel only while pending; decisions use the RPC.
create or replace function private.guard_leave_request()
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
    new.user_id := (select auth.uid());
    new.status := 'pending';
    new.decided_by := null;
    new.decided_at := null;
    new.decision_note := null;
    return new;
  end if;
  if old.user_id <> (select auth.uid()) or old.status <> 'pending' then
    raise exception 'Only pending requests can be changed by the requester' using errcode = '42501';
  end if;
  if new.status not in ('pending', 'cancelled')
     or new.decided_by is distinct from old.decided_by
     or new.user_id is distinct from old.user_id then
    raise exception 'Use the approval workflow to decide leave' using errcode = '42501';
  end if;
  return new;
end;
$$;
create trigger leave_requests_guard before insert or update on public.leave_requests
  for each row execute function private.guard_leave_request();

create or replace function private.guard_performance_review()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if private.is_trusted()
     or new.organization_id in (select private.orgs_with_permission('performance.manage'))
     or old.reviewer_id = (select auth.uid()) then
    if new.status = 'shared' and old.status <> 'shared' then
      new.shared_at := now();
    end if;
    return new;
  end if;
  -- Reviewee: may only write their self-assessment during self_review.
  if old.reviewee_id = (select auth.uid()) and old.status = 'self_review'
     and (to_jsonb(new) - 'self_assessment' - 'updated_at') = (to_jsonb(old) - 'self_assessment' - 'updated_at') then
    return new;
  end if;
  raise exception 'You cannot change this review' using errcode = '42501';
end;
$$;
create trigger performance_reviews_guard before update on public.performance_reviews
  for each row execute function private.guard_performance_review();

-- -----------------------------------------------------------------------------
-- RPC: decide a leave request (no self-approval)
-- -----------------------------------------------------------------------------
create or replace function public.decide_leave_request(p_request_id uuid, p_approve boolean, p_note text default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_req public.leave_requests;
begin
  select * into v_req from public.leave_requests where id = p_request_id for update;
  if v_req.id is null or not private.has_permission(v_req.organization_id, 'leave.approve') then
    raise exception 'Leave request not found' using errcode = '42501';
  end if;
  if v_req.user_id = (select auth.uid()) then
    raise exception 'You cannot decide your own leave request' using errcode = '42501';
  end if;
  if v_req.status <> 'pending' then
    raise exception 'This request has already been %', v_req.status using errcode = '22023';
  end if;

  perform private.set_trusted(true);
  update public.leave_requests
     set status = case when p_approve then 'approved' else 'rejected' end,
         decided_by = (select auth.uid()), decided_at = now(), decision_note = p_note
   where id = p_request_id;
  perform private.set_trusted(false);
end;
$$;
revoke execute on function public.decide_leave_request(uuid, boolean, text) from public, anon;
grant execute on function public.decide_leave_request(uuid, boolean, text) to authenticated;

-- -----------------------------------------------------------------------------
-- Notifications
-- -----------------------------------------------------------------------------
create or replace function private.notify_leave()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_slug     text;
  v_name     text;
  v_type     text;
  v_approver uuid;
  v_data     jsonb;
begin
  select slug into v_slug from public.organizations where id = new.organization_id;
  select coalesce(full_name, email) into v_name from public.profiles where id = new.user_id;
  select name into v_type from public.leave_types where id = new.leave_type_id;
  v_data := jsonb_build_object('leave_request_id', new.id, 'requester_name', v_name, 'leave_type', v_type,
                               'starts_on', new.starts_on, 'ends_on', new.ends_on, 'days', new.days,
                               'decision_note', new.decision_note);

  if tg_op = 'INSERT' then
    for v_approver in select private.users_with_permission(new.organization_id, 'leave.approve') loop
      continue when v_approver = new.user_id;
      perform private.notify(v_approver, new.organization_id, 'hr', 'leave.requested',
        v_name || ' requested ' || new.days || ' day(s) of ' || v_type, null,
        '/o/' || v_slug || '/hr/leave/' || new.id, v_data, 'LEAVE_REQUEST',
        'leave.requested:' || new.id || ':' || v_approver);
    end loop;
  elsif new.status in ('approved', 'rejected') and old.status = 'pending' then
    perform private.notify(new.user_id, new.organization_id, 'hr', 'leave.' || new.status,
      'Your ' || v_type || ' request was ' || new.status, new.decision_note,
      '/o/' || v_slug || '/hr/leave/' || new.id, v_data,
      case when new.status = 'approved' then 'LEAVE_APPROVED' else 'LEAVE_REJECTED' end,
      'leave.decided:' || new.id);
  end if;
  return null;
end;
$$;
create trigger leave_requests_notify after insert or update of status on public.leave_requests
  for each row execute function private.notify_leave();

-- -----------------------------------------------------------------------------
-- RLS
-- -----------------------------------------------------------------------------
alter table public.holidays            enable row level security;
alter table public.attendance          enable row level security;
alter table public.leave_types         enable row level security;
alter table public.leave_balances      enable row level security;
alter table public.leave_requests      enable row level security;
alter table public.employment_records  enable row level security;
alter table public.performance_reviews enable row level security;

create policy "holidays: members read" on public.holidays for select to authenticated
  using (organization_id in (select private.my_org_ids()));
create policy "holidays: hr manages" on public.holidays for all to authenticated
  using (organization_id in (select private.orgs_with_permission('hr.manage')))
  with check (organization_id in (select private.orgs_with_permission('hr.manage')));

create policy "attendance: read own, reports, or hr" on public.attendance for select to authenticated
  using (user_id = (select auth.uid())
         or user_id in (select private.my_report_user_ids())
         or organization_id in (select private.orgs_with_permission('hr.view')));
create policy "attendance: self check-in" on public.attendance for insert to authenticated
  with check ((user_id = (select auth.uid()) and organization_id in (select private.my_org_ids()))
              or organization_id in (select private.orgs_with_permission('attendance.manage')));
create policy "attendance: self or hr update" on public.attendance for update to authenticated
  using (user_id = (select auth.uid()) or organization_id in (select private.orgs_with_permission('attendance.manage')))
  with check (user_id = (select auth.uid()) or organization_id in (select private.orgs_with_permission('attendance.manage')));
create policy "attendance: hr deletes" on public.attendance for delete to authenticated
  using (organization_id in (select private.orgs_with_permission('attendance.manage')));

create policy "leave_types: members read" on public.leave_types for select to authenticated
  using (organization_id in (select private.my_org_ids()));
create policy "leave_types: hr manages" on public.leave_types for all to authenticated
  using (organization_id in (select private.orgs_with_permission('hr.manage')))
  with check (organization_id in (select private.orgs_with_permission('hr.manage')));

create policy "leave_balances: own or hr read" on public.leave_balances for select to authenticated
  using (user_id = (select auth.uid()) or organization_id in (select private.orgs_with_permission('hr.view')));
create policy "leave_balances: hr manages" on public.leave_balances for all to authenticated
  using (organization_id in (select private.orgs_with_permission('hr.manage')))
  with check (organization_id in (select private.orgs_with_permission('hr.manage')));

create policy "leave_requests: read own, reports, approvers, hr" on public.leave_requests for select to authenticated
  using (user_id = (select auth.uid())
         or user_id in (select private.my_report_user_ids())
         or organization_id in (select private.orgs_with_permission('leave.approve'))
         or organization_id in (select private.orgs_with_permission('hr.view')));
create policy "leave_requests: members request" on public.leave_requests for insert to authenticated
  with check (organization_id in (select private.my_org_ids()));
create policy "leave_requests: requester edits pending" on public.leave_requests for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

create policy "employment_records: own or hr read" on public.employment_records for select to authenticated
  using (user_id = (select auth.uid()) or organization_id in (select private.orgs_with_permission('hr.view')));
create policy "employment_records: hr writes" on public.employment_records for insert to authenticated
  with check (organization_id in (select private.orgs_with_permission('hr.manage')));
create policy "employment_records: hr corrects" on public.employment_records for update to authenticated
  using (organization_id in (select private.orgs_with_permission('hr.manage')))
  with check (organization_id in (select private.orgs_with_permission('hr.manage')));

create policy "performance_reviews: read" on public.performance_reviews for select to authenticated
  using ((reviewee_id = (select auth.uid()) and status in ('self_review', 'shared', 'closed'))
         or reviewer_id = (select auth.uid())
         or organization_id in (select private.orgs_with_permission('performance.manage'))
         or organization_id in (select private.orgs_with_permission('hr.view')));
create policy "performance_reviews: managers create" on public.performance_reviews for insert to authenticated
  with check (organization_id in (select private.orgs_with_permission('performance.manage'))
              or (reviewer_id = (select auth.uid()) and reviewee_id in (select private.my_report_user_ids())));
create policy "performance_reviews: participants update" on public.performance_reviews for update to authenticated
  using (reviewer_id = (select auth.uid()) or reviewee_id = (select auth.uid())
         or organization_id in (select private.orgs_with_permission('performance.manage')))
  with check (reviewer_id = (select auth.uid()) or reviewee_id = (select auth.uid())
         or organization_id in (select private.orgs_with_permission('performance.manage')));
