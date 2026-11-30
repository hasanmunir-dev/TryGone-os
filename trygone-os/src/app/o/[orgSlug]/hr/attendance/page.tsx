import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { DatePicker } from "@/components/forms/date-picker";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { FormDialog } from "@/components/forms/form-dialog";
import { correctAttendance } from "@/features/hr/actions";
import { hoursBetween, timeIn } from "@/features/hr/dates";
import { ATTENDANCE_STATUSES, label, options } from "@/features/hr/meta";
import { getAttendance, getHrContext } from "@/features/hr/queries";
import { getDirectory } from "@/features/members/directory";
import { can } from "@/lib/permissions/keys";

export const metadata: Metadata = { title: "Attendance" };

type Props = PageProps<"/o/[orgSlug]/hr/attendance">;

export default function AttendancePage({ params, searchParams }: Props) {
  return (
    <Suspense fallback={<Skeleton className="h-96 w-full" />}>
      <Attendance params={params} searchParams={searchParams} />
    </Suspense>
  );
}

async function Attendance({ params, searchParams }: Props) {
  const [{ orgSlug }, query] = await Promise.all([params, searchParams]);
  const hr = await getHrContext(orgSlug);
  if (!hr.canViewTeamAttendance) notFound();
  const { org, timeZone, today } = hr;
  const requested = typeof query.date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(query.date) ? query.date : today;
  const date = Number.isNaN(Date.parse(requested)) ? today : requested;

  const [records, directory] = await Promise.all([getAttendance(org.id, date), getDirectory(org.id)]);
  const byUser = new Map(records.map((r) => [r.user_id, r]));
  const seesEveryone = can(org, "hr.view") || can(org, "attendance.manage");
  const people = directory.filter(
    (p) => !p.isExternal && (seesEveryone || hr.reportIds.includes(p.userId) || p.userId === hr.user.id),
  );
  const canCorrect = can(org, "attendance.manage");

  return (
    <div className="space-y-4">
      <form className="flex items-end gap-2">
        <div className="text-sm">
          <label htmlFor="attendance-date" className="mb-1 block font-medium">
            Date
          </label>
          <DatePicker id="attendance-date" name="date" defaultValue={date} key={date} className="w-44" />
        </div>
        <Button type="submit" variant="outline">
          Show
        </Button>
      </form>
      <div className="overflow-x-auto rounded-lg border bg-card">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Person</TableHead>
              <TableHead>Status</TableHead>
              <TableHead>In</TableHead>
              <TableHead>Out</TableHead>
              <TableHead>Total</TableHead>
              <TableHead />
            </TableRow>
          </TableHeader>
          <TableBody>
            {people.map((p) => {
              const r = byUser.get(p.userId);
              const checkInTime = r?.check_in_at ? timeIn(timeZone, r.check_in_at) : "";
              const checkOutTime = r?.check_out_at ? timeIn(timeZone, r.check_out_at) : "";
              return (
                <TableRow key={p.userId}>
                  <TableCell className="font-medium">{p.name}</TableCell>
                  <TableCell>
                    {r ? (
                      <>
                        <Badge variant="secondary">{label(ATTENDANCE_STATUSES, r.status)}</Badge>
                        {r.source === "manual" ? <span className="ml-2 text-xs text-muted-foreground">corrected</span> : null}
                        {r.note ? <div className="text-xs text-muted-foreground">{r.note}</div> : null}
                      </>
                    ) : (
                      <span className="text-sm text-muted-foreground">Not recorded</span>
                    )}
                  </TableCell>
                  <TableCell>{checkInTime}</TableCell>
                  <TableCell>{checkOutTime}</TableCell>
                  <TableCell>{hoursBetween(r?.check_in_at ?? null, r?.check_out_at ?? null)}</TableCell>
                  <TableCell className="text-right">
                    {canCorrect ? (
                      <FormDialog
                        label={r ? "Correct" : "Record"}
                        size="xs"
                        variant="outline"
                        title={`${p.name}, ${date}`}
                        description={`Times are in ${timeZone}.`}
                        fields={[
                          { name: "status", label: "Status", type: "select", options: options(ATTENDANCE_STATUSES) },
                          { name: "checkIn", label: "Check in", type: "time" },
                          { name: "checkOut", label: "Check out", type: "time" },
                          { name: "note", label: "Note (optional)", maxLength: 500 },
                        ]}
                        initial={{
                          status: r?.status ?? "present",
                          checkIn: checkInTime,
                          checkOut: checkOutTime,
                          note: r?.note ?? "",
                        }}
                        action={correctAttendance.bind(null, { orgSlug: org.slug, userId: p.userId, date })}
                      />
                    ) : null}
                  </TableCell>
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      </div>
    </div>
  );
}
