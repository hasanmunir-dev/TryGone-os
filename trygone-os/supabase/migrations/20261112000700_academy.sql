-- =============================================================================
-- TryGone OS — 0700 Academy: applications, programs, learning, certification
--
-- Lifecycle: application -> review -> accepted -> invitation (0200) ->
-- membership -> enrollment -> batch / trainer / mentor -> lessons,
-- assignments, submissions -> evaluations -> certificate -> alumni.
--
-- Access
--   academy.view_all / academy.manage : everything in the organization
--   batch staff (trainer/mentor/coordinator) : learners and work in their batches
--   learners : their own enrollment, progress, submissions, published results
-- =============================================================================

create type public.publish_status    as enum ('draft', 'published', 'archived');
create type public.application_status as enum ('submitted', 'under_review', 'shortlisted', 'accepted', 'rejected', 'withdrawn');
create type public.enrollment_status as enum ('active', 'completed', 'withdrawn', 'failed');
create type public.batch_staff_role  as enum ('trainer', 'mentor', 'coordinator');
create type public.certificate_kind  as enum ('participation', 'completion', 'competency');

-- -----------------------------------------------------------------------------
-- Programs and batches
-- -----------------------------------------------------------------------------
create table public.programs (
  id                uuid primary key default gen_random_uuid(),
  organization_id   uuid not null references public.organizations (id) on delete cascade,
  slug              text not null check (slug ~ '^[a-z0-9-]{2,80}$'),
  title             text not null check (char_length(title) between 2 and 160),
  category          text,                 -- Learning, Experience, Guidance, Assessment, Recognition, Opportunities
  summary           text,
  description       text,
  duration_weeks    smallint,
  format            text,
  status            public.publish_status not null default 'draft',
  accepting_applications boolean not null default false,
  created_by        uuid default auth.uid() references auth.users (id) on delete set null,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now(),
  unique (organization_id, slug),
  unique (id, organization_id)
);

create table public.batches (
  id               uuid primary key default gen_random_uuid(),
  organization_id  uuid not null,
  program_id       uuid not null,
  name             text not null check (char_length(name) between 1 and 80),
  code             text,
  starts_on        date,
  ends_on          date,
  capacity         integer check (capacity > 0),
  status           text not null default 'planned' check (status in ('planned', 'active', 'completed', 'cancelled')),
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  unique (id, organization_id),
  unique (organization_id, code),
  check (ends_on is null or starts_on is null or ends_on >= starts_on),
  foreign key (program_id, organization_id) references public.programs (id, organization_id) on delete cascade
);
create index batches_program_idx on public.batches (program_id);

create table public.batch_staff (
  batch_id         uuid not null,
  organization_id  uuid not null,
  user_id          uuid not null,
  role             public.batch_staff_role not null,
  assigned_by      uuid default auth.uid() references auth.users (id) on delete set null,
  created_at       timestamptz not null default now(),
  primary key (batch_id, user_id, role),
  foreign key (batch_id, organization_id) references public.batches (id, organization_id) on delete cascade,
  foreign key (organization_id, user_id) references public.organization_memberships (organization_id, user_id) on delete cascade
);
create index batch_staff_user_idx on public.batch_staff (user_id);

-- -----------------------------------------------------------------------------
-- Applications (from the public website or inside the app)
-- -----------------------------------------------------------------------------
create table public.applications (
  id                 uuid primary key default gen_random_uuid(),
  organization_id    uuid not null,
  program_id         uuid,
  batch_id           uuid,
  applicant_user_id  uuid references auth.users (id) on delete set null,
  full_name          text not null check (char_length(full_name) between 2 and 120),
  email              text not null check (email = lower(email)),
  phone              text,
  answers            jsonb not null default '{}'::jsonb,   -- institution, degree, skills, experience, links…
  resume_path        text,                                  -- org-files/{org}/applications/{id}/cv.pdf
  source             text not null default 'website' check (source in ('website', 'referral', 'internal', 'import')),
  status             public.application_status not null default 'submitted',
  score              numeric(5, 2),
  reviewed_by        uuid references auth.users (id) on delete set null,
  reviewed_at        timestamptz,
  decision_note      text,                                  -- internal
  invitation_id      uuid references public.organization_invitations (id) on delete set null,
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now(),
  foreign key (program_id, organization_id) references public.programs (id, organization_id) on delete set null (program_id),
  foreign key (batch_id, organization_id) references public.batches (id, organization_id) on delete set null (batch_id)
);
create index applications_org_status_idx on public.applications (organization_id, status, created_at desc);
create index applications_email_idx on public.applications (email);

-- -----------------------------------------------------------------------------
-- Enrollment and learning content
-- -----------------------------------------------------------------------------
create table public.enrollments (
  id               uuid primary key default gen_random_uuid(),
  organization_id  uuid not null,
  program_id       uuid not null,
  batch_id         uuid,
  user_id          uuid not null,
  mentor_user_id   uuid,
  status           public.enrollment_status not null default 'active',
  progress         numeric(5, 2) not null default 0 check (progress between 0 and 100),
  enrolled_at      timestamptz not null default now(),
  completed_at     timestamptz,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  unique (program_id, user_id),
  unique (id, organization_id),
  foreign key (program_id, organization_id) references public.programs (id, organization_id) on delete cascade,
  foreign key (batch_id, organization_id) references public.batches (id, organization_id) on delete set null (batch_id),
  foreign key (organization_id, user_id) references public.organization_memberships (organization_id, user_id) on delete cascade,
  foreign key (organization_id, mentor_user_id) references public.organization_memberships (organization_id, user_id) on delete set null (mentor_user_id)
);
create index enrollments_user_idx on public.enrollments (user_id);
create index enrollments_batch_idx on public.enrollments (batch_id);
create index enrollments_mentor_idx on public.enrollments (mentor_user_id) where mentor_user_id is not null;

create table public.courses (
  id               uuid primary key default gen_random_uuid(),
  organization_id  uuid not null,
  program_id       uuid,
  slug             text not null check (slug ~ '^[a-z0-9-]{2,80}$'),
  title            text not null check (char_length(title) between 2 and 160),
  summary          text,
  status           public.publish_status not null default 'draft',
  position         integer not null default 0,
  created_by       uuid default auth.uid() references auth.users (id) on delete set null,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  unique (organization_id, slug),
  unique (id, organization_id),
  foreign key (program_id, organization_id) references public.programs (id, organization_id) on delete set null (program_id)
);

create table public.lessons (
  id                uuid primary key default gen_random_uuid(),
  organization_id   uuid not null,
  course_id         uuid not null,
  title             text not null check (char_length(title) between 1 and 160),
  content           text,
  video_url         text,
  duration_minutes  integer,
  position          integer not null default 0,
  is_published      boolean not null default false,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now(),
  unique (id, organization_id),
  foreign key (course_id, organization_id) references public.courses (id, organization_id) on delete cascade
);
create index lessons_course_idx on public.lessons (course_id, position);

create table public.lesson_progress (
  lesson_id        uuid not null,
  organization_id  uuid not null,
  user_id          uuid not null default auth.uid() references auth.users (id) on delete cascade,
  completed_at     timestamptz not null default now(),
  primary key (lesson_id, user_id),
  foreign key (lesson_id, organization_id) references public.lessons (id, organization_id) on delete cascade
);

create table public.assignments (
  id               uuid primary key default gen_random_uuid(),
  organization_id  uuid not null,
  course_id        uuid,
  batch_id         uuid,
  title            text not null check (char_length(title) between 1 and 160),
  instructions     text,
  due_at           timestamptz,
  max_score        numeric(6, 2) not null default 100,
  published_at     timestamptz,
  created_by       uuid default auth.uid() references auth.users (id) on delete set null,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  unique (id, organization_id),
  foreign key (course_id, organization_id) references public.courses (id, organization_id) on delete cascade,
  foreign key (batch_id, organization_id) references public.batches (id, organization_id) on delete cascade
);
create index assignments_batch_idx on public.assignments (batch_id);
create index assignments_due_idx on public.assignments (due_at) where published_at is not null;

create table public.submissions (
  id               uuid primary key default gen_random_uuid(),
  organization_id  uuid not null,
  assignment_id    uuid not null,
  user_id          uuid not null default auth.uid() references auth.users (id) on delete cascade,
  content          text,
  attachment_path  text,
  link_url         text,
  status           text not null default 'draft' check (status in ('draft', 'submitted', 'returned', 'graded')),
  submitted_at     timestamptz,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  unique (assignment_id, user_id),
  unique (id, organization_id),
  foreign key (assignment_id, organization_id) references public.assignments (id, organization_id) on delete cascade
);

create table public.evaluations (
  id               uuid primary key default gen_random_uuid(),
  organization_id  uuid not null,
  learner_user_id  uuid not null,
  enrollment_id    uuid,
  submission_id    uuid,
  evaluator_id     uuid not null default auth.uid() references auth.users (id) on delete cascade,
  kind             text not null default 'assignment' check (kind in ('assignment', 'midterm', 'final', 'mentor_review', 'workshop', 'project')),
  score            numeric(6, 2),
  max_score        numeric(6, 2) not null default 100,
  rubric           jsonb not null default '{}'::jsonb,
  feedback         text,
  status           text not null default 'draft' check (status in ('draft', 'published')),
  published_at     timestamptz,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  check (score is null or score between 0 and max_score),
  foreign key (organization_id, learner_user_id) references public.organization_memberships (organization_id, user_id) on delete cascade,
  foreign key (enrollment_id, organization_id) references public.enrollments (id, organization_id) on delete cascade,
  foreign key (submission_id, organization_id) references public.submissions (id, organization_id) on delete cascade
);
create index evaluations_learner_idx on public.evaluations (learner_user_id);

create table public.certificates (
  id                 uuid primary key default gen_random_uuid(),
  organization_id    uuid not null references public.organizations (id) on delete cascade,
  user_id            uuid not null references auth.users (id) on delete restrict,
  program_id         uuid,
  batch_id           uuid,
  enrollment_id      uuid,
  kind               public.certificate_kind not null default 'completion',
  title              text not null,
  recipient_name     text not null,      -- frozen at issue time
  verification_code  text not null unique,
  issued_at          timestamptz not null default now(),
  issued_by          uuid default auth.uid() references auth.users (id) on delete set null,
  expires_at         timestamptz,
  revoked_at         timestamptz,
  revoked_reason     text,
  pdf_path           text,               -- certificates/{org}/{id}.pdf
  metadata           jsonb not null default '{}'::jsonb,
  created_at         timestamptz not null default now(),
  foreign key (organization_id, user_id) references public.organization_memberships (organization_id, user_id),
  foreign key (program_id, organization_id) references public.programs (id, organization_id) on delete set null (program_id),
  foreign key (batch_id, organization_id) references public.batches (id, organization_id) on delete set null (batch_id),
  foreign key (enrollment_id, organization_id) references public.enrollments (id, organization_id) on delete set null (enrollment_id)
);
create index certificates_user_idx on public.certificates (user_id);

-- -----------------------------------------------------------------------------
-- Workshops and mentorship
-- -----------------------------------------------------------------------------
create table public.workshops (
  id                   uuid primary key default gen_random_uuid(),
  organization_id      uuid not null references public.organizations (id) on delete cascade,
  slug                 text not null check (slug ~ '^[a-z0-9-]{2,80}$'),
  title                text not null,
  topic                text,
  description          text,
  starts_at            timestamptz not null,
  ends_at              timestamptz,
  format               text not null default 'online' check (format in ('online', 'in_person', 'hybrid')),
  location             text,
  meeting_url          text,
  capacity             integer check (capacity > 0),
  facilitator_user_id  uuid,
  is_public            boolean not null default false,   -- listed on the public website
  status               public.publish_status not null default 'draft',
  created_at           timestamptz not null default now(),
  updated_at           timestamptz not null default now(),
  unique (organization_id, slug),
  unique (id, organization_id),
  foreign key (organization_id, facilitator_user_id) references public.organization_memberships (organization_id, user_id) on delete set null (facilitator_user_id)
);

create table public.workshop_registrations (
  id               uuid primary key default gen_random_uuid(),
  workshop_id      uuid not null,
  organization_id  uuid not null,
  user_id          uuid references auth.users (id) on delete set null,
  email            text not null check (email = lower(email)),
  full_name        text not null,
  status           text not null default 'registered' check (status in ('registered', 'waitlisted', 'attended', 'cancelled')),
  created_at       timestamptz not null default now(),
  unique (workshop_id, email),
  foreign key (workshop_id, organization_id) references public.workshops (id, organization_id) on delete cascade
);

create table public.mentorship_sessions (
  id                uuid primary key default gen_random_uuid(),
  organization_id   uuid not null,
  mentor_user_id    uuid not null,
  mentee_user_id    uuid not null,
  enrollment_id     uuid,
  scheduled_at      timestamptz not null,
  duration_minutes  integer not null default 30,
  status            text not null default 'scheduled' check (status in ('scheduled', 'completed', 'cancelled', 'no_show')),
  agenda            text,
  notes             text,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now(),
  foreign key (organization_id, mentor_user_id) references public.organization_memberships (organization_id, user_id) on delete cascade,
  foreign key (organization_id, mentee_user_id) references public.organization_memberships (organization_id, user_id) on delete cascade,
  foreign key (enrollment_id, organization_id) references public.enrollments (id, organization_id) on delete set null (enrollment_id)
);
create index mentorship_sessions_mentor_idx on public.mentorship_sessions (mentor_user_id, scheduled_at);
create index mentorship_sessions_mentee_idx on public.mentorship_sessions (mentee_user_id, scheduled_at);

do $$
declare t text;
begin
  foreach t in array array['programs','batches','applications','enrollments','courses','lessons','assignments',
                           'submissions','evaluations','workshops','mentorship_sessions'] loop
    execute format('create trigger %1$s_updated_at before update on public.%1$s for each row execute function private.set_updated_at()', t);
  end loop;
  foreach t in array array['programs','batches','batch_staff','applications','enrollments','courses','lessons','lesson_progress',
                           'assignments','submissions','evaluations','certificates','workshops','workshop_registrations',
                           'mentorship_sessions'] loop
    execute format('create trigger %1$s_lock_org before update on public.%1$s for each row execute function private.lock_organization_id()', t);
  end loop;
end $$;

-- =============================================================================
-- Helpers
-- =============================================================================
create or replace function private.my_staff_batch_ids()
returns setof uuid
language sql
stable
security definer
set search_path = ''
as $$
  select bs.batch_id from public.batch_staff bs
  where bs.user_id = (select auth.uid()) and bs.organization_id in (select private.my_org_ids());
$$;

create or replace function private.my_enrolled_batch_ids()
returns setof uuid
language sql
stable
security definer
set search_path = ''
as $$
  select e.batch_id from public.enrollments e
  where e.user_id = (select auth.uid()) and e.batch_id is not null and e.status = 'active'
    and e.organization_id in (select private.my_org_ids());
$$;

-- Learners the current user supervises (batch staff or assigned mentor).
create or replace function private.my_supervised_user_ids()
returns setof uuid
language sql
stable
security definer
set search_path = ''
as $$
  select e.user_id from public.enrollments e
  where e.organization_id in (select private.my_org_ids())
    and (e.batch_id in (select private.my_staff_batch_ids()) or e.mentor_user_id = (select auth.uid()));
$$;

create or replace function private.new_verification_code()
returns text
language sql
volatile
set search_path = ''
as $$
  select 'TG-' || upper(substr(encode(extensions.gen_random_bytes(4), 'hex'), 1, 4))
      || '-' || upper(substr(encode(extensions.gen_random_bytes(4), 'hex'), 1, 4))
      || '-' || upper(substr(encode(extensions.gen_random_bytes(4), 'hex'), 1, 4));
$$;

-- =============================================================================
-- Behaviour triggers
-- =============================================================================
create or replace function private.before_certificate_insert()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  new.verification_code := private.new_verification_code();
  if new.recipient_name is null or new.recipient_name = '' then
    select coalesce(full_name, email) into new.recipient_name from public.profiles where id = new.user_id;
  end if;
  return new;
end;
$$;
create trigger certificates_before_insert before insert on public.certificates
  for each row execute function private.before_certificate_insert();

-- Learners may draft/submit their own work; only staff return or grade it.
create or replace function private.guard_submission()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_is_learner boolean := new.user_id = (select auth.uid());
begin
  if private.is_trusted() then
    return new;
  end if;
  if tg_op = 'INSERT' then
    select organization_id into new.organization_id from public.assignments where id = new.assignment_id;
  elsif new.user_id is distinct from old.user_id or new.assignment_id is distinct from old.assignment_id then
    raise exception 'Submission owner and assignment cannot be changed' using errcode = '42501';
  end if;
  if v_is_learner then
    if new.status not in ('draft', 'submitted') then
      raise exception 'Only reviewers can return or grade a submission' using errcode = '42501';
    end if;
    if tg_op = 'UPDATE' and old.status in ('graded') then
      raise exception 'This submission has been graded' using errcode = '42501';
    end if;
    if new.status = 'submitted' and (tg_op = 'INSERT' or old.status <> 'submitted') then
      new.submitted_at := now();
    end if;
  elsif tg_op = 'UPDATE' and (new.content is distinct from old.content or new.attachment_path is distinct from old.attachment_path
                               or new.link_url is distinct from old.link_url) then
    raise exception 'Reviewers cannot edit a learner''s work' using errcode = '42501';
  end if;
  return new;
end;
$$;
create trigger submissions_guard before insert or update on public.submissions
  for each row execute function private.guard_submission();

create or replace function private.before_evaluation_write()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.status = 'published' and (tg_op = 'INSERT' or old.status <> 'published') then
    new.published_at := now();
  end if;
  return new;
end;
$$;
create trigger evaluations_before_write before insert or update on public.evaluations
  for each row execute function private.before_evaluation_write();

-- Notifications ---------------------------------------------------------------
create or replace function private.notify_academy()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_slug    text;
  v_program text;
begin
  select slug into v_slug from public.organizations where id = new.organization_id;

  if tg_table_name = 'enrollments' then
    select title into v_program from public.programs where id = new.program_id;
    if tg_op = 'INSERT' then
      perform private.notify(new.user_id, new.organization_id, 'academy', 'academy.enrolled',
        'You are enrolled in ' || v_program, null, '/o/' || v_slug || '/academy',
        jsonb_build_object('program_id', new.program_id, 'batch_id', new.batch_id, 'program_title', v_program),
        'PROGRAM_ENROLLMENT', 'enrolled:' || new.id);
    end if;
    if new.batch_id is not null and (tg_op = 'INSERT' or new.batch_id is distinct from old.batch_id) then
      perform private.notify(new.user_id, new.organization_id, 'academy', 'academy.batch_allocated',
        'Your batch for ' || v_program || ' is ready', null, '/o/' || v_slug || '/academy',
        jsonb_build_object('program_id', new.program_id, 'batch_id', new.batch_id,
                           'batch_name', (select name from public.batches where id = new.batch_id)),
        'BATCH_ALLOCATION', 'batch:' || new.id || ':' || new.batch_id);
    end if;
    if new.mentor_user_id is not null and (tg_op = 'INSERT' or new.mentor_user_id is distinct from old.mentor_user_id) then
      perform private.notify(new.user_id, new.organization_id, 'academy', 'academy.mentor_assigned',
        'You have a mentor for ' || v_program, null, '/o/' || v_slug || '/academy',
        jsonb_build_object('mentor_user_id', new.mentor_user_id,
                           'mentor_name', (select full_name from public.profiles where id = new.mentor_user_id)),
        'MENTOR_ASSIGNMENT', 'mentor:' || new.id || ':' || new.mentor_user_id);
    end if;

  elsif tg_table_name = 'batch_staff' then
    perform private.notify(new.user_id, new.organization_id, 'academy', 'academy.staff_assigned',
      'You were added as ' || new.role || ' to a batch', null, '/o/' || v_slug || '/academy',
      jsonb_build_object('batch_id', new.batch_id, 'role', new.role,
                         'batch_name', (select name from public.batches where id = new.batch_id)),
      'TRAINER_ASSIGNMENT', 'staff:' || new.batch_id || ':' || new.user_id || ':' || new.role);

  elsif tg_table_name = 'evaluations' then
    if new.status = 'published' and (tg_op = 'INSERT' or old.status <> 'published') then
      perform private.notify(new.learner_user_id, new.organization_id, 'academy', 'academy.evaluation_published',
        'Your evaluation result is available', null, '/o/' || v_slug || '/academy/results',
        jsonb_build_object('evaluation_id', new.id, 'kind', new.kind, 'score', new.score, 'max_score', new.max_score),
        'EVALUATION_RESULT', 'evaluation:' || new.id);
    end if;

  elsif tg_table_name = 'certificates' then
    perform private.notify(new.user_id, new.organization_id, 'academy', 'academy.certificate_issued',
      'Certificate issued: ' || new.title, null, '/o/' || v_slug || '/academy/certificates',
      jsonb_build_object('certificate_id', new.id, 'verification_code', new.verification_code, 'title', new.title),
      'CERTIFICATE_ISSUED', 'certificate:' || new.id);
  end if;
  return null;
end;
$$;
create trigger enrollments_notify after insert or update on public.enrollments
  for each row execute function private.notify_academy();
create trigger batch_staff_notify after insert on public.batch_staff
  for each row execute function private.notify_academy();
create trigger evaluations_notify after insert or update on public.evaluations
  for each row execute function private.notify_academy();
create trigger certificates_notify after insert on public.certificates
  for each row execute function private.notify_academy();

-- Applicants usually have no account yet, so these emails go straight to the outbox.
create or replace function private.email_applicant()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_template text;
  v_vars     jsonb;
begin
  v_template := case
    when tg_op = 'INSERT' then 'APPLICATION_RECEIVED'
    when new.status = 'accepted' and old.status <> 'accepted' then 'APPLICATION_ACCEPTED'
    when new.status = 'rejected' and old.status <> 'rejected' then 'APPLICATION_REJECTED'
  end;
  if v_template is null then
    return null;
  end if;
  select jsonb_build_object('full_name', new.full_name, 'program_title', p.title,
                            'organization_name', o.name, 'application_id', new.id)
    into v_vars
    from public.organizations o left join public.programs p on p.id = new.program_id
   where o.id = new.organization_id;
  perform private.enqueue_email(v_template, new.email, 'academy', v_vars, new.applicant_user_id,
                                new.organization_id, true, lower(v_template) || ':' || new.id);
  return null;
end;
$$;
create trigger applications_email after insert or update of status on public.applications
  for each row execute function private.email_applicant();

-- =============================================================================
-- Public certificate verification (works signed out; website verifier uses it)
-- =============================================================================
create or replace function public.verify_certificate(p_code text)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
           'verification_code', c.verification_code,
           'recipient_name', c.recipient_name,
           'title', c.title,
           'kind', c.kind,
           'program_title', p.title,
           'organization_name', o.name,
           'issued_at', c.issued_at,
           'expires_at', c.expires_at,
           'status', case when c.revoked_at is not null then 'revoked'
                          when c.expires_at is not null and c.expires_at < now() then 'expired'
                          else 'valid' end
         )
    from public.certificates c
    join public.organizations o on o.id = c.organization_id
    left join public.programs p on p.id = c.program_id
   where c.verification_code = upper(trim(p_code));
$$;
revoke execute on function public.verify_certificate(text) from public;
grant execute on function public.verify_certificate(text) to anon, authenticated;

-- =============================================================================
-- RLS
-- =============================================================================
alter table public.programs               enable row level security;
alter table public.batches                enable row level security;
alter table public.batch_staff            enable row level security;
alter table public.applications           enable row level security;
alter table public.enrollments            enable row level security;
alter table public.courses                enable row level security;
alter table public.lessons                enable row level security;
alter table public.lesson_progress        enable row level security;
alter table public.assignments            enable row level security;
alter table public.submissions            enable row level security;
alter table public.evaluations            enable row level security;
alter table public.certificates           enable row level security;
alter table public.workshops              enable row level security;
alter table public.workshop_registrations enable row level security;
alter table public.mentorship_sessions    enable row level security;

-- Catalogue: members see published items; academy staff see drafts.
create policy "programs: read" on public.programs for select to authenticated
  using (organization_id in (select private.my_org_ids())
         and (status = 'published' or organization_id in (select private.orgs_with_permission('academy.view_all'))));
create policy "programs: manage" on public.programs for all to authenticated
  using (organization_id in (select private.orgs_with_permission('academy.manage')))
  with check (organization_id in (select private.orgs_with_permission('academy.manage')));

create policy "batches: members read" on public.batches for select to authenticated
  using (organization_id in (select private.my_org_ids()));
create policy "batches: manage" on public.batches for all to authenticated
  using (organization_id in (select private.orgs_with_permission('academy.manage')))
  with check (organization_id in (select private.orgs_with_permission('academy.manage')));

create policy "batch_staff: members read" on public.batch_staff for select to authenticated
  using (organization_id in (select private.my_org_ids()));
create policy "batch_staff: manage" on public.batch_staff for all to authenticated
  using (organization_id in (select private.orgs_with_permission('academy.manage')))
  with check (organization_id in (select private.orgs_with_permission('academy.manage')));

create policy "applications: reviewers and applicant read" on public.applications for select to authenticated
  using (organization_id in (select private.orgs_with_permission('applications.review'))
         or applicant_user_id = (select auth.uid()));
create policy "applications: signed-in applicant submits" on public.applications for insert to authenticated
  with check (applicant_user_id = (select auth.uid()) and status = 'submitted' and source = 'internal'
              and organization_id in (select private.my_org_ids()));
create policy "applications: reviewers update" on public.applications for update to authenticated
  using (organization_id in (select private.orgs_with_permission('applications.review')))
  with check (organization_id in (select private.orgs_with_permission('applications.review')));

create policy "enrollments: read" on public.enrollments for select to authenticated
  using (user_id = (select auth.uid())
         or mentor_user_id = (select auth.uid())
         or batch_id in (select private.my_staff_batch_ids())
         or organization_id in (select private.orgs_with_permission('academy.view_all')));
create policy "enrollments: manage" on public.enrollments for all to authenticated
  using (organization_id in (select private.orgs_with_permission('academy.manage')))
  with check (organization_id in (select private.orgs_with_permission('academy.manage')));

create policy "courses: read" on public.courses for select to authenticated
  using (organization_id in (select private.my_org_ids())
         and (status = 'published' or organization_id in (select private.orgs_with_permission('academy.view_all'))));
create policy "courses: manage" on public.courses for all to authenticated
  using (organization_id in (select private.orgs_with_permission('academy.manage')))
  with check (organization_id in (select private.orgs_with_permission('academy.manage')));

create policy "lessons: read" on public.lessons for select to authenticated
  using (organization_id in (select private.my_org_ids())
         and ((is_published and course_id in (select id from public.courses))
              or organization_id in (select private.orgs_with_permission('academy.view_all'))));
create policy "lessons: manage" on public.lessons for all to authenticated
  using (organization_id in (select private.orgs_with_permission('academy.manage')))
  with check (organization_id in (select private.orgs_with_permission('academy.manage')));

create policy "lesson_progress: own" on public.lesson_progress for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()) and organization_id in (select private.my_org_ids()));
create policy "lesson_progress: supervisors read" on public.lesson_progress for select to authenticated
  using (user_id in (select private.my_supervised_user_ids())
         or organization_id in (select private.orgs_with_permission('academy.view_all')));

create policy "assignments: read" on public.assignments for select to authenticated
  using (
    organization_id in (select private.orgs_with_permission('academy.view_all'))
    or batch_id in (select private.my_staff_batch_ids())
    or (published_at is not null and (
          batch_id in (select private.my_enrolled_batch_ids())
          or (batch_id is null and organization_id in (select private.my_org_ids()))))
  );
create policy "assignments: managers and batch staff write" on public.assignments for all to authenticated
  using (organization_id in (select private.orgs_with_permission('academy.manage'))
         or batch_id in (select private.my_staff_batch_ids()))
  with check (organization_id in (select private.orgs_with_permission('academy.manage'))
              or batch_id in (select private.my_staff_batch_ids()));

create policy "submissions: read" on public.submissions for select to authenticated
  using (user_id = (select auth.uid())
         or user_id in (select private.my_supervised_user_ids())
         or organization_id in (select private.orgs_with_permission('academy.view_all')));
create policy "submissions: learner creates" on public.submissions for insert to authenticated
  with check (user_id = (select auth.uid()) and assignment_id in (select id from public.assignments));
create policy "submissions: learner or reviewer updates" on public.submissions for update to authenticated
  using (user_id = (select auth.uid())
         or (user_id in (select private.my_supervised_user_ids())
             and organization_id in (select private.orgs_with_permission('academy.evaluate')))
         or organization_id in (select private.orgs_with_permission('academy.manage')))
  with check (user_id = (select auth.uid())
         or (user_id in (select private.my_supervised_user_ids())
             and organization_id in (select private.orgs_with_permission('academy.evaluate')))
         or organization_id in (select private.orgs_with_permission('academy.manage')));

create policy "evaluations: read" on public.evaluations for select to authenticated
  using ((learner_user_id = (select auth.uid()) and status = 'published')
         or evaluator_id = (select auth.uid())
         or learner_user_id in (select private.my_supervised_user_ids())
         or organization_id in (select private.orgs_with_permission('academy.view_all')));
create policy "evaluations: evaluators write" on public.evaluations for insert to authenticated
  with check (evaluator_id = (select auth.uid())
              and organization_id in (select private.orgs_with_permission('academy.evaluate'))
              and (learner_user_id in (select private.my_supervised_user_ids())
                   or organization_id in (select private.orgs_with_permission('academy.manage'))));
create policy "evaluations: evaluator edits" on public.evaluations for update to authenticated
  using (evaluator_id = (select auth.uid())) with check (evaluator_id = (select auth.uid()));

create policy "certificates: holder and academy read" on public.certificates for select to authenticated
  using (user_id = (select auth.uid())
         or organization_id in (select private.orgs_with_permission('academy.view_all'))
         or organization_id in (select private.orgs_with_permission('certificates.issue')));
create policy "certificates: issue" on public.certificates for insert to authenticated
  with check (organization_id in (select private.orgs_with_permission('certificates.issue')));
create policy "certificates: revoke" on public.certificates for update to authenticated
  using (organization_id in (select private.orgs_with_permission('certificates.issue')))
  with check (organization_id in (select private.orgs_with_permission('certificates.issue')));

create policy "workshops: read" on public.workshops for select to authenticated
  using (organization_id in (select private.my_org_ids())
         and (status = 'published' or organization_id in (select private.orgs_with_permission('academy.view_all'))));
create policy "workshops: manage" on public.workshops for all to authenticated
  using (organization_id in (select private.orgs_with_permission('academy.manage')))
  with check (organization_id in (select private.orgs_with_permission('academy.manage')));

create policy "workshop_registrations: own or manager read" on public.workshop_registrations for select to authenticated
  using (user_id = (select auth.uid())
         or organization_id in (select private.orgs_with_permission('academy.manage')));
create policy "workshop_registrations: members register themselves" on public.workshop_registrations for insert to authenticated
  with check (user_id = (select auth.uid()) and status = 'registered' and workshop_id in (select id from public.workshops));
create policy "workshop_registrations: manage" on public.workshop_registrations for update to authenticated
  using (user_id = (select auth.uid()) or organization_id in (select private.orgs_with_permission('academy.manage')))
  with check (user_id = (select auth.uid()) or organization_id in (select private.orgs_with_permission('academy.manage')));

create policy "mentorship_sessions: participants read" on public.mentorship_sessions for select to authenticated
  using (mentor_user_id = (select auth.uid()) or mentee_user_id = (select auth.uid())
         or organization_id in (select private.orgs_with_permission('academy.view_all')));
create policy "mentorship_sessions: mentors and managers write" on public.mentorship_sessions for all to authenticated
  using (mentor_user_id = (select auth.uid()) or organization_id in (select private.orgs_with_permission('academy.manage')))
  with check ((mentor_user_id = (select auth.uid()) and organization_id in (select private.my_org_ids()))
              or organization_id in (select private.orgs_with_permission('academy.manage')));
