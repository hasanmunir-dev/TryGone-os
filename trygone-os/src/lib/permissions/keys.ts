// Mirrors public.permissions (migration 0200). Used for UI gating only:
// every read and write is re-authorized by RLS and RPC checks in Postgres.
export const PERMISSIONS = [
  "org.manage",
  "org.billing",
  "audit.view",
  "analytics.view",
  "email.view_logs",
  "reports.run",
  "members.invite",
  "members.manage",
  "roles.manage",
  "roles.assign",
  "departments.manage",
  "teams.manage",
  "projects.create",
  "projects.view_all",
  "projects.manage_all",
  "channels.create",
  "channels.manage",
  "academy.view_all",
  "academy.manage",
  "academy.evaluate",
  "applications.review",
  "certificates.issue",
  "hr.view",
  "hr.manage",
  "attendance.manage",
  "leave.approve",
  "performance.manage",
  "finance.view",
  "finance.manage",
  "budgets.manage",
  "invoices.manage",
  "expenses.submit",
  "expenses.approve",
  "documents.manage",
  "opportunities.manage",
  "opportunities.applications",
  "api_keys.manage",
] as const;

export type Permission = (typeof PERMISSIONS)[number];

/** Anything with a `permissions` list (an organization from my_organizations()). */
export function can(subject: { permissions: readonly string[] } | null | undefined, permission: Permission) {
  return Boolean(subject?.permissions.includes(permission));
}
