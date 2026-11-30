# TryGone OS — RBAC and RLS

Authorization has three layers. All three are enforced in Postgres, so they apply equally to direct Supabase calls, Server Actions, RPCs and the heavy backend.

1. **Organization permissions**: roles grant permission keys within one organization (this document's matrix).
2. **Row scopes**: membership of a project, team, conversation, batch or document, or being the owner, manager, submitter or mentor of a row.
3. **Guards**: triggers and RPCs enforce rules RLS cannot express (no escalation, no self-approval, state machines, append-only).

UI gating (hiding a button) uses the same permission keys from `my_organizations()`, but is never relied on.

## 1. Default roles × permissions

Seeded into every organization by `private.seed_default_roles()`. Organizations can edit non-owner roles and create custom ones (for example "CEO office" or "Department head").

Legend: ● granted · — not granted. **Owner** has `grants_all` (every current and future permission).

| Permission | Owner | Admin | Finance mgr | HR mgr | Program mgr | Project mgr | Trainer | Mentor | Employee | Intern | Student |
|---|---|---|---|---|---|---|---|---|---|---|---|
| `org.manage` | ● | ● | — | — | — | — | — | — | — | — | — |
| `org.billing` | ● | — | ● | — | — | — | — | — | — | — | — |
| `audit.view` | ● | ● | — | — | — | — | — | — | — | — | — |
| `analytics.view` | ● | ● | ● | — | — | ● | — | — | — | — | — |
| `email.view_logs` | ● | ● | — | — | — | — | — | — | — | — | — |
| `reports.run` | ● | ● | ● | ● | ● | — | — | — | — | — | — |
| `members.invite` | ● | ● | — | ● | ● | — | — | — | — | — | — |
| `members.manage` | ● | ● | — | ● | — | — | — | — | — | — | — |
| `roles.manage` | ● | ● | — | — | — | — | — | — | — | — | — |
| `roles.assign` | ● | ● | — | — | — | — | — | — | — | — | — |
| `departments.manage` | ● | ● | — | ● | — | — | — | — | — | — | — |
| `teams.manage` | ● | ● | — | ● | — | — | — | — | — | — | — |
| `projects.create` | ● | ● | — | — | ● | ● | — | — | — | — | — |
| `projects.view_all` | ● | ● | — | — | — | ● | — | — | — | — | — |
| `projects.manage_all` | ● | ● | — | — | — | — | — | — | — | — | — |
| `channels.create` | ● | ● | — | ● | ● | ● | ● | — | ● | — | — |
| `channels.manage` | ● | ● | — | — | — | — | — | — | — | — | — |
| `academy.view_all` | ● | ● | — | — | ● | — | — | — | — | — | — |
| `academy.manage` | ● | ● | — | — | ● | — | — | — | — | — | — |
| `academy.evaluate` | ● | ● | — | — | ● | — | ● | ● | — | — | — |
| `applications.review` | ● | ● | — | — | ● | — | — | — | — | — | — |
| `certificates.issue` | ● | ● | — | — | ● | — | — | — | — | — | — |
| `hr.view` | ● | — | — | ● | — | — | — | — | — | — | — |
| `hr.manage` | ● | — | — | ● | — | — | — | — | — | — | — |
| `attendance.manage` | ● | — | — | ● | — | — | — | — | — | — | — |
| `leave.approve` | ● | — | — | ● | — | — | — | — | — | — | — |
| `performance.manage` | ● | — | — | ● | — | — | — | — | — | — | — |
| `finance.view` | ● | — | ● | — | — | — | — | — | — | — | — |
| `finance.manage` | ● | — | ● | — | — | — | — | — | — | — | — |
| `budgets.manage` | ● | — | ● | — | — | — | — | — | — | — | — |
| `invoices.manage` | ● | — | ● | — | — | — | — | — | — | — | — |
| `expenses.submit` | ● | ● | ● | ● | ● | ● | ● | — | ● | — | — |
| `expenses.approve` | ● | — | ● | — | — | — | — | — | — | — | — |
| `documents.manage` | ● | ● | — | — | — | — | — | — | — | — | — |

Notes:
- **Administrators cannot see finance or HR data**, including finance/HR rows in the audit log. The CEO (Owner) and CFO (Finance manager) can.
- "C-level" is a title (`employee_profiles.executive_title`) plus roles; give a CEO the Owner role and a CFO Finance manager (plus Admin if they also run the workspace).
- Every active member, whatever their roles, can: read the member directory and teams, read published programs/courses/workshops, use public channels, keep personal todos, request leave, record their own attendance, and see their own HR records, enrollments, submissions, published evaluations and certificates. Members who aren't clients also see colleagues' published certificates on their profiles. Anyone with a certificate ID can verify it publicly. Certificate templates are visible only inside their organization, to holders of `certificates.issue` or `org.manage`; adding and changing them needs `org.manage`.

### Client (external role)

`roles.is_external = true`. A membership whose roles are all external (or that has no role) is a **client**. Client roles can't hold organization permissions.

| A client can | A client cannot |
|---|---|
| See projects they were added to, directly or through a role, even private ones | See other projects, including organization-visible ones |
| Read their tasks, comments and activity; comment; read and post in the project discussion | Read the member directory, roles, teams, departments, channels, HR, finance, academy, documents or settings |
| Download task files | Create or edit tasks, upload task files, be assigned, lead a project, manage people or settings, invite anyone |
| See the names and emails of people they work with | See other people's time entries, or start direct messages |

In SQL, `private.my_org_ids()` returns only organizations where you are **internal**, so "members can read" policies exclude clients by default. `private.my_member_org_ids()` includes client memberships.

### Super admin

Platform admins hold every permission in every active organization. See `platform-admin.md`.

### Project access

A person has access through a seat (`project_members`: lead, member, viewer), an organization role (`project_role_access`: member, viewer), the project's team, or, for internal members, organization visibility or `projects.view_all`.

## 2. Row scopes (beyond organization permissions)

| Domain | Read | Write |
|---|---|---|
| Projects | `visibility = organization` for all internal members; role grants; private projects for project members, members of the project's team, and `projects.view_all` | Project `lead`/`member`, team members, `projects.manage_all`. `viewer` can read and comment only. Settings, workflow, members, milestones, sprints: project lead or `projects.manage_all`. |
| Tasks and children | Same as project read | Tasks/assignees/labels/dependencies: project writers. Comments/attachments: anyone who can read. Edit or delete a comment: its author (managers can delete). |
| Time entries | Project readers | Own entries only, on writable projects |
| Task evaluations | Evaluator; evaluatee once `is_shared`; project managers | Project managers or `academy.evaluate` holders who can see the project |
| Todos | Owner only | Owner only |
| Conversations | Members; **public channels** are readable by every org member | Post: members. Moderate (rename, pin in channels, remove, delete others' messages): conversation owner/admin or `channels.manage`. Pin in DMs/groups: any member. |
| Teams | Public teams: all members. Private: team members and `teams.manage` | `teams.manage`; team leads edit their team and its members |
| Academy enrollments, progress, submissions | Learner; batch staff of the learner's batch; the assigned mentor; `academy.view_all` | Learner drafts/submits; batch staff and mentors with `academy.evaluate` return/grade; learners can never set `returned`/`graded` |
| Evaluations | Learner (published only); evaluator; supervisors; `academy.view_all` | Evaluator with `academy.evaluate` who supervises the learner, or `academy.manage` |
| Attendance | Self; direct manager (`employee_profiles.manager_user_id`); `hr.view` | Self: today only, `present`/`remote`/`half_day`; `attendance.manage` corrects anything |
| Leave requests | Self; direct manager; `leave.approve`; `hr.view` | Self: create, edit/cancel while pending. Decide: `decide_leave_request()` with `leave.approve`, never own |
| Performance reviews | Reviewer; reviewee once in `self_review`/`shared`/`closed`; `performance.manage`; `hr.view` | Reviewer and `performance.manage`; reviewee only writes `self_assessment` during `self_review` |
| Expenses | Submitter; `expenses.approve`; `finance.view` | Submitter while draft/submitted; decide via `decide_expense()` (never own); `finance.manage` marks reimbursed |
| Budgets | `finance.view`; the budget owner | `budgets.manage` |
| Documents | `visibility = organization` members; owner; explicit user/team grants; `documents.manage` | `edit` grant or owner; sharing: owner or `documents.manage` |
| Storage `org-files` | Delegates to the scope above by path (`{org}/documents/{id}`, `{org}/tasks/{id}`, …) | Same, with write level |
| Notifications, preferences | Own only | Own; only `read_at`/`archived_at` may change |
| Jobs | Requester; `org.manage` | Submit if the job type's permission is held (`reports.run`, `members.invite`, `certificates.issue`, `org.manage`); requester may only cancel |
| Realtime topics | `conversation:{id}` readers, `project:{id}` readers, `user:{own id}`, `org:{member org}` | Client broadcast (typing/presence) on `conversation:` topics they belong to and `org:` |

## 3. Guards (cannot be bypassed from the client)

| Rule | Where |
|---|---|
| Nobody can grant or remove a role with permissions they don't hold (owners excepted) | `private.can_grant_role`, `membership_roles_guard`, `create_invitation` |
| Custom roles cannot be `grants_all` or `is_system`; system roles cannot be deleted | `roles_guard` |
| Only owners change another owner's membership; an org always keeps ≥ 1 active owner | `organization_memberships_guard`, `assert_org_has_owner` |
| `organization_id` never changes after insert | `*_lock_org` triggers |
| Self-join to a channel never grants an elevated role; members can't promote themselves | `conversation_members_guard` |
| Only authors edit message bodies; protected message fields are immutable | `messages_before_write` |
| No self-approval of expenses or leave | `decide_expense`, `decide_leave_request` |
| Learners can't grade or return their own submissions | `submissions_guard` |
| Ledger, expense approvals, audit log are append-only | `forbid_change` |
| Invitation acceptance requires a confirmed email equal to the invited email | `accept_invitation` |
| Notification content can't be rewritten by its recipient | `notifications_guard` |
| Jobs: users can only cancel; only the worker (service role/direct connection) sets results | `jobs_guard` |

Trusted context: guards let through the service role, direct database connections and `SECURITY DEFINER` RPCs that already authorized the action (transaction-local flag). Requests from `anon` and `authenticated` are never trusted on their own.

## 4. How the checks are implemented

```sql
-- Organizations where I hold a permission (evaluated once per statement):
using (organization_id in (select private.orgs_with_permission('finance.view')))

-- Single check inside an RPC:
if not private.has_permission(p_org, 'members.invite') then raise exception ...
```

Helpers (all `SECURITY DEFINER`, `stable`, `search_path = ''`): `my_org_ids`, `orgs_with_permission`, `has_permission`, `user_has_permission`, `user_is_owner`, `visible_user_ids`, `my_team_ids`, `my_project_ids`, `my_writable_project_ids`, `my_managed_project_ids`, `my_conversation_ids`, `my_readable_conversation_ids`, `my_moderated_conversation_ids`, `my_staff_batch_ids`, `my_supervised_user_ids`, `my_report_user_ids`, `my_document_ids`, `document_access_level`, `can_access_org_file`, `can_join_topic`.

## 5. Adding a permission

1. New migration: `insert into public.permissions (key, domain, description, is_sensitive) values (...)`.
2. Grant it to default roles in existing orgs (`insert into role_permissions select …`) and update `private.seed_default_roles` for new orgs.
3. Use it in policies via `private.orgs_with_permission('<key>')`.
4. Add the key to `src/lib/permissions/keys.ts` for UI gating.
5. Add a negative test to `supabase/tests/`.

## 6. Tested

`supabase/tests/rbac.test.sql` and `domains.test.sql` (52 cases, run with PGlite) cover: org isolation, invitations (wrong email, unconfirmed email, duplicates, token rotation, single use), escalation, last owner, removed members, private projects, viewer limits, forged organization ids, channel role escalation, message editing, expense/leave self-approval, ledger immutability, admin blindness to finance audit rows, attendance limits, certificate verification, anon lockout, document sharing and storage paths, realtime topics, job permissions, reminders de-duplication, outbox claiming/backoff and suppression.

## 7. Rules added by 20261129000200

| Area | Rule |
|---|---|
| Task and conversation files | Anyone who can see the task or conversation reads and adds files (clients included). Replacing or deleting needs the uploader, a project lead, or a conversation moderator |
| Attachments | The stored path must be inside that task's or conversation's folder; message files can only be added to your own message |
| Teams | Clients cannot join. A team shared with a project gives its members edit access |
| Roles | `save_role` runs with the caller's rights; `delete_role` refuses system roles, roles in use and roles in pending invitations |
| Attendance | Self-service check-in and check-out times are set by the database |
| Leave | Days are counted by the database (Monday to Friday, minus holidays); overlapping requests are refused |
| Reviews | Nobody reviews themselves; no assessment or rating while the self review is open |

## 8. Changes in 20261129000300

These replace earlier statements in this document.

- **Administrator** holds every permission, including finance, HR and billing, and cannot be weakened. Only an Owner can change another Owner or grant the Owner role.
- **Clients** never see staff: no names, emails, assignees, activity, role grants, direct messages, groups or channels. Staff appear to them as "{organization} team", in the app, notifications, emails and invitations. They see other clients on the same project, and whatever staff type into titles, descriptions, comments, messages and file names.

## 9. Changes in 20261129000600

Clients are view and comment only: any seat or role grant given to a client becomes "viewer", they cannot be assigned tasks, and they cannot upload task files. They still post in the project discussion, with attachments.
