import "server-only";
import { cache } from "react";
import { getCurrentUser, getInternalOrganization, type MyOrganization } from "@/lib/auth/dal";
import { fetchPage } from "@/lib/list-params";
import { can } from "@/lib/permissions/keys";
import { createClient } from "@/lib/supabase/server";
import { dateIn, safeTimeZone } from "./dates";

// All reads use the signed-in user's client: employees see their own records,
// managers their reports, HR everyone (enforced by row policies).

function must<T>(result: { data: T; error: { message: string } | null }): T {
  if (result.error) throw new Error(result.error.message);
  return result.data;
}

/** Who is asking, the organization's day, and what they may do in HR. */
export const getHrContext = cache(async (orgSlug: string) => {
  const org = await getInternalOrganization(orgSlug);
  const [user, supabase] = await Promise.all([getCurrentUser(), createClient()]);
  const [settings, reports] = await Promise.all([
    supabase.from("organization_settings").select("timezone").eq("organization_id", org.id).maybeSingle(),
    supabase.from("employee_profiles").select("user_id").eq("organization_id", org.id).eq("manager_user_id", user.id),
  ]);
  const timeZone = safeTimeZone(settings.data?.timezone);
  const reportIds = (reports.data ?? []).map((r) => r.user_id);
  return { org, user, timeZone, today: dateIn(timeZone), reportIds, ...hrAbilities(org, reportIds.length > 0) };
});

function hrAbilities(org: MyOrganization, hasReports: boolean) {
  return {
    canViewTeamAttendance: can(org, "hr.view") || can(org, "attendance.manage") || hasReports,
    canViewEmployees: can(org, "hr.view") || can(org, "hr.manage") || can(org, "members.manage"),
    canManageHr: can(org, "hr.manage"),
  };
}

export async function getAttendance(orgId: string, date: string) {
  const supabase = await createClient();
  return (
    must(
      await supabase
        .from("attendance")
        .select("id, user_id, work_date, check_in_at, check_out_at, status, source, note")
        .eq("organization_id", orgId)
        .eq("work_date", date),
    ) ?? []
  );
}

export async function getMyAttendance(orgId: string, userId: string) {
  const supabase = await createClient();
  return (
    must(
      await supabase
        .from("attendance")
        .select("id, work_date, check_in_at, check_out_at, status, source, note")
        .eq("organization_id", orgId)
        .eq("user_id", userId)
        .order("work_date", { ascending: false })
        .limit(14),
    ) ?? []
  );
}

export async function getLeaveTypes(orgId: string) {
  const supabase = await createClient();
  return (
    must(
      await supabase
        .from("leave_types")
        .select("id, name, code, is_paid, annual_allowance_days, color, archived_at")
        .eq("organization_id", orgId)
        .order("name"),
    ) ?? []
  );
}

/** One page of leave requests, newest first. */
export async function getLeaveRequestPage(
  orgId: string,
  filter: { userId?: string; typeId?: string; statuses?: string[] },
  page: number,
  pageSize?: number,
) {
  const supabase = await createClient();
  return fetchPage(
    (from, to) => {
      let query = supabase
        .from("leave_requests")
        .select("id, user_id, leave_type_id, starts_on, ends_on, days, half_day, reason, status, decision_note, created_at", {
          count: "exact",
        })
        .eq("organization_id", orgId)
        .order("starts_on", { ascending: false })
        .order("id");
      if (filter.userId) query = query.eq("user_id", filter.userId);
      if (filter.typeId) query = query.eq("leave_type_id", filter.typeId);
      if (filter.statuses) query = query.in("status", filter.statuses);
      return query.range(from, to);
    },
    page,
    pageSize,
  );
}

/** One page of someone's attendance, newest first. */
export async function getAttendancePage(orgId: string, userId: string, page: number, pageSize?: number) {
  const supabase = await createClient();
  return fetchPage(
    (from, to) =>
      supabase
        .from("attendance")
        .select("id, work_date, check_in_at, check_out_at, status", { count: "exact" })
        .eq("organization_id", orgId)
        .eq("user_id", userId)
        .order("work_date", { ascending: false })
        .order("id")
        .range(from, to),
    page,
    pageSize,
  );
}

/** Per leave type: allowance for the year, days used and days awaiting a decision. */
export async function getLeaveBalances(orgId: string, userId: string, year: number) {
  const supabase = await createClient();
  const [types, balances, requests] = await Promise.all([
    getLeaveTypes(orgId),
    supabase
      .from("leave_balances")
      .select("leave_type_id, allocated_days, carried_over")
      .eq("organization_id", orgId)
      .eq("user_id", userId)
      .eq("year", year),
    supabase
      .from("leave_requests")
      .select("leave_type_id, days, status")
      .eq("organization_id", orgId)
      .eq("user_id", userId)
      .gte("starts_on", `${year}-01-01`)
      .lte("starts_on", `${year}-12-31`)
      .in("status", ["approved", "pending"]),
  ]);
  const rows = must(requests) ?? [];
  const custom = new Map((must(balances) ?? []).map((b) => [b.leave_type_id, b]));

  return types
    .filter((t) => !t.archived_at)
    .map((t) => {
      const own = custom.get(t.id);
      const allowance = own
        ? Number(own.allocated_days) + Number(own.carried_over)
        : t.annual_allowance_days === null
          ? null
          : Number(t.annual_allowance_days);
      const sum = (status: string) =>
        rows.filter((r) => r.leave_type_id === t.id && r.status === status).reduce((n, r) => n + Number(r.days), 0);
      return { id: t.id, name: t.name, color: t.color, allowance, used: sum("approved"), pending: sum("pending") };
    });
}

export async function getHolidays(orgId: string, from: string) {
  const supabase = await createClient();
  return (
    must(
      await supabase
        .from("holidays")
        .select("id, holiday_date, name")
        .eq("organization_id", orgId)
        .gte("holiday_date", from)
        .order("holiday_date"),
    ) ?? []
  );
}

export async function getEmployeeProfiles(orgId: string) {
  const supabase = await createClient();
  return (
    must(
      await supabase
        .from("employee_profiles")
        .select(
          "user_id, job_title, department_id, manager_user_id, employment_type, work_location, start_date, end_date",
        )
        .eq("organization_id", orgId),
    ) ?? []
  );
}

export async function getEmploymentRecords(orgId: string, userId: string) {
  const supabase = await createClient();
  return (
    must(
      await supabase
        .from("employment_records")
        .select("id, effective_date, kind, job_title, salary_amount, salary_currency, salary_period, notes")
        .eq("organization_id", orgId)
        .eq("user_id", userId)
        .order("effective_date", { ascending: false }),
    ) ?? []
  );
}

export async function getReviews(orgId: string) {
  const supabase = await createClient();
  return (
    must(
      await supabase
        .from("performance_reviews")
        .select("id, reviewee_id, reviewer_id, cycle, status, rating, self_assessment, manager_assessment")
        .eq("organization_id", orgId)
        .order("created_at", { ascending: false }),
    ) ?? []
  );
}
