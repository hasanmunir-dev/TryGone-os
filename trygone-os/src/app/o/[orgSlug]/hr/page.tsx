import type { Metadata } from "next";
import { Suspense } from "react";
import { CalendarPlusIcon, HomeIcon, LogInIcon, LogOutIcon } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { ActionButton } from "@/components/forms/action-button";
import { FormDialog } from "@/components/forms/form-dialog";
import { SelectFilter } from "@/components/filters/controls";
import { Results } from "@/components/filters/list";
import { Pagination } from "@/components/filters/pagination";
import { checkIn, checkOut, requestLeave } from "@/features/hr/actions";
import { LeaveTable } from "@/features/hr/components/leave-table";
import { hoursBetween, timeIn } from "@/features/hr/dates";
import { ATTENDANCE_STATUSES, label, RECORD_KINDS } from "@/features/hr/meta";
import {
  getAttendancePage,
  getEmploymentRecords,
  getHolidays,
  getHrContext,
  getLeaveBalances,
  getLeaveRequestPage,
  getLeaveTypes,
  getMyAttendance,
} from "@/features/hr/queries";
import { formatDate } from "@/lib/format";
import { choiceParam, pageParam } from "@/lib/list-params";
import { can } from "@/lib/permissions/keys";

export const metadata: Metadata = { title: "My HR" };

type Props = PageProps<"/o/[orgSlug]/hr">;

export default function MyHrPage({ params, searchParams }: Props) {
  return (
    <Suspense fallback={<Skeleton className="h-96 w-full" />}>
      <MyHr params={params} searchParams={searchParams} />
    </Suspense>
  );
}

async function MyHr({ params, searchParams }: Props) {
  const [{ orgSlug }, query] = await Promise.all([params, searchParams]);
  const { org, user, today, timeZone } = await getHrContext(orgSlug);
  if (!org.membershipId) {
    return (
      <p className="rounded-lg border bg-card p-6 text-sm text-muted-foreground">
        You&apos;re viewing this organization as a super admin, so you have no attendance or leave here. Use the other tabs
        to manage it.
      </p>
    );
  }
  const status = choiceParam(query, "status", ["pending", "approved", "rejected", "cancelled"]);
  const [attendance, types, balances, requests, holidays, records, days] = await Promise.all([
    getMyAttendance(org.id, user.id),
    getLeaveTypes(org.id),
    getLeaveBalances(org.id, user.id, Number(today.slice(0, 4))),
    getLeaveRequestPage(org.id, { userId: user.id, statuses: status && [status] }, pageParam(query), 10),
    getHolidays(org.id, today),
    getEmploymentRecords(org.id, user.id),
    getAttendancePage(org.id, user.id, pageParam(query, "attendancePage"), 14),
  ]);
  const todays = attendance.find((a) => a.work_date === today);
  // An unfinished day from before midnight can still be checked out.
  const open = attendance.find((a) => a.check_in_at && !a.check_out_at && a.source === "self");
  const openRecently = open && Date.parse(today) - Date.parse(open.work_date) <= 86_400_000 ? open : undefined;
  const activeTypes = types.filter((t) => !t.archived_at);

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader>
          <CardTitle className="font-serif text-xl font-normal">Today, {formatDate(today)}</CardTitle>
          <CardDescription>Times are shown in {timeZone}.</CardDescription>
        </CardHeader>
        <CardContent className="flex flex-wrap items-center gap-3">
          {todays ? (
            <p className="text-sm">
              <Badge variant="secondary" className="mr-2">
                {label(ATTENDANCE_STATUSES, todays.status)}
              </Badge>
              {todays.check_in_at ? `In ${timeIn(timeZone, todays.check_in_at)}` : "No check-in time"}
              {todays.check_out_at
                ? ` · out ${timeIn(timeZone, todays.check_out_at)} · ${hoursBetween(todays.check_in_at, todays.check_out_at)}`
                : ""}
            </p>
          ) : (
            <>
              <ActionButton action={checkIn.bind(null, { orgSlug: org.slug, remote: false })}>
                <LogInIcon /> Check in
              </ActionButton>
              <ActionButton variant="outline" action={checkIn.bind(null, { orgSlug: org.slug, remote: true })}>
                <HomeIcon /> Check in remotely
              </ActionButton>
            </>
          )}
          {openRecently ? (
            <ActionButton variant="outline" action={checkOut.bind(null, { orgSlug: org.slug, attendanceId: openRecently.id })}>
              <LogOutIcon /> Check out
            </ActionButton>
          ) : null}
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="flex flex-row items-center justify-between">
          <CardTitle className="font-serif text-xl font-normal">My leave</CardTitle>
          {activeTypes.length ? (
            <FormDialog
              label="Request leave"
              size="sm"
              icon={<CalendarPlusIcon />}
              title="Request leave"
              description="Weekends and holidays are not counted."
              fields={[
                {
                  name: "leaveTypeId",
                  label: "Type",
                  type: "select",
                  options: activeTypes.map((t) => ({ value: t.id, label: `${t.name}${t.is_paid ? "" : " (unpaid)"}` })),
                },
                { name: "startsOn", label: "First day", type: "date", required: true },
                { name: "endsOn", label: "Last day (leave empty for one day)", type: "date" },
                { name: "halfDay", label: "Half day", type: "checkbox" },
                { name: "reason", label: "Reason (optional)", type: "textarea", maxLength: 1000 },
              ]}
              action={requestLeave.bind(null, { orgSlug: org.slug })}
              submitLabel="Send request"
            />
          ) : null}
        </CardHeader>
        <CardContent className="group/list space-y-4">
          <ul className="grid gap-3 sm:grid-cols-3">
            {balances.map((b) => (
              <li key={b.id} className="rounded-lg border p-3">
                <p className="flex items-center gap-2 text-sm font-medium">
                  <span className="size-2 rounded-full" style={{ backgroundColor: b.color }} />
                  {b.name}
                </p>
                <p className="mt-1 font-serif text-2xl">{b.allowance === null ? b.used : b.allowance - b.used}</p>
                <p className="text-xs text-muted-foreground">
                  {b.allowance === null ? "days used" : `of ${b.allowance} days left`}
                  {b.pending ? ` · ${b.pending} pending` : ""}
                </p>
              </li>
            ))}
          </ul>
          {requests.total || status ? (
            <SelectFilter
              name="status"
              label="Filter my requests by status"
              value={status ?? ""}
              options={[
                { value: "", label: "Any status" },
                { value: "pending", label: "Pending" },
                { value: "approved", label: "Approved" },
                { value: "rejected", label: "Rejected" },
                { value: "cancelled", label: "Cancelled" },
              ]}
            />
          ) : null}
          <Results>
            <LeaveTable
              requests={requests.rows}
              typeNames={new Map(types.map((t) => [t.id, t.name]))}
              currentUserId={user.id}
              canDecide={can(org, "leave.approve")}
              empty={status ? "No requests with this status." : "You haven't requested any leave."}
            />
            <Pagination {...requests} />
          </Results>
        </CardContent>
      </Card>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle className="font-serif text-xl font-normal">Recent attendance</CardTitle>
          </CardHeader>
          <CardContent className="group/list">
            {days.total ? (
              <ul className="divide-y text-sm">
                {days.rows.map((a) => (
                  <li key={a.id} className="flex justify-between gap-2 py-1.5">
                    <span>{formatDate(a.work_date)}</span>
                    <span className="text-muted-foreground">
                      {label(ATTENDANCE_STATUSES, a.status)}
                      {a.check_in_at ? ` · ${timeIn(timeZone, a.check_in_at)}` : ""}
                      {a.check_out_at ? `–${timeIn(timeZone, a.check_out_at)}` : ""}
                    </span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-sm text-muted-foreground">Nothing recorded yet.</p>
            )}
            <Pagination {...days} param="attendancePage" />
          </CardContent>
        </Card>
        <div className="space-y-6">
          <Card>
            <CardHeader>
              <CardTitle className="font-serif text-xl font-normal">Upcoming holidays</CardTitle>
            </CardHeader>
            <CardContent>
              {holidays.length ? (
                <ul className="divide-y text-sm">
                  {holidays.slice(0, 6).map((h) => (
                    <li key={h.id} className="flex justify-between gap-2 py-1.5">
                      <span>{h.name}</span>
                      <span className="text-muted-foreground">{formatDate(h.holiday_date)}</span>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-sm text-muted-foreground">None scheduled.</p>
              )}
            </CardContent>
          </Card>
          {records.length ? (
            <Card>
              <CardHeader>
                <CardTitle className="font-serif text-xl font-normal">My employment history</CardTitle>
              </CardHeader>
              <CardContent>
                <ul className="divide-y text-sm">
                  {records.map((r) => (
                    <li key={r.id} className="flex justify-between gap-2 py-1.5">
                      <span>
                        {label(RECORD_KINDS, r.kind)}
                        {r.job_title ? `: ${r.job_title}` : ""}
                      </span>
                      <span className="text-muted-foreground">{formatDate(r.effective_date)}</span>
                    </li>
                  ))}
                </ul>
              </CardContent>
            </Card>
          ) : null}
        </div>
      </div>
    </div>
  );
}
