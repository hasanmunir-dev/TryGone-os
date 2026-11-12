# TryGone OS — Database ERD

Source of truth: `supabase/migrations/*.sql` (86 tables in `public` + 3 in `private`; 195 RLS policies on `public`, 12 on Storage/Realtime). The diagrams show keys and the most important columns only.

## Conventions

| Convention | Rule |
| --- | --- |
| Keys | `uuid` primary keys (`gen_random_uuid()`); append-only logs use `bigint identity`. |
| Tenancy | Every organization-owned table has `organization_id`. Child tables reference parents with **composite FKs** `(parent_id, organization_id)`, so a row can never point at another organization's data. |
| Membership-bound users | Columns like `assignee`, `team member`, `manager` reference `organization_memberships (organization_id, user_id)`, so only members can be assigned. |
| Scope inheritance | Child rows (`task_*`, `message_*`, `document_*`, …) get `organization_id`/`project_id` from their parent in a `BEFORE INSERT` trigger; client values are overwritten. |
| Timestamps | `created_at`, `updated_at` (trigger-maintained). |
| Soft delete | `deleted_at` on organizations, projects, tasks, messages, documents; `archived_at` on teams/departments/conversations. RLS does not hide soft-deleted rows (so updates that set `deleted_at` still return); queries filter them. |
| Immutable | `organization_id` cannot change after insert (trigger). Ledger, expense approvals and audit logs are append-only. |
| Schemas | `public` = exposed through the Data API, protected by RLS. `private` = helpers, token hashes, rate limits, reminder keys (not exposed). |
| Enums | Postgres enums for stable vocabularies (statuses, kinds); `text + check` where values may grow per module. |

## Differences from the original entity list (deliberate)

| Requested | Implemented as | Reason |
| --- | --- | --- |
| `subtasks` | `tasks.parent_id` + `type = 'subtask'` | One table for epic → story → task → subtask; one set of policies, views and realtime. |
| `channels`, `channel_members` | `conversations.kind = 'channel'` + `conversation_members` | DMs, groups and channels share membership, messages, threads, reactions and RLS. |
| `message_reads` | `conversation_members.last_read_at / last_read_message_id` | A read cursor per member instead of one row per message per reader. Read receipts = members whose cursor ≥ message. |
| `todo_lists`/`todos`/`todo_reminders` | as requested | — |
| `email_templates` | TypeScript registry + React Email files | Templates are code (typed variables, previews, review in PRs). |
| `email_preferences` | `notification_preferences` (per category: in-app/email) + `notification_settings` (digest, pause) | One preference model for both channels; security/account emails are `is_essential` and ignore it. |
| `notification_events` | DB triggers call `private.notify()` directly | Events are emitted where the data changes, in the same transaction. |
| `epics` | `tasks.type = 'epic'` | Same reason as subtasks. |
| `email_outbox` | `email_outbox` (queue) + `email_logs` (provider sends) + `email_events` (webhooks) + `email_suppressions` | Separates "want to send" from "provider accepted" from "what happened after". |

## Identity, organizations, RBAC

```mermaid
erDiagram
  auth_users ||--|| profiles : "1:1"
  auth_users ||--o{ organization_memberships : has
  organizations ||--|| organization_settings : has
  organizations ||--o{ organization_memberships : has
  organizations ||--o{ roles : defines
  roles ||--o{ role_permissions : grants
  permissions ||--o{ role_permissions : "key"
  organization_memberships ||--o{ membership_roles : holds
  roles ||--o{ membership_roles : assigned
  organizations ||--o{ organization_invitations : sends
  organization_invitations ||--o{ organization_invitation_roles : offers
  organization_invitations ||--|| private_invitation_tokens : "hash only"

  profiles { uuid id PK "= auth.users.id" text email text full_name text avatar_path text timezone }
  organizations { uuid id PK text name text slug UK timestamptz deleted_at }
  organization_memberships { uuid id PK uuid organization_id FK uuid user_id FK membership_status status text title }
  roles { uuid id PK uuid organization_id FK text key bool is_system bool grants_all }
  role_permissions { uuid role_id FK text permission_key FK }
  membership_roles { uuid membership_id FK uuid role_id FK }
  permissions { text key PK text domain bool is_sensitive }
  organization_invitations { uuid id PK uuid organization_id FK text email person_kind person_kind invitation_status status timestamptz expires_at }
  private_invitation_tokens { uuid invitation_id PK text token_hash UK }
```

## People, departments, teams

```mermaid
erDiagram
  organizations ||--o{ departments : has
  departments ||--o{ departments : parent
  departments ||--o{ teams : groups
  teams ||--o{ team_members : has
  organization_memberships ||--o{ team_members : "member"
  organization_memberships ||--o| employee_profiles : "kind"
  organization_memberships ||--o| intern_profiles : "kind"
  organization_memberships ||--o| student_profiles : "kind"
  organization_memberships ||--o| trainer_profiles : "kind"
  organization_memberships ||--o| mentor_profiles : "kind"

  employee_profiles { uuid organization_id PK uuid user_id PK text job_title uuid department_id uuid manager_user_id text executive_title }
  intern_profiles { uuid organization_id PK uuid user_id PK text institution text status }
  teams { uuid id PK uuid organization_id uuid department_id text slug bool is_private }
  team_members { uuid team_id PK uuid user_id PK team_role role }
```

A person can hold several kinds in one organization (e.g. employee + mentor) and different kinds in different organizations.

## Projects, tasks, todos

```mermaid
erDiagram
  projects ||--o{ project_members : has
  projects ||--o{ task_statuses : "workflow"
  projects ||--o{ milestones : has
  projects ||--o{ sprints : has
  projects ||--o{ tasks : contains
  tasks ||--o{ tasks : "parent (epic/subtask)"
  task_statuses ||--o{ tasks : status
  tasks ||--o{ task_assignees : ""
  tasks ||--o{ task_comments : ""
  tasks ||--o{ task_attachments : ""
  tasks ||--o{ task_labels : ""
  labels ||--o{ task_labels : ""
  tasks ||--o{ task_dependencies : blocks
  tasks ||--o{ task_activity : history
  tasks ||--o{ time_entries : ""
  tasks ||--o{ task_evaluations : ""
  todo_lists ||--o{ todos : ""
  todos ||--o{ todo_reminders : ""

  projects { uuid id PK uuid organization_id text key "TGO" project_visibility visibility uuid team_id int next_task_number }
  tasks { uuid id PK uuid project_id int number "TGO-42" task_type type uuid parent_id uuid status_id task_priority priority timestamptz due_at double position tsvector search }
  task_statuses { uuid id PK uuid project_id text name task_status_category category int position bool is_default }
  task_activity { bigint id PK uuid task_id text action jsonb changes }
```

- Statuses are configurable per project; six defaults are seeded (Backlog, To do, In progress, In review, Done, Cancelled). `category` drives logic (e.g. `completed` sets `completed_at`).
- `number` is allocated per project by trigger (`TGO-1`, `TGO-2`, …).
- `position` (double) supports drag-and-drop ordering without rewriting siblings.

## Communication

```mermaid
erDiagram
  conversations ||--o{ conversation_members : has
  conversations ||--o{ messages : contains
  messages ||--o{ messages : "thread replies"
  messages ||--o{ message_reactions : ""
  messages ||--o{ message_attachments : ""

  conversations { uuid id PK uuid organization_id conversation_kind kind "direct|group|channel" text slug bool is_private text direct_key timestamptz last_message_at }
  conversation_members { uuid conversation_id PK uuid user_id PK conversation_role role notify_level notify timestamptz last_read_at }
  messages { uuid id PK uuid conversation_id uuid author_id uuid parent_id text body uuid_array mentioned_user_ids timestamptz pinned_at int reply_count }
```

## Academy

```mermaid
erDiagram
  programs ||--o{ batches : runs
  batches ||--o{ batch_staff : "trainers / mentors"
  programs ||--o{ applications : receives
  programs ||--o{ enrollments : ""
  batches ||--o{ enrollments : ""
  programs ||--o{ courses : ""
  courses ||--o{ lessons : ""
  lessons ||--o{ lesson_progress : ""
  courses ||--o{ assignments : ""
  batches ||--o{ assignments : ""
  assignments ||--o{ submissions : ""
  submissions ||--o{ evaluations : ""
  enrollments ||--o{ evaluations : ""
  enrollments ||--o{ certificates : earns
  workshops ||--o{ workshop_registrations : ""
  enrollments ||--o{ mentorship_sessions : ""

  applications { uuid id PK uuid program_id text email jsonb answers application_status status uuid invitation_id }
  enrollments { uuid id PK uuid program_id uuid batch_id uuid user_id uuid mentor_user_id enrollment_status status }
  certificates { uuid id PK uuid user_id text verification_code UK certificate_kind kind timestamptz revoked_at }
```

Lifecycle mapping: application → review (`applications.status`) → accepted → invitation (`invitation_id`) → membership (`person_kind = intern/student`) → enrollment → batch (`batch_id`) → trainer (`batch_staff`) → mentor (`enrollments.mentor_user_id`) → lessons/assignments → evaluations → certificate → alumni (`intern_profiles.status = 'alumni'`).

## HR

```mermaid
erDiagram
  organization_memberships ||--o{ attendance : ""
  leave_types ||--o{ leave_requests : ""
  leave_types ||--o{ leave_balances : ""
  organization_memberships ||--o{ leave_requests : ""
  organization_memberships ||--o{ employment_records : ""
  organization_memberships ||--o{ performance_reviews : "reviewee"

  attendance { uuid id PK uuid user_id date work_date timestamptz check_in_at text status text source }
  leave_requests { uuid id PK uuid user_id uuid leave_type_id date starts_on date ends_on numeric days text status uuid decided_by }
  employment_records { uuid id PK uuid user_id date effective_date text kind numeric salary_amount }
```

## Finance

```mermaid
erDiagram
  expense_categories ||--o{ expenses : ""
  budgets ||--o{ expenses : "charged to"
  expenses ||--o{ expense_approvals : decisions
  invoices ||--o{ invoice_items : ""
  invoices ||--o{ payments : ""
  expenses ||--o| payments : reimbursement
  payments ||--o{ financial_transactions : ledger

  budgets { uuid id PK numeric amount char currency smallint alert_threshold_pct }
  expenses { uuid id PK uuid submitted_by numeric amount text status uuid decided_by }
  invoices { uuid id PK text number numeric subtotal numeric tax numeric total "generated" text status }
  financial_transactions { uuid id PK date occurred_on text kind numeric amount "append-only" }
```

## Documents and storage

```mermaid
erDiagram
  documents ||--o{ document_versions : ""
  documents ||--o{ document_permissions : "user or team"
  documents { uuid id PK text title text visibility "organization|restricted" uuid owner_id int current_version timestamptz expires_at }
  document_permissions { uuid document_id uuid user_id uuid team_id document_access access }
```

Storage buckets: `avatars` (public), `org-files` (private, path `{org}/{scope}/{id}/…`), `certificates` (private), `exports` (private, heavy backend). One function, `private.can_access_org_file(path, write)`, authorizes every `org-files` object by scope.

## Notifications, email, audit, billing, jobs

```mermaid
erDiagram
  auth_users ||--o{ notifications : receives
  auth_users ||--o{ notification_preferences : sets
  email_outbox ||--o{ email_logs : "provider sends"
  email_logs ||--o{ email_events : "webhook events"
  organizations ||--o{ audit_logs : ""
  organizations ||--|| subscriptions : ""
  organizations ||--o{ usage_records : ""
  organizations ||--o{ jobs : ""

  email_outbox { uuid id PK text template text to_email jsonb variables outbox_status status int attempts text idempotency_key UK }
  email_logs { uuid id PK text provider_message_id UK email_status status text failure_reason }
  email_events { bigint id PK text provider_event_id UK "svix-id" text type jsonb payload }
  audit_logs { bigint id PK text domain text table_name text action jsonb old_data jsonb new_data }
  jobs { uuid id PK text type text status jsonb params smallint progress text result_path }
```

## Future modules (designed for, not yet migrated)

Recruitment ATS (beyond `applications`), CRM/partnerships, knowledge base (extend `documents.kind = 'page'`), asset management, helpdesk, OKRs/KPIs, workflow automation. Each gets its own migration, its own `organization_id`-scoped tables and composite FKs, policies built on the same `private.*` helpers, and new permission keys in the catalog.
