"use server";

import { sendQueuedEmailsSoon } from "@/lib/resend/dispatch";
import { z } from "zod";
import { getUserId, requirePermission, type MyOrganization } from "@/lib/auth/dal";
import { ActionError, dbError, runAction } from "@/lib/action";
import type { ActionResult } from "@/lib/action-result";
import type { FormValues } from "@/lib/form-values";
import { createClient } from "@/lib/supabase/server";
import type { Database } from "@/types/database.types";
import { dateIn, safeTimeZone, zonedToUtc } from "./dates";
import { ATTENDANCE_STATUSES, EMPLOYMENT_TYPES, RECORD_KINDS, REVIEW_STATUSES, SALARY_PERIODS } from "./meta";

// Row policies and database triggers are the authorization: leave days are
// counted, attendance times stamped and review steps checked in Postgres.

const uuid = z.uuid();
const date = z.iso.date("Choose a date.");
const optionalDate = z.union([z.literal(""), date]);
const optionalUuid = z.union([z.literal(""), uuid]);
const text = (max: number) => z.string().trim().max(max);
const amount = z.union([z.literal(""), z.coerce.number().min(0).max(1_000_000_000)]);
const NOT_ALLOWED = "You don't have permission to do that.";

const keys = <T extends string>(record: Record<T, string>) => Object.keys(record) as [T, ...T[]];

async function me() {
  const user = await getUserId();
  if (!user) throw new ActionError("Sign in again.");
  return user.id;
}

/** HR records hang off a membership, so a super admin who isn't a member has none. */
async function member(orgSlug: string): Promise<MyOrganization> {
  const org = await requirePermission(orgSlug, null);
  if (org.isExternal || !org.membershipId) throw new ActionError("Only members of the organization can do this.");
  return org;
}

async function today(orgId: string) {
  const supabase = await createClient();
  const { data } = await supabase.from("organization_settings").select("timezone").eq("organization_id", orgId).maybeSingle();
  const timeZone = safeTimeZone(data?.timezone);
  return { timeZone, date: dateIn(timeZone) };
}

// ---------------------------------------------------------------------------
// Attendance
// ---------------------------------------------------------------------------
export async function checkIn(ctx: { orgSlug: string; remote: boolean }): Promise<ActionResult> {
  return runAction(async () => {
    const org = await member(ctx.orgSlug);
    const [userId, day, supabase] = await Promise.all([me(), today(org.id), createClient()]);
    const { error } = await supabase.from("attendance").insert({
      organization_id: org.id,
      user_id: userId,
      work_date: day.date,
      status: ctx.remote ? "remote" : "present",
      check_in_at: new Date().toISOString(),
    });
    if (error) throw dbError(error, "You've already checked in today.");
    return { ok: true, message: "Checked in." };
  });
}

export async function checkOut(ctx: { orgSlug: string; attendanceId: string }): Promise<ActionResult> {
  return runAction(async () => {
    await member(ctx.orgSlug);
    const [userId, supabase] = await Promise.all([me(), createClient()]);
    const { data: rows, error } = await supabase
      .from("attendance")
      .update({ check_out_at: new Date().toISOString() })
      .eq("id", uuid.parse(ctx.attendanceId))
      .eq("user_id", userId)
      .select("id");
    if (error) throw dbError(error);
    if (!rows.length) throw new ActionError(NOT_ALLOWED);
    return { ok: true, message: "Checked out." };
  });
}

/** HR correction of anyone's day. */
export async function correctAttendance(
  ctx: { orgSlug: string; userId: string; date: string },
  values: FormValues,
): Promise<ActionResult> {
  return runAction(async () => {
    const data = z
      .object({
        status: z.enum(keys(ATTENDANCE_STATUSES)),
        checkIn: z.union([z.literal(""), z.string().regex(/^\d{2}:\d{2}$/)]),
        checkOut: z.union([z.literal(""), z.string().regex(/^\d{2}:\d{2}$/)]),
        note: text(500),
      })
      .parse(values);
    const org = await requirePermission(ctx.orgSlug, "attendance.manage");
    const day = date.parse(ctx.date);
    const [{ timeZone }, supabase] = await Promise.all([today(org.id), createClient()]);
    if (data.checkIn && data.checkOut && data.checkOut < data.checkIn) {
      throw new ActionError("Check-out is before check-in.");
    }
    const { error } = await supabase.from("attendance").upsert(
      {
        organization_id: org.id,
        user_id: uuid.parse(ctx.userId),
        work_date: day,
        status: data.status,
        source: "manual",
        note: data.note || null,
        check_in_at: data.checkIn ? zonedToUtc(timeZone, day, data.checkIn) : null,
        check_out_at: data.checkOut ? zonedToUtc(timeZone, day, data.checkOut) : null,
      },
      { onConflict: "organization_id,user_id,work_date" },
    );
    if (error) throw dbError(error);
    return { ok: true, message: "Attendance saved." };
  });
}

// ---------------------------------------------------------------------------
// Leave
// ---------------------------------------------------------------------------
export async function requestLeave(ctx: { orgSlug: string }, values: FormValues): Promise<ActionResult> {
  return runAction(async () => {
    const data = z
      .object({ leaveTypeId: uuid, startsOn: date, endsOn: optionalDate, halfDay: z.string(), reason: text(1000) })
      .parse(values);
    const org = await member(ctx.orgSlug);
    const [userId, supabase] = await Promise.all([me(), createClient()]);
    const halfDay = data.halfDay === "on";
    const { error } = await supabase.from("leave_requests").insert({
      organization_id: org.id,
      user_id: userId,
      leave_type_id: data.leaveTypeId,
      starts_on: data.startsOn,
      ends_on: halfDay ? data.startsOn : data.endsOn || data.startsOn,
      half_day: halfDay,
      days: 1, // counted by the database
      reason: data.reason || null,
    });
    if (error) throw dbError(error);
    sendQueuedEmailsSoon();
    return { ok: true, message: "Leave requested." };
  });
}

export async function cancelLeave(ctx: { requestId: string }): Promise<ActionResult> {
  return runAction(async () => {
    const [userId, supabase] = await Promise.all([me(), createClient()]);
    const { data: rows, error } = await supabase
      .from("leave_requests")
      .update({ status: "cancelled" })
      .eq("id", uuid.parse(ctx.requestId))
      .eq("user_id", userId)
      .select("id");
    if (error) throw dbError(error);
    if (!rows.length) throw new ActionError(NOT_ALLOWED);
    return { ok: true, message: "Request cancelled." };
  });
}

export async function decideLeave(
  ctx: { requestId: string; approve: boolean },
  values: FormValues,
): Promise<ActionResult> {
  return runAction(async () => {
    const { note } = z.object({ note: text(500) }).parse(values);
    const supabase = await createClient();
    const { error } = await supabase.rpc("decide_leave_request", {
      p_request_id: uuid.parse(ctx.requestId),
      p_approve: Boolean(ctx.approve),
      p_note: note || undefined,
    });
    if (error) throw dbError(error);
    sendQueuedEmailsSoon();
    return { ok: true, message: ctx.approve ? "Leave approved." : "Leave declined." };
  });
}

// ---------------------------------------------------------------------------
// HR settings
// ---------------------------------------------------------------------------
export async function saveLeaveType(
  ctx: { orgSlug: string; leaveTypeId?: string },
  values: FormValues,
): Promise<ActionResult> {
  return runAction(async () => {
    const data = z
      .object({ name: z.string().trim().min(2, "Name the leave type.").max(60), allowance: amount, isPaid: z.string() })
      .parse(values);
    const org = await requirePermission(ctx.orgSlug, "hr.manage");
    const supabase = await createClient();
    const row = {
      name: data.name,
      annual_allowance_days: data.allowance === "" ? null : data.allowance,
      is_paid: data.isPaid === "on",
    };
    if (ctx.leaveTypeId) {
      const { data: rows, error } = await supabase
        .from("leave_types")
        .update(row)
        .eq("id", uuid.parse(ctx.leaveTypeId))
        .eq("organization_id", org.id)
        .select("id");
      if (error) throw dbError(error);
      if (!rows.length) throw new ActionError(NOT_ALLOWED);
    } else {
      const code = data.name.toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_+|_+$/g, "").slice(0, 30);
      if (code.length < 2) throw new ActionError("Use letters or numbers in the name.");
      const { error } = await supabase.from("leave_types").insert({ ...row, organization_id: org.id, code });
      if (error) throw dbError(error, "A leave type with that name already exists.");
    }
    return { ok: true, message: "Leave type saved." };
  });
}

export async function setLeaveTypeArchived(ctx: {
  orgSlug: string;
  leaveTypeId: string;
  archived: boolean;
}): Promise<ActionResult> {
  return runAction(async () => {
    const org = await requirePermission(ctx.orgSlug, "hr.manage");
    const supabase = await createClient();
    const { data: rows, error } = await supabase
      .from("leave_types")
      .update({ archived_at: ctx.archived ? new Date().toISOString() : null })
      .eq("id", uuid.parse(ctx.leaveTypeId))
      .eq("organization_id", org.id)
      .select("id");
    if (error) throw dbError(error);
    if (!rows.length) throw new ActionError(NOT_ALLOWED);
    return { ok: true, message: ctx.archived ? "Leave type archived." : "Leave type restored." };
  });
}

export async function addHoliday(ctx: { orgSlug: string }, values: FormValues): Promise<ActionResult> {
  return runAction(async () => {
    const data = z.object({ date, name: z.string().trim().min(2, "Name the holiday.").max(80) }).parse(values);
    const org = await requirePermission(ctx.orgSlug, "hr.manage");
    const supabase = await createClient();
    const { error } = await supabase
      .from("holidays")
      .insert({ organization_id: org.id, holiday_date: data.date, name: data.name });
    if (error) throw dbError(error, "There's already a holiday on that date.");
    return { ok: true, message: "Holiday added." };
  });
}

export async function deleteHoliday(ctx: { orgSlug: string; holidayId: string }): Promise<ActionResult> {
  return runAction(async () => {
    const org = await requirePermission(ctx.orgSlug, "hr.manage");
    const supabase = await createClient();
    const { data: rows, error } = await supabase
      .from("holidays")
      .delete()
      .eq("id", uuid.parse(ctx.holidayId))
      .eq("organization_id", org.id)
      .select("id");
    if (error) throw dbError(error);
    if (!rows.length) throw new ActionError(NOT_ALLOWED);
    return { ok: true, message: "Holiday removed." };
  });
}

export async function setLeaveAllocation(ctx: { orgSlug: string }, values: FormValues): Promise<ActionResult> {
  return runAction(async () => {
    const data = z
      .object({
        userId: uuid,
        leaveTypeId: uuid,
        year: z.coerce.number().int().min(2000).max(2100),
        allocated: z.coerce.number().min(0).max(366),
        carried: z.coerce.number().min(0).max(366),
      })
      .parse(values);
    const org = await requirePermission(ctx.orgSlug, "hr.manage");
    const supabase = await createClient();
    const { error } = await supabase.from("leave_balances").upsert(
      {
        organization_id: org.id,
        user_id: data.userId,
        leave_type_id: data.leaveTypeId,
        year: data.year,
        allocated_days: data.allocated,
        carried_over: data.carried,
      },
      { onConflict: "organization_id,user_id,leave_type_id,year" },
    );
    if (error) throw dbError(error);
    return { ok: true, message: "Allocation saved." };
  });
}

// ---------------------------------------------------------------------------
// Employees
// ---------------------------------------------------------------------------
export async function saveEmployeeProfile(
  ctx: { orgSlug: string; userId: string },
  values: FormValues,
): Promise<ActionResult> {
  return runAction(async () => {
    const data = z
      .object({
        jobTitle: text(120),
        employeeCode: text(40),
        departmentId: optionalUuid,
        managerId: optionalUuid,
        employmentType: z.enum(keys(EMPLOYMENT_TYPES)),
        workLocation: text(120),
        startDate: optionalDate,
        endDate: optionalDate,
      })
      .parse(values);
    const org = await requirePermission(ctx.orgSlug, null);
    if (!org.permissions.includes("hr.manage") && !org.permissions.includes("members.manage")) {
      throw new ActionError(NOT_ALLOWED);
    }
    const userId = uuid.parse(ctx.userId);
    if (data.managerId === userId) throw new ActionError("Someone can't be their own manager.");
    const supabase = await createClient();
    const { error } = await supabase.from("employee_profiles").upsert(
      {
        organization_id: org.id,
        user_id: userId,
        job_title: data.jobTitle || null,
        employee_code: data.employeeCode || null,
        department_id: data.departmentId || null,
        manager_user_id: data.managerId || null,
        employment_type: data.employmentType,
        work_location: data.workLocation || null,
        start_date: data.startDate || null,
        end_date: data.endDate || null,
      },
      { onConflict: "organization_id,user_id" },
    );
    if (error) throw dbError(error, "Another employee already has that code.");
    return { ok: true, message: "Employee details saved." };
  });
}

export async function addEmploymentRecord(
  ctx: { orgSlug: string; userId: string },
  values: FormValues,
): Promise<ActionResult> {
  return runAction(async () => {
    const data = z
      .object({
        effectiveDate: date,
        kind: z.enum(keys(RECORD_KINDS)),
        jobTitle: text(120),
        salary: amount,
        currency: z.string().trim().toUpperCase().regex(/^([A-Z]{3})?$/, "Use a 3-letter currency code, like PKR."),
        period: z.union([z.literal(""), z.enum(keys(SALARY_PERIODS))]),
        notes: text(2000),
      })
      .parse(values);
    const org = await requirePermission(ctx.orgSlug, "hr.manage");
    if (data.salary !== "" && !data.currency) throw new ActionError("Add the currency for the amount.");
    const supabase = await createClient();
    const { error } = await supabase.from("employment_records").insert({
      organization_id: org.id,
      user_id: uuid.parse(ctx.userId),
      effective_date: data.effectiveDate,
      kind: data.kind,
      job_title: data.jobTitle || null,
      salary_amount: data.salary === "" ? null : data.salary,
      salary_currency: data.salary === "" ? null : data.currency,
      salary_period: data.salary === "" ? null : data.period || null,
      notes: data.notes || null,
    });
    if (error) throw dbError(error);
    return { ok: true, message: "Record added." };
  });
}

// ---------------------------------------------------------------------------
// Performance reviews
// ---------------------------------------------------------------------------
export async function createReview(ctx: { orgSlug: string }, values: FormValues): Promise<ActionResult<{ href: string }>> {
  return runAction(async () => {
    const data = z
      .object({ revieweeId: uuid, reviewerId: uuid, cycle: z.string().trim().min(2, "Name the cycle.").max(40) })
      .parse(values);
    const org = await requirePermission(ctx.orgSlug, null);
    const supabase = await createClient();
    const { data: review, error } = await supabase
      .from("performance_reviews")
      .insert({
        organization_id: org.id,
        reviewee_id: data.revieweeId,
        reviewer_id: data.reviewerId,
        cycle: data.cycle,
        status: "self_review",
      })
      .select("id")
      .single();
    if (error) throw dbError(error, "That person already has a review for this cycle.");
    return {
      ok: true,
      message: "Review started. The employee was asked for a self review.",
      data: { href: `/o/${org.slug}/hr/reviews/${review.id}` },
    };
  });
}

type ReviewPatch = Database["public"]["Tables"]["performance_reviews"]["Update"];

async function updateReview(id: string, patch: ReviewPatch) {
  const supabase = await createClient();
  const { data: rows, error } = await supabase
    .from("performance_reviews")
    .update(patch)
    .eq("id", uuid.parse(id))
    .select("id");
  if (error) throw dbError(error);
  if (!rows.length) throw new ActionError(NOT_ALLOWED);
}

export async function saveSelfAssessment(ctx: { reviewId: string }, values: FormValues): Promise<ActionResult> {
  return runAction(async () => {
    const data = z.object({ selfAssessment: z.string().trim().min(1, "Write something first.").max(20_000) }).parse(values);
    await updateReview(ctx.reviewId, { self_assessment: data.selfAssessment });
    return { ok: true, message: "Self review saved." };
  });
}

export async function saveManagerAssessment(ctx: { reviewId: string }, values: FormValues): Promise<ActionResult> {
  return runAction(async () => {
    const data = z
      .object({
        assessment: z.string().trim().max(20_000),
        rating: z.union([z.literal(""), z.coerce.number().min(1, "Rate from 1 to 5.").max(5, "Rate from 1 to 5.")]),
      })
      .parse(values);
    await updateReview(ctx.reviewId, {
      manager_assessment: data.assessment || null,
      rating: data.rating === "" ? null : data.rating,
    });
    return { ok: true, message: "Assessment saved." };
  });
}

export async function setReviewStatus(ctx: { reviewId: string; status: string }): Promise<ActionResult> {
  return runAction(async () => {
    const status = z.enum(keys(REVIEW_STATUSES)).parse(ctx.status);
    await updateReview(ctx.reviewId, { status });
    return { ok: true, message: `Review moved to: ${REVIEW_STATUSES[status]}.` };
  });
}
