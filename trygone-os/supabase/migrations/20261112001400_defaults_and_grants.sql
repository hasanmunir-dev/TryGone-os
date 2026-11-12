-- =============================================================================
-- TryGone OS — 1400 Organization defaults and privilege hardening
--
-- The GRANT section is idempotent. Re-run it (or copy it to the end of any
-- future migration) after adding tables, because Supabase grants new tables
-- in `public` to anon by default.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- Defaults for every new organization
-- -----------------------------------------------------------------------------
create or replace function private.seed_org_defaults()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.leave_types (organization_id, name, code, is_paid, annual_allowance_days, color) values
    (new.id, 'Annual leave', 'annual', true, 14, '#315B45'),
    (new.id, 'Sick leave',   'sick',   true, 10, '#C47759'),
    (new.id, 'Unpaid leave', 'unpaid', false, null, '#74796F')
  on conflict do nothing;

  insert into public.expense_categories (organization_id, name, code) values
    (new.id, 'Travel', 'travel'), (new.id, 'Software', 'software'), (new.id, 'Equipment', 'equipment'),
    (new.id, 'Training', 'training'), (new.id, 'Events', 'events'), (new.id, 'Meals', 'meals'),
    (new.id, 'Other', 'other')
  on conflict do nothing;

  insert into public.subscriptions (organization_id, plan, status) values (new.id, 'free', 'active')
  on conflict do nothing;
  return null;
end;
$$;
create trigger organizations_seed_defaults after insert on public.organizations
  for each row execute function private.seed_org_defaults();

-- -----------------------------------------------------------------------------
-- Grants
-- -----------------------------------------------------------------------------
do $$
begin
  -- anon: no table access; only explicitly granted RPCs
  -- (get_invitation, verify_certificate).
  execute 'revoke all on all tables in schema public from anon';
  execute 'revoke all on all sequences in schema public from anon';

  -- authenticated: CRUD is decided by RLS ...
  execute 'grant select, insert, update, delete on all tables in schema public to authenticated';
  execute 'revoke truncate, references, trigger on all tables in schema public from authenticated';
  execute 'grant usage, select on all sequences in schema public to authenticated';

  -- ... except tables written only by triggers or the service role.
  execute 'revoke insert, update, delete on
             public.permissions, public.audit_logs, public.task_activity, public.expense_approvals,
             public.email_outbox, public.email_logs, public.email_events, public.email_suppressions,
             public.subscriptions, public.subscription_events, public.usage_records,
             public.organization_invitations, public.organization_invitation_roles
           from authenticated';
  execute 'revoke insert on public.notifications from authenticated';
  execute 'revoke select on public.email_outbox, public.email_suppressions, public.subscription_events from authenticated';

  -- service_role (Next.js admin client, webhooks) bypasses RLS.
  execute 'grant all on all tables in schema public to service_role';
  execute 'grant usage, select on all sequences in schema public to service_role';
end $$;

alter default privileges in schema public revoke all on tables from anon;
alter default privileges in schema public revoke all on sequences from anon;
