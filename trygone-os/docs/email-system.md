# TryGone OS — Email system (Resend)

All application email goes through **Resend**. There are two lanes, both sending as TryGone:

| Lane | What | How |
|---|---|---|
| **A. Auth** | Signup confirmation, password reset, magic link / OTP, email change, re-authentication | Supabase Auth → **Resend SMTP** (custom SMTP in the Supabase dashboard). Templates are edited in Supabase → Authentication → Emails. |
| **B. Application** | Everything else: invitations, tasks, messaging, academy, HR, finance, documents, billing, system | **Resend API** from trusted Next.js server code, rendered from **React Email** templates in a typed registry. |

Upgrade path for lane A: Supabase's **Send Email Hook** can call a Next.js route instead of SMTP, which moves auth emails onto the same React Email templates and the same `email_logs`. Start with SMTP (simplest, required now) and switch once lane B is stable.

---

## 1. Sending identities

Use subdomains so reputation problems in one stream don't affect the others. Each one is a verified domain in Resend (SPF, DKIM, DMARC).

| Stream | From | Domain |
|---|---|---|
| Auth (lane A) | `TryGone <no-reply@auth.trygone.com>` | `auth.trygone.com` |
| Transactional/notifications (lane B) | `TryGone <notifications@notify.trygone.com>` | `notify.trygone.com` |
| Finance documents | `TryGone Finance <finance@notify.trygone.com>` | same |
| Marketing / newsletters (later, Resend Broadcasts) | `TryGone <hello@news.trygone.com>` | `news.trygone.com`, never mixed with the above |

`Reply-To` is set per template (e.g. the inviter for invitations, `info@trygone.com` otherwise). Confirm the exact addresses before go-live; these are placeholders.

---

## 2. Lane A: Supabase Auth over Resend SMTP

Dashboard → Authentication → **SMTP Settings**:

| Field | Value |
|---|---|
| Host | `smtp.resend.com` |
| Port | `465` (SSL) |
| Username | `resend` |
| Password | a Resend API key restricted to sending from `auth.trygone.com` |
| Sender | `no-reply@auth.trygone.com`, name `TryGone` |

Dashboard → Authentication → **URL Configuration**: Site URL `https://app.trygone.com`; additional redirect URLs for previews (`https://*-trygone.vercel.app/**`) and `http://localhost:3000/**`.

Templates use the SSR token-hash flow (the link hits our server, which calls `verifyOtp` and sets cookies):

```html
<a href="{{ .SiteURL }}/auth/confirm?token_hash={{ .TokenHash }}&type=email&next=/onboarding">Confirm your email</a>
```

| Template | `type` | `next` |
|---|---|---|
| Confirm signup | `email` | `/onboarding` |
| Magic link | `magiclink` → use `email` | `/` |
| Reset password | `recovery` | `/account/reset-password` |
| Change email | `email_change` | `/account` |
| Reauthentication | shows `{{ .Token }}` (OTP code) | — |

Style the auth templates with the brand palette (Forest #315B45 buttons, Ivory #F7F5EF background, Clay #C47759 accents) and plain-text-friendly copy. Raise Supabase's auth email rate limit once custom SMTP is on.

---

## 3. Lane B architecture

```mermaid
sequenceDiagram
  participant U as User action
  participant DB as Postgres
  participant OB as email_outbox
  participant NET as pg_net / pg_cron
  participant D as /api/internal/email/dispatch
  participant R as Resend
  participant W as /api/webhooks/resend

  U->>DB: insert task_assignees (RLS)
  DB->>DB: trigger notify(): in-app notification
  DB->>OB: enqueue_email(TASK_ASSIGNED) if prefs allow
  OB-->>NET: statement trigger (after commit)
  NET->>D: POST (Bearer INTERNAL_API_SECRET)
  D->>OB: claim_email_outbox(25) (SKIP LOCKED)
  D->>R: emails.send(render(template), idempotencyKey = outbox.id)
  D->>DB: insert email_logs (provider id, status=accepted)
  D->>OB: complete_email_outbox(id, ok)
  R-->>W: email.sent / delivered / bounced / complained …
  W->>DB: insert email_events (unique svix-id) + update email_logs.status
  W->>DB: bounced/complained → email_suppressions
```

Why an outbox:
- The user's request never waits on Resend (the requirement *"avoid sending emails synchronously in critical operations"*).
- Emails are created in the same transaction as the change that caused them, so there's no email for a rolled-back change.
- Retries with exponential backoff (1, 4, 9, 16 min; 5 attempts), crash recovery (stale `processing` rows are reclaimed after 10 min), and idempotency (`idempotency_key` in the outbox, Resend `idempotencyKey` = outbox id).
- `pg_net` wakes the dispatcher right after commit; a once-a-minute `pg_cron` job is the safety net and only calls the app when something is due.

**Exception: emails that carry secrets** (invitation links, anything with a token) are sent **directly** by the Server Action through `sendEmail()` and logged without variables. Secrets are never stored in `email_outbox`.

### 3.1 Files (`src/lib/resend/`)

| File | Responsibility |
|---|---|
| `client.ts` | `import "server-only"`; one `Resend` instance from `RESEND_API_KEY` |
| `email-registry.ts` | `EMAIL_TEMPLATES`: every template's metadata, Zod variable schema and React component |
| `send-email.ts` | `sendEmail(key, to, vars, opts)`: validate → check suppression/preferences → render HTML + text → `resend.emails.send` → log. Used by the dispatcher and by direct sends. |
| `email-validation.ts` | Address normalization, disposable/role-address checks, variable validation per template |
| `email-preferences.ts` | `shouldSend(userId, category, essential)` (mirrors `private.enqueue_email`); used for direct sends |
| `email-logger.ts` | Writes `email_logs` (admin client) |
| `email-events.ts` | Resend webhook verification (Svix headers) and event → status mapping |

Templates live in `src/emails/<template-key>.tsx`, built from shared layout components (`EmailLayout`, `Button`, `DetailsTable`, `Footer` with preference link). There's no email HTML in pages or business logic.

### 3.2 Registry shape

```ts
// src/lib/resend/email-registry.ts
import { z } from "zod";

export type EmailCategory =
  | "security" | "account" | "organization" | "members" | "teams" | "projects" | "tasks"
  | "messaging" | "academy" | "onboarding" | "hr" | "finance" | "documents" | "billing" | "system";

export interface EmailTemplateDefinition<S extends z.ZodTypeAny> {
  key: string;
  category: EmailCategory;
  essential: boolean;                 // true = ignores optional preferences (security, invitations, receipts)
  from: "notifications" | "finance" | "auth";
  subject: (v: z.infer<S>) => string;
  preview: (v: z.infer<S>) => string;
  variables: S;                       // required + optional variables, validated before render
  component: (v: z.infer<S>) => React.ReactElement;
  text: (v: z.infer<S>) => string;    // plain-text fallback
  replyTo?: (v: z.infer<S>) => string | undefined;
}

export const EMAIL_TEMPLATES = {
  TASK_ASSIGNED: defineTemplate({
    key: "TASK_ASSIGNED",
    category: "tasks",
    essential: false,
    from: "notifications",
    variables: z.object({
      title: z.string(), link: z.string(), organization_name: z.string(),
      project_name: z.string(), due_at: z.string().nullable().optional(),
      priority: z.string().optional(), actor_name: z.string().nullable().optional(),
    }),
    subject: (v) => `You were assigned ${v.title}`,
    preview: (v) => `${v.actor_name ?? "Someone"} assigned you a task in ${v.project_name}`,
    component: TaskAssignedEmail,
    text: (v) => `${v.actor_name ?? "Someone"} assigned you ${v.title}.\nOpen: ${APP_URL}${v.link}`,
  }),
  // …
} as const;
```

Adding an email type: create `src/emails/<key>.tsx`, add a registry entry, and either call `sendEmail()` from a Server Action or `private.notify(..., '<KEY>', ...)` from a trigger. The dispatcher refuses unknown keys and fails the outbox row with `unknown template`.

### 3.3 Template catalog

**Emitted by the database** (trigger → `email_outbox`; keys must match the registry):

| Key | Category | Trigger |
|---|---|---|
| `TASK_ASSIGNED` | tasks | `task_assignees` insert |
| `TASK_COMMENT_MENTION` | tasks | `task_comments` insert with mentions |
| `TASK_DUE_REMINDER` | tasks | cron: due within 24 h |
| `TASK_OVERDUE` | tasks | cron: past due (once) |
| `TODO_REMINDER` | tasks | cron: `todo_reminders.remind_at` |
| `MILESTONE_REMINDER` | projects | cron: 3 days before `due_date` |
| `MESSAGE_MENTION` | messaging | `messages` insert with mentions (respects per-conversation `notify = none`) |
| `APPLICATION_RECEIVED` / `_ACCEPTED` / `_REJECTED` | academy (essential) | `applications` insert / status change |
| `PROGRAM_ENROLLMENT` | academy | `enrollments` insert |
| `BATCH_ALLOCATION` | academy | `enrollments.batch_id` set |
| `MENTOR_ASSIGNMENT` | academy | `enrollments.mentor_user_id` set |
| `TRAINER_ASSIGNMENT` | academy | `batch_staff` insert |
| `ASSIGNMENT_DEADLINE` | academy | cron: due within 24 h, not submitted |
| `EVALUATION_RESULT` | academy | `evaluations.status → published` |
| `CERTIFICATE_ISSUED` | academy | `certificates` insert |
| `LEAVE_REQUEST` | hr | `leave_requests` insert → each approver |
| `LEAVE_APPROVED` / `LEAVE_REJECTED` | hr | decision |
| `EXPENSE_APPROVAL_REQUIRED` | finance | expense submitted → each approver |
| `EXPENSE_APPROVED` / `EXPENSE_REJECTED` | finance | decision |
| `PAYMENT_RECORDED` | finance | expense reimbursed |
| `BUDGET_ALERT` | finance | approved spend crosses the budget threshold (once) |
| `DOCUMENT_SHARED` | documents | `document_permissions` insert |
| `DOCUMENT_EXPIRY_REMINDER` | documents | cron: expires within 14 days |

**Sent by Server Actions** (Phase 2+, same registry):

| Key | Essential | Notes |
|---|---|---|
| `ORGANIZATION_INVITATION` | yes | Direct send; contains the token URL; never queued |
| `ORGANIZATION_CREATED`, `WELCOME`, `ONBOARDING_WELCOME`, `ONBOARDING_REMINDER` | yes / no | |
| `ROLE_CHANGED`, `MEMBER_REMOVED`, `MEMBERSHIP_SUSPENDED` | yes | |
| `TEAM_ADDED`, `TEAM_ANNOUNCEMENT` | no | |
| `PROJECT_ASSIGNED`, `PROJECT_UPDATED`, `PROJECT_COMPLETED` | no | |
| `CONVERSATION_DIGEST`, `DAILY_DIGEST` | no | built by a digest job from unread notifications |
| `HR_ANNOUNCEMENT`, `ATTENDANCE_NOTICE`, `EMPLOYEE_ONBOARDING` | no / yes | |
| `INVOICE_ISSUED` | yes | to the customer; PDF link |
| `SUBSCRIPTION_*`, `USAGE_THRESHOLD`, `BILLING_RECEIPT` | yes | from the billing webhook |
| `SECURITY_ALERT`, `MAINTENANCE_NOTICE`, `SYSTEM_NOTICE` | yes | |

---

## 4. Invitations (branded links)

URL: `https://app.trygone.com/invitations/accept?token=<43-char base64url>`

```mermaid
sequenceDiagram
  participant A as Admin (Server Action)
  participant DB as Postgres
  participant R as Resend
  participant I as Invitee
  participant P as /invitations/accept
  participant SA as Server Action (accept)

  A->>DB: rpc create_invitation(org, email, role_ids, kind, team)
  Note over DB: checks members.invite, no escalation, no duplicate,<br/>rate limit; stores sha256(token) only
  DB-->>A: { invitation_id, token, expires_at }
  A->>R: sendEmail(ORGANIZATION_INVITATION, url with token)  (direct, logged without vars)
  I->>P: opens link
  P->>DB: rpc get_invitation(token)  (works signed out)
  alt invitee has no account
    P->>SA: name + password (email fixed to invitation)
    SA->>DB: get_invitation(token) again (pending, not expired, has_account = false)
    SA->>SA: auth.admin.createUser({ email, password, email_confirm: true })
    SA->>SA: signInWithPassword → session cookies
  else invitee has an account
    P->>I: sign in (password / OTP) with returnTo = this page
  end
  SA->>DB: rpc accept_invitation(token)
  Note over DB: confirmed email must equal invited email;<br/>creates/reactivates membership, roles, person profile,<br/>team seat; marks accepted; deletes token hash
  SA-->>I: redirect /onboarding?org=slug
```

- **Proof of email:** for new users, the token was delivered to that inbox, so possessing it is the same proof a magic link gives. That's why the account is created already confirmed. Existing users must sign in normally, so a forwarded link can't take over an existing account.
- **Cases handled:** new user, existing user, expired (`status: expired` preview, "ask for a new invite"), revoked, already accepted, duplicate (only one pending per org+email; resend instead), resend (`resend_invitation` rotates the token, so old links die), wrong account signed in (clear message plus "switch account"), suspended membership (refused).
- **Why not `inviteUserByEmail`:** it sends through Supabase's mailer and the Supabase-hosted link, not our branded URL and template. `auth.admin.generateLink` isn't needed with the flow above. Re-check the current Supabase Auth admin API docs when implementing.

---

## 5. Webhooks and tracking

Endpoint `POST /api/webhooks/resend`:
1. Verify the Svix signature (`svix-id`, `svix-timestamp`, `svix-signature`) with `RESEND_WEBHOOK_SECRET`; reject if older than 5 min.
2. `insert into email_events (provider_event_id = svix-id, …) on conflict do nothing`. If nothing was inserted, return 200 (duplicate delivery).
3. Map the event to `email_logs.status`, only moving forward (`accepted → sent → delivered`; terminal: `bounced`, `complained`, `failed`; `delivery_delayed` is informational).
4. Hard bounce or complaint → `email_suppressions` (future optional mail to that address is skipped; essential mail is still attempted only if the address changes).

Statuses are honest: `accepted` means Resend accepted the API call, `sent` means Resend handed it to the recipient's server, `delivered` means the recipient server accepted it. None of them means "read" or "in the inbox".

**Admin email dashboard** (`/o/[org]/settings/email`, permission `email.view_logs`): TanStack Table over `email_logs` with filters (status, template, category, date range), search by recipient, detail drawer with `email_events` history, provider message id and failure reason. It reads `email_logs` only; outbox variables are never exposed to clients.

---

## 6. Preferences

`/account/notifications`:
- Per category (tasks, projects, messaging, academy, HR, finance, documents, …): **In-app** and **Email** toggles → `notification_preferences`.
- Digest frequency (off / daily / weekly) and "pause optional emails" → `notification_settings`.
- **Not configurable:** security, account, invitations, receipts, application decisions (`is_essential = true`).
- Every optional email's footer links to this page. Marketing (lane C, later) has its own unsubscribe and never uses these tables.

---

## 7. Operational checklist

- [ ] Verify `auth.trygone.com` and `notify.trygone.com` in Resend (SPF, DKIM, DMARC `p=quarantine` once stable)
- [ ] Two Resend API keys: SMTP (auth domain only) and API (notify domain only), both "sending access"
- [ ] Supabase SMTP configured; auth templates updated; URL configuration set
- [ ] Resend webhook → `https://app.trygone.com/api/webhooks/resend`, events: sent, delivered, delivery_delayed, bounced, complained, failed
- [ ] Vault secrets `app_url`, `internal_api_secret` (see `supabase/README.md`)
- [ ] Send a test of every template to a seed inbox before enabling each module

## Organization invitations

Sent directly by the server (the link holds a secret token, so it never goes through the outbox). `ORGANIZATION_INVITATION` in the email registry. Account confirmation and sign-in links for invitees are also sent by the app through Resend, so invitations work before Supabase SMTP is configured.

### Using a template hosted in Resend

1. Resend dashboard → Templates → create a template and paste `resend-templates/organization-invitation.html`.
2. Declare these text variables: `ORGANIZATION_NAME`, `INVITER_NAME`, `ROLE_NAME`, `INVITE_URL`, `EXPIRES_ON`, `PERSONAL_MESSAGE`. The placeholder syntax is `{{{NAME}}}`. `INVITE_URL` is the invitation link.
3. **Publish** the template, then set `RESEND_INVITATION_TEMPLATE_ID` to its id and restart or redeploy.

The app supplies the sender, subject and reply-to, and HTML-escapes the text values. Leave the variable empty to use the built-in React Email version (`src/emails/organization-invitation.tsx`).

## Account emails and queued email

- Password reset, sign-in codes and invitee confirmation are sent **by the app** through Resend (`ACCOUNT_ACCESS` template, `src/lib/auth/account-emails.ts`), so Supabase SMTP isn't needed. At most 4 per address in 10 minutes. Only addresses that already have an account get reset links and codes.
- Queued notification email is sent right after the action that queued it. Reminders (task due, overdue) still need the database scheduler: `pg_cron`, `pg_net` and the Vault secrets `app_url` and `internal_api_secret`, with a public `app_url`.
