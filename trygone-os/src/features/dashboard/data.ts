import "server-only";
import { cache } from "react";
import type { MyOrganization } from "@/lib/auth/dal";
import { createClient } from "@/lib/supabase/server";
import { getNames } from "@/features/members/directory";
import { dateIn, safeTimeZone } from "@/features/hr/dates";
import { getHolidays, getLeaveBalances } from "@/features/hr/queries";
import { getUnread } from "@/features/messages/queries";

// Everything the dashboards count. All reads use the signed-in user's client, so
// row policies decide what each number covers. Each loader runs at most once per
// request, however many cards use it.

function must<T>(result: { data: T; error: { message: string } | null }): NonNullable<T> {
  if (result.error) throw new Error(result.error.message);
  return result.data as NonNullable<T>;
}
const total = (result: { count: number | null; error: { message: string } | null }) => {
  if (result.error) throw new Error(result.error.message);
  return result.count ?? 0;
};

export type Scope = { org: MyOrganization; userId: string };

const DAY = 86_400_000;

export const getToday = cache(async (orgId: string) => {
  const supabase = await createClient();
  const { data } = await supabase.from("organization_settings").select("timezone").eq("organization_id", orgId).maybeSingle();
  const timeZone = safeTimeZone(data?.timezone);
  const today = dateIn(timeZone);
  const now = Date.now();
  return { today, timeZone, now, weekAgo: now - 7 * DAY, monthAgo: now - 30 * DAY, soon: now + 7 * DAY };
});

export type DashTask = {
  id: string;
  title: string;
  key: string;
  href: string;
  projectId: string;
  due: number | null;
  done: number | null;
  inReview: boolean;
  sprintId: string | null;
  isSubtask: boolean;
  assigneeIds: string[];
};

/** Tasks in the projects this person can see. */
export const getTasks = cache(async (orgId: string, orgSlug: string): Promise<DashTask[]> => {
  const supabase = await createClient();
  const page = async (from: number) =>
    must(
      await supabase
        .from("tasks")
        .select(
          "id, number, title, due_at, completed_at, parent_id, sprint_id, project_id, projects!inner(key, deleted_at), task_statuses(name, category), task_assignees(user_id)",
        )
        .eq("organization_id", orgId)
        .is("deleted_at", null)
        .is("projects.deleted_at", null)
        .order("id")
        .range(from, from + 999),
    );
  const rows = await page(0);
  for (let from = 1000; rows.length === from && from < 5000; from += 1000) rows.push(...(await page(from)));
  return rows
    .filter((t) => t.task_statuses?.category !== "cancelled")
    .map((t) => ({
      id: t.id,
      title: t.title,
      key: `${t.projects.key}-${t.number}`,
      href: `/o/${orgSlug}/projects/${t.projects.key}/tasks/${t.number}`,
      projectId: t.project_id,
      due: t.due_at ? Date.parse(t.due_at) : null,
      done: t.completed_at ? Date.parse(t.completed_at) : null,
      inReview: !t.completed_at && /review/i.test(t.task_statuses?.name ?? ""),
      sprintId: t.sprint_id,
      isSubtask: Boolean(t.parent_id),
      assigneeIds: t.task_assignees.map((a) => a.user_id),
    }));
});

export const getActiveSprints = cache(async (orgId: string) => {
  const supabase = await createClient();
  return must(
    await supabase
      .from("sprints")
      .select("id, name, ends_on, projects(key, name)")
      .eq("organization_id", orgId)
      .eq("status", "active")
      .order("ends_on"),
  );
});

export const getMembers = cache(async (orgId: string) => {
  const supabase = await createClient();
  const rows = must(
    await supabase
      .from("organization_memberships")
      .select("user_id, joined_at, membership_roles(roles(name, is_external))")
      .eq("organization_id", orgId)
      .eq("status", "active")
      .order("joined_at", { ascending: false }),
  );
  return rows.map((m) => {
    const roles = m.membership_roles.map((r) => r.roles).filter((r) => r !== null);
    return {
      userId: m.user_id,
      joinedAt: m.joined_at,
      roles: roles.map((r) => r.name).join(", "),
      isClient: !roles.some((r) => !r.is_external),
    };
  });
});

export const getPendingInvitations = cache(async (orgId: string) => {
  const supabase = await createClient();
  return must(
    await supabase
      .from("organization_invitations")
      .select("id, email, expires_at")
      .eq("organization_id", orgId)
      .eq("status", "pending")
      .gt("expires_at", new Date().toISOString())
      .order("created_at", { ascending: false }),
  );
});

export const getTeamsOverview = cache(async (orgId: string, userId: string) => {
  const supabase = await createClient();
  const rows = must(
    await supabase.from("teams").select("id, name, team_members(user_id, role)").eq("organization_id", orgId).order("name"),
  );
  const mine = rows.filter((t) => t.team_members.some((m) => m.user_id === userId));
  const people = [...new Set(mine.flatMap((t) => t.team_members.map((m) => m.user_id)))].filter((id) => id !== userId);
  return { all: rows, mine, people };
});

export const countDepartments = cache(async (orgId: string) => {
  const supabase = await createClient();
  return total(await supabase.from("departments").select("id", { count: "exact", head: true }).eq("organization_id", orgId));
});

// ── HR ──────────────────────────────────────────────────────────────────

export const countEmployees = cache(async (orgId: string) => {
  const supabase = await createClient();
  return total(
    await supabase.from("employee_profiles").select("user_id", { count: "exact", head: true }).eq("organization_id", orgId),
  );
});

export const getPresentToday = cache(async (orgId: string) => {
  const [supabase, { today }] = await Promise.all([createClient(), getToday(orgId)]);
  return total(
    await supabase
      .from("attendance")
      .select("id", { count: "exact", head: true })
      .eq("organization_id", orgId)
      .eq("work_date", today)
      .in("status", ["present", "remote", "half_day"]),
  );
});

export const getLeave = cache(async (orgId: string) => {
  const [supabase, { today }] = await Promise.all([createClient(), getToday(orgId)]);
  const [pending, away] = await Promise.all([
    supabase
      .from("leave_requests")
      .select("id, user_id, starts_on, ends_on, days")
      .eq("organization_id", orgId)
      .eq("status", "pending")
      .order("starts_on"),
    supabase
      .from("leave_requests")
      .select("id, user_id, starts_on, ends_on")
      .eq("organization_id", orgId)
      .eq("status", "approved")
      .lte("starts_on", today)
      .gte("ends_on", today),
  ]);
  const rows = [...must(pending), ...must(away)];
  const names = await getNames(rows.map((r) => r.user_id));
  const named = <T extends { user_id: string }>(list: T[]) =>
    list.map((r) => ({ ...r, name: names.get(r.user_id) ?? "Former member" }));
  return { pending: named(must(pending)), away: named(must(away)) };
});

export const getOpenReviews = cache(async (orgId: string) => {
  const supabase = await createClient();
  const rows = must(
    await supabase
      .from("performance_reviews")
      .select("id, reviewee_id, cycle, status")
      .eq("organization_id", orgId)
      .in("status", ["draft", "self_review", "manager_review"]),
  );
  const names = await getNames(rows.map((r) => r.reviewee_id));
  return rows.map((r) => ({ ...r, name: names.get(r.reviewee_id) ?? "Former member" }));
});

export const getUpcomingHolidays = cache(async (orgId: string) => {
  const { today } = await getToday(orgId);
  return getHolidays(orgId, today);
});

export const getMyLeaveLeft = cache(async (orgId: string, userId: string) => {
  const { today } = await getToday(orgId);
  const balances = await getLeaveBalances(orgId, userId, Number(today.slice(0, 4)));
  const limited = balances.filter((b) => b.allowance !== null);
  const annual = limited.find((b) => /annual/i.test(b.name)) ?? limited[0];
  return annual ? { name: annual.name, left: Number(annual.allowance) - annual.used, pending: annual.pending } : null;
});

export const getMyDaysThisMonth = cache(async (orgId: string, userId: string) => {
  const [supabase, { today }] = await Promise.all([createClient(), getToday(orgId)]);
  return total(
    await supabase
      .from("attendance")
      .select("id", { count: "exact", head: true })
      .eq("organization_id", orgId)
      .eq("user_id", userId)
      .gte("work_date", `${today.slice(0, 7)}-01`)
      .in("status", ["present", "remote", "half_day"]),
  );
});

export const getUnreadMessages = cache(async (orgId: string) => {
  const rows = await getUnread(orgId);
  return rows.reduce((sum, r) => sum + r.unread, 0);
});

// ── Finance ─────────────────────────────────────────────────────────────

export const getFinance = cache(async (orgId: string) => {
  const [supabase, { today }] = await Promise.all([createClient(), getToday(orgId)]);
  const [expenses, invoices, budgets] = await Promise.all([
    supabase.from("expenses").select("id, title, amount, currency, status, expense_date").eq("organization_id", orgId),
    supabase.from("invoices").select("id, total, amount_paid, due_date, status").eq("organization_id", orgId),
    supabase.from("budgets").select("id", { count: "exact", head: true }).eq("organization_id", orgId).eq("status", "active"),
  ]);
  const claims = must(expenses);
  const unpaid = must(invoices).filter((i) => i.status === "issued" || i.status === "partially_paid");
  return {
    awaiting: claims.filter((e) => e.status === "submitted"),
    approvedThisMonth: claims.filter(
      (e) => (e.status === "approved" || e.status === "reimbursed") && e.expense_date.startsWith(today.slice(0, 7)),
    ).length,
    unpaidInvoices: unpaid.length,
    overdueInvoices: unpaid.filter((i) => i.due_date && i.due_date < today).length,
    activeBudgets: total(budgets),
  };
});
