-- =============================================================================
-- TryGone OS — 0900 Finance (restricted)
--
-- Access
--   finance.view      : read budgets, invoices, payments, ledger, all expenses
--   finance.manage    : ledger entries, categories, reimbursement
--   budgets.manage    : budgets
--   invoices.manage   : invoices, invoice items, payments
--   expenses.submit   : submit own expense claims
--   expenses.approve  : decide claims (never their own) via decide_expense()
-- Ordinary members, trainers and students see only their own expense claims.
-- Amounts are numeric(14,2) in the record's currency; no card data is stored.
-- =============================================================================

create table public.expense_categories (
  id               uuid primary key default gen_random_uuid(),
  organization_id  uuid not null references public.organizations (id) on delete cascade,
  name             text not null,
  code             text,
  gl_code          text,
  archived_at      timestamptz,
  created_at       timestamptz not null default now(),
  unique (organization_id, name),
  unique (id, organization_id)
);

create table public.budgets (
  id                   uuid primary key default gen_random_uuid(),
  organization_id      uuid not null references public.organizations (id) on delete cascade,
  name                 text not null,
  fiscal_year          smallint,
  period_start         date not null,
  period_end           date not null,
  amount               numeric(14, 2) not null check (amount >= 0),
  currency             char(3) not null default 'USD',
  department_id        uuid,
  project_id           uuid,
  program_id           uuid,
  category_id          uuid,
  owner_user_id        uuid,
  alert_threshold_pct  smallint not null default 80 check (alert_threshold_pct between 1 and 100),
  alerted_at           timestamptz,
  status               text not null default 'active' check (status in ('draft', 'active', 'closed')),
  created_by           uuid default auth.uid() references auth.users (id) on delete set null,
  created_at           timestamptz not null default now(),
  updated_at           timestamptz not null default now(),
  check (period_end >= period_start),
  unique (id, organization_id),
  foreign key (department_id, organization_id) references public.departments (id, organization_id) on delete set null (department_id),
  foreign key (project_id, organization_id) references public.projects (id, organization_id) on delete set null (project_id),
  foreign key (program_id, organization_id) references public.programs (id, organization_id) on delete set null (program_id),
  foreign key (category_id, organization_id) references public.expense_categories (id, organization_id) on delete set null (category_id),
  foreign key (organization_id, owner_user_id) references public.organization_memberships (organization_id, user_id) on delete set null (owner_user_id)
);

create table public.expenses (
  id               uuid primary key default gen_random_uuid(),
  organization_id  uuid not null,
  submitted_by     uuid not null default auth.uid(),
  category_id      uuid,
  budget_id        uuid,
  project_id       uuid,
  program_id       uuid,
  title            text not null check (char_length(title) between 2 and 160),
  description      text,
  amount           numeric(14, 2) not null check (amount > 0),
  currency         char(3) not null default 'USD',
  expense_date     date not null,
  receipt_path     text,               -- org-files/{org}/finance/expenses/{id}/{file}
  status           text not null default 'draft'
                   check (status in ('draft', 'submitted', 'approved', 'rejected', 'reimbursed', 'cancelled')),
  submitted_at     timestamptz,
  decided_by       uuid references auth.users (id) on delete set null,
  decided_at       timestamptz,
  decision_note    text,
  reimbursed_at    timestamptz,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  unique (id, organization_id),
  foreign key (organization_id, submitted_by) references public.organization_memberships (organization_id, user_id),
  foreign key (category_id, organization_id) references public.expense_categories (id, organization_id) on delete set null (category_id),
  foreign key (budget_id, organization_id) references public.budgets (id, organization_id) on delete set null (budget_id),
  foreign key (project_id, organization_id) references public.projects (id, organization_id) on delete set null (project_id),
  foreign key (program_id, organization_id) references public.programs (id, organization_id) on delete set null (program_id)
);
create index expenses_org_status_idx on public.expenses (organization_id, status, created_at desc);
create index expenses_submitter_idx on public.expenses (submitted_by, created_at desc);
create index expenses_budget_idx on public.expenses (budget_id) where budget_id is not null;

create table public.expense_approvals (
  id               uuid primary key default gen_random_uuid(),
  expense_id       uuid not null,
  organization_id  uuid not null,
  approver_id      uuid not null references auth.users (id),
  decision         text not null check (decision in ('approved', 'rejected')),
  note             text,
  created_at       timestamptz not null default now(),
  foreign key (expense_id, organization_id) references public.expenses (id, organization_id) on delete cascade
);
create index expense_approvals_expense_idx on public.expense_approvals (expense_id);

create table public.invoices (
  id               uuid primary key default gen_random_uuid(),
  organization_id  uuid not null references public.organizations (id) on delete cascade,
  number           text not null,
  customer_name    text not null,
  customer_email   text,
  customer_address text,
  program_id       uuid,
  issue_date       date not null default current_date,
  due_date         date,
  currency         char(3) not null default 'USD',
  subtotal         numeric(14, 2) not null default 0,
  tax              numeric(14, 2) not null default 0,
  total            numeric(14, 2) generated always as (subtotal + tax) stored,
  amount_paid      numeric(14, 2) not null default 0,
  status           text not null default 'draft' check (status in ('draft', 'issued', 'partially_paid', 'paid', 'void')),
  notes            text,
  pdf_path         text,
  created_by       uuid default auth.uid() references auth.users (id) on delete set null,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  unique (organization_id, number),
  unique (id, organization_id),
  foreign key (program_id, organization_id) references public.programs (id, organization_id) on delete set null (program_id)
);

create table public.invoice_items (
  id               uuid primary key default gen_random_uuid(),
  invoice_id       uuid not null,
  organization_id  uuid not null,
  description      text not null,
  quantity         numeric(10, 2) not null default 1 check (quantity > 0),
  unit_price       numeric(14, 2) not null,
  amount           numeric(14, 2) generated always as (round(quantity * unit_price, 2)) stored,
  position         integer not null default 0,
  foreign key (invoice_id, organization_id) references public.invoices (id, organization_id) on delete cascade
);

create table public.payments (
  id                   uuid primary key default gen_random_uuid(),
  organization_id      uuid not null references public.organizations (id) on delete cascade,
  direction            text not null check (direction in ('incoming', 'outgoing')),
  invoice_id           uuid,
  expense_id           uuid,
  amount               numeric(14, 2) not null check (amount > 0),
  currency             char(3) not null default 'USD',
  paid_at              timestamptz not null default now(),
  method               text not null default 'bank_transfer' check (method in ('bank_transfer', 'card', 'cash', 'cheque', 'online', 'other')),
  reference            text,
  provider             text,                 -- e.g. stripe; never raw card data
  provider_payment_id  text,
  notes                text,
  recorded_by          uuid default auth.uid() references auth.users (id) on delete set null,
  created_at           timestamptz not null default now(),
  unique (provider, provider_payment_id),
  foreign key (invoice_id, organization_id) references public.invoices (id, organization_id) on delete restrict,
  foreign key (expense_id, organization_id) references public.expenses (id, organization_id) on delete restrict
);

-- Append-only ledger. Corrections are new 'adjustment' rows.
create table public.financial_transactions (
  id               uuid primary key default gen_random_uuid(),
  organization_id  uuid not null references public.organizations (id) on delete cascade,
  occurred_on      date not null,
  kind             text not null check (kind in ('revenue', 'expense', 'transfer', 'adjustment')),
  amount           numeric(14, 2) not null,       -- positive = inflow, negative = outflow
  currency         char(3) not null default 'USD',
  category_id      uuid,
  budget_id        uuid,
  project_id       uuid,
  program_id       uuid,
  payment_id       uuid references public.payments (id) on delete restrict,
  expense_id       uuid references public.expenses (id) on delete restrict,
  invoice_id       uuid references public.invoices (id) on delete restrict,
  description      text not null,
  created_by       uuid default auth.uid() references auth.users (id) on delete set null,
  created_at       timestamptz not null default now(),
  foreign key (category_id, organization_id) references public.expense_categories (id, organization_id),
  foreign key (budget_id, organization_id) references public.budgets (id, organization_id),
  foreign key (project_id, organization_id) references public.projects (id, organization_id),
  foreign key (program_id, organization_id) references public.programs (id, organization_id)
);
create index financial_transactions_org_date_idx on public.financial_transactions (organization_id, occurred_on desc);
create index financial_transactions_budget_idx on public.financial_transactions (budget_id) where budget_id is not null;

do $$
declare t text;
begin
  foreach t in array array['budgets','expenses','invoices'] loop
    execute format('create trigger %1$s_updated_at before update on public.%1$s for each row execute function private.set_updated_at()', t);
  end loop;
  foreach t in array array['expense_categories','budgets','expenses','expense_approvals','invoices','invoice_items','payments'] loop
    execute format('create trigger %1$s_lock_org before update on public.%1$s for each row execute function private.lock_organization_id()', t);
  end loop;
end $$;

-- -----------------------------------------------------------------------------
-- Guards
-- -----------------------------------------------------------------------------
create or replace function private.guard_expense()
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
    new.submitted_by := (select auth.uid());
    if new.status not in ('draft', 'submitted') then
      raise exception 'New expenses start as draft or submitted' using errcode = '42501';
    end if;
    new.decided_by := null; new.decided_at := null; new.decision_note := null; new.reimbursed_at := null;
    if new.status = 'submitted' then new.submitted_at := now(); end if;
    return new;
  end if;

  -- Finance may mark approved claims reimbursed.
  if old.status = 'approved' and new.status = 'reimbursed'
     and new.organization_id in (select private.orgs_with_permission('finance.manage')) then
    new.reimbursed_at := now();
    return new;
  end if;

  if old.submitted_by <> (select auth.uid()) then
    raise exception 'You can only change your own expense claims' using errcode = '42501';
  end if;
  if old.status not in ('draft', 'submitted') then
    raise exception 'This expense has already been %', old.status using errcode = '42501';
  end if;
  if new.status not in ('draft', 'submitted', 'cancelled')
     or new.submitted_by is distinct from old.submitted_by
     or new.decided_by is distinct from old.decided_by then
    raise exception 'Use the approval workflow to decide expenses' using errcode = '42501';
  end if;
  if new.status = 'submitted' and old.status = 'draft' then
    new.submitted_at := now();
  end if;
  return new;
end;
$$;
create trigger expenses_guard before insert or update on public.expenses
  for each row execute function private.guard_expense();

create or replace function private.forbid_change()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if private.is_trusted() then
    return coalesce(new, old);
  end if;
  raise exception '% rows are append-only', tg_table_name using errcode = '42501';
end;
$$;
create trigger financial_transactions_append_only before update or delete on public.financial_transactions
  for each row execute function private.forbid_change();
create trigger expense_approvals_append_only before update or delete on public.expense_approvals
  for each row execute function private.forbid_change();

-- Keep invoice subtotal in sync with its items.
create or replace function private.sync_invoice_subtotal()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_invoice uuid := coalesce(new.invoice_id, old.invoice_id);
begin
  update public.invoices
     set subtotal = coalesce((select sum(amount) from public.invoice_items where invoice_id = v_invoice), 0)
   where id = v_invoice;
  return null;
end;
$$;
create trigger invoice_items_sync after insert or update or delete on public.invoice_items
  for each row execute function private.sync_invoice_subtotal();

-- Payments update invoice paid amount/status.
create or replace function private.after_payment()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.invoice_id is not null then
    update public.invoices i
       set amount_paid = coalesce((select sum(amount) from public.payments where invoice_id = i.id and direction = 'incoming'), 0),
           status = case
                      when coalesce((select sum(amount) from public.payments where invoice_id = i.id and direction = 'incoming'), 0) >= i.total then 'paid'
                      else 'partially_paid'
                    end
     where i.id = new.invoice_id and i.status <> 'void';
  end if;
  if new.expense_id is not null then
    perform private.set_trusted(true);
    update public.expenses set status = 'reimbursed', reimbursed_at = new.paid_at
     where id = new.expense_id and status = 'approved';
    perform private.set_trusted(false);
  end if;
  return null;
end;
$$;
create trigger payments_after_insert after insert on public.payments
  for each row execute function private.after_payment();

-- -----------------------------------------------------------------------------
-- RPC: decide an expense (no self-approval)
-- -----------------------------------------------------------------------------
create or replace function public.decide_expense(p_expense_id uuid, p_approve boolean, p_note text default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_exp public.expenses;
begin
  select * into v_exp from public.expenses where id = p_expense_id for update;
  if v_exp.id is null or not private.has_permission(v_exp.organization_id, 'expenses.approve') then
    raise exception 'Expense not found' using errcode = '42501';
  end if;
  if v_exp.submitted_by = (select auth.uid()) then
    raise exception 'You cannot approve your own expense' using errcode = '42501';
  end if;
  if v_exp.status <> 'submitted' then
    raise exception 'Only submitted expenses can be decided (this one is %)', v_exp.status using errcode = '22023';
  end if;
  perform private.check_rate_limit('decide_expense:' || (select auth.uid()), 200, interval '1 hour');

  perform private.set_trusted(true);
  insert into public.expense_approvals (expense_id, organization_id, approver_id, decision, note)
  values (v_exp.id, v_exp.organization_id, (select auth.uid()), case when p_approve then 'approved' else 'rejected' end, p_note);
  update public.expenses
     set status = case when p_approve then 'approved' else 'rejected' end,
         decided_by = (select auth.uid()), decided_at = now(), decision_note = p_note
   where id = p_expense_id;
  perform private.set_trusted(false);
end;
$$;
revoke execute on function public.decide_expense(uuid, boolean, text) from public, anon;
grant execute on function public.decide_expense(uuid, boolean, text) to authenticated;

-- -----------------------------------------------------------------------------
-- Notifications: approval required, decisions, budget alerts
-- -----------------------------------------------------------------------------
create or replace function private.notify_expense()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_slug     text;
  v_name     text;
  v_data     jsonb;
  v_user     uuid;
  v_budget   public.budgets;
  v_spent    numeric;
begin
  select slug into v_slug from public.organizations where id = new.organization_id;
  select coalesce(full_name, email) into v_name from public.profiles where id = new.submitted_by;
  v_data := jsonb_build_object('expense_id', new.id, 'title', new.title, 'amount', new.amount,
                               'currency', new.currency, 'submitter_name', v_name, 'decision_note', new.decision_note);

  if new.status = 'submitted' and (tg_op = 'INSERT' or old.status <> 'submitted') then
    for v_user in select private.users_with_permission(new.organization_id, 'expenses.approve') loop
      continue when v_user = new.submitted_by;
      perform private.notify(v_user, new.organization_id, 'finance', 'expense.approval_required',
        v_name || ' submitted ' || new.title, new.currency || ' ' || new.amount,
        '/o/' || v_slug || '/finance/expenses/' || new.id, v_data, 'EXPENSE_APPROVAL_REQUIRED',
        'expense.submitted:' || new.id || ':' || v_user || ':' || extract(epoch from coalesce(new.submitted_at, now()))::bigint);
    end loop;

  elsif tg_op = 'UPDATE' and new.status in ('approved', 'rejected', 'reimbursed') and new.status <> old.status then
    perform private.notify(new.submitted_by, new.organization_id, 'finance', 'expense.' || new.status,
      'Your expense "' || new.title || '" was ' || new.status, new.decision_note,
      '/o/' || v_slug || '/finance/expenses/' || new.id, v_data,
      case new.status when 'approved' then 'EXPENSE_APPROVED' when 'rejected' then 'EXPENSE_REJECTED' else 'PAYMENT_RECORDED' end,
      'expense.' || new.status || ':' || new.id);

    -- Budget threshold alert (once per budget until reset).
    if new.status = 'approved' and new.budget_id is not null then
      select * into v_budget from public.budgets where id = new.budget_id for update;
      select coalesce(sum(amount), 0) into v_spent from public.expenses
       where budget_id = v_budget.id and status in ('approved', 'reimbursed');
      if v_budget.alerted_at is null and v_budget.amount > 0
         and v_spent >= v_budget.amount * v_budget.alert_threshold_pct / 100.0 then
        update public.budgets set alerted_at = now() where id = v_budget.id;
        for v_user in
          select private.users_with_permission(new.organization_id, 'budgets.manage')
          union select v_budget.owner_user_id where v_budget.owner_user_id is not null
        loop
          perform private.notify(v_user, new.organization_id, 'finance', 'budget.threshold',
            'Budget "' || v_budget.name || '" reached ' || round(v_spent / v_budget.amount * 100) || '%', null,
            '/o/' || v_slug || '/finance/budgets/' || v_budget.id,
            jsonb_build_object('budget_id', v_budget.id, 'budget_name', v_budget.name, 'spent', v_spent,
                               'amount', v_budget.amount, 'currency', v_budget.currency),
            'BUDGET_ALERT', 'budget.alert:' || v_budget.id || ':' || v_user);
        end loop;
      end if;
    end if;
  end if;
  return null;
end;
$$;
create trigger expenses_notify after insert or update of status on public.expenses
  for each row execute function private.notify_expense();

-- -----------------------------------------------------------------------------
-- RLS
-- -----------------------------------------------------------------------------
alter table public.expense_categories     enable row level security;
alter table public.budgets                enable row level security;
alter table public.expenses               enable row level security;
alter table public.expense_approvals      enable row level security;
alter table public.invoices               enable row level security;
alter table public.invoice_items          enable row level security;
alter table public.payments               enable row level security;
alter table public.financial_transactions enable row level security;

create policy "expense_categories: submitters read" on public.expense_categories for select to authenticated
  using (organization_id in (select private.orgs_with_permission('expenses.submit'))
         or organization_id in (select private.orgs_with_permission('finance.view')));
create policy "expense_categories: finance manages" on public.expense_categories for all to authenticated
  using (organization_id in (select private.orgs_with_permission('finance.manage')))
  with check (organization_id in (select private.orgs_with_permission('finance.manage')));

create policy "budgets: finance or owner read" on public.budgets for select to authenticated
  using (organization_id in (select private.orgs_with_permission('finance.view'))
         or (owner_user_id = (select auth.uid()) and organization_id in (select private.my_org_ids())));
create policy "budgets: budgets.manage writes" on public.budgets for all to authenticated
  using (organization_id in (select private.orgs_with_permission('budgets.manage')))
  with check (organization_id in (select private.orgs_with_permission('budgets.manage')));

create policy "expenses: own, approvers, finance read" on public.expenses for select to authenticated
  using (submitted_by = (select auth.uid())
         or organization_id in (select private.orgs_with_permission('expenses.approve'))
         or organization_id in (select private.orgs_with_permission('finance.view')));
create policy "expenses: submit own" on public.expenses for insert to authenticated
  with check (organization_id in (select private.orgs_with_permission('expenses.submit')));
create policy "expenses: own or finance update" on public.expenses for update to authenticated
  using (submitted_by = (select auth.uid()) or organization_id in (select private.orgs_with_permission('finance.manage')))
  with check (submitted_by = (select auth.uid()) or organization_id in (select private.orgs_with_permission('finance.manage')));
create policy "expenses: delete own drafts" on public.expenses for delete to authenticated
  using (submitted_by = (select auth.uid()) and status = 'draft');

create policy "expense_approvals: read" on public.expense_approvals for select to authenticated
  using (expense_id in (select id from public.expenses));   -- inherits expenses RLS

create policy "invoices: finance read" on public.invoices for select to authenticated
  using (organization_id in (select private.orgs_with_permission('finance.view')));
create policy "invoices: invoices.manage writes" on public.invoices for all to authenticated
  using (organization_id in (select private.orgs_with_permission('invoices.manage')))
  with check (organization_id in (select private.orgs_with_permission('invoices.manage')));
create policy "invoice_items: finance read" on public.invoice_items for select to authenticated
  using (organization_id in (select private.orgs_with_permission('finance.view')));
create policy "invoice_items: invoices.manage writes" on public.invoice_items for all to authenticated
  using (organization_id in (select private.orgs_with_permission('invoices.manage')))
  with check (organization_id in (select private.orgs_with_permission('invoices.manage')));

create policy "payments: finance read" on public.payments for select to authenticated
  using (organization_id in (select private.orgs_with_permission('finance.view')));
create policy "payments: invoices.manage records" on public.payments for insert to authenticated
  with check (organization_id in (select private.orgs_with_permission('invoices.manage')));

create policy "financial_transactions: finance read" on public.financial_transactions for select to authenticated
  using (organization_id in (select private.orgs_with_permission('finance.view')));
create policy "financial_transactions: finance.manage records" on public.financial_transactions for insert to authenticated
  with check (organization_id in (select private.orgs_with_permission('finance.manage')));
