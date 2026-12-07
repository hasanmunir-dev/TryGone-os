import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { PlusIcon } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { ActionButton } from "@/components/forms/action-button";
import { ConfirmButton } from "@/components/forms/confirm-button";
import { Pagination } from "@/components/filters/pagination";
import { FormDialog, type FieldSpec } from "@/components/forms/form-dialog";
import {
  addHoliday,
  deleteHoliday,
  saveLeaveType,
  setLeaveAllocation,
  setLeaveTypeArchived,
} from "@/features/hr/actions";
import { getHolidays, getHrContext, getLeaveTypes } from "@/features/hr/queries";
import { getDirectory } from "@/features/members/directory";
import { formatDate } from "@/lib/format";
import { pageParam, paginate } from "@/lib/list-params";

export const metadata: Metadata = { title: "HR settings" };

type Props = PageProps<"/o/[orgSlug]/hr/settings">;

export default function HrSettingsPage({ params, searchParams }: Props) {
  return (
    <Suspense fallback={<Skeleton className="h-96 w-full" />}>
      <Settings params={params} searchParams={searchParams} />
    </Suspense>
  );
}

const typeFields: FieldSpec[] = [
  { name: "name", label: "Name", required: true, maxLength: 60 },
  { name: "allowance", label: "Days per year (empty for no limit)", type: "number", step: "0.5" },
  { name: "isPaid", label: "Paid leave", type: "checkbox" },
];

async function Settings({ params, searchParams }: Props) {
  const [{ orgSlug }, query] = await Promise.all([params, searchParams]);
  const { org, today, canManageHr } = await getHrContext(orgSlug);
  if (!canManageHr) notFound();
  const year = today.slice(0, 4);
  const [types, holidays, directory] = await Promise.all([
    getLeaveTypes(org.id),
    getHolidays(org.id, `${year}-01-01`),
    getDirectory(org.id),
  ]);
  const holidayPage = paginate(holidays, pageParam(query));

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader className="flex flex-row items-center justify-between">
          <CardTitle className="font-serif text-xl font-normal">Leave types</CardTitle>
          <FormDialog
            label="New type"
            size="sm"
            variant="outline"
            icon={<PlusIcon />}
            title="New leave type"
            fields={typeFields}
            initial={{ isPaid: "on" }}
            action={saveLeaveType.bind(null, { orgSlug: org.slug })}
          />
        </CardHeader>
        <CardContent>
          <ul className="divide-y rounded-lg border">
            {types.map((t) => (
              <li key={t.id} className="flex flex-wrap items-center gap-2 p-3">
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-medium">
                    {t.name}
                    {t.archived_at ? (
                      <Badge variant="outline" className="ml-2">
                        Archived
                      </Badge>
                    ) : null}
                  </p>
                  <p className="text-xs text-muted-foreground">
                    {t.annual_allowance_days === null ? "No yearly limit" : `${Number(t.annual_allowance_days)} days a year`} ·{" "}
                    {t.is_paid ? "paid" : "unpaid"}
                  </p>
                </div>
                <FormDialog
                  label="Edit"
                  size="xs"
                  variant="outline"
                  title={`Edit ${t.name}`}
                  fields={typeFields}
                  initial={{
                    name: t.name,
                    allowance: t.annual_allowance_days === null ? "" : String(t.annual_allowance_days),
                    isPaid: t.is_paid ? "on" : "",
                  }}
                  action={saveLeaveType.bind(null, { orgSlug: org.slug, leaveTypeId: t.id })}
                />
                <ActionButton
                  size="xs"
                  variant="ghost"
                  action={setLeaveTypeArchived.bind(null, {
                    orgSlug: org.slug,
                    leaveTypeId: t.id,
                    archived: !t.archived_at,
                  })}
                >
                  {t.archived_at ? "Restore" : "Archive"}
                </ActionButton>
              </li>
            ))}
          </ul>
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="flex flex-row items-center justify-between gap-3">
          <div>
            <CardTitle className="font-serif text-xl font-normal">Individual allowances</CardTitle>
            <CardDescription>Override the yearly default for one person, for example with carried-over days.</CardDescription>
          </div>
          <FormDialog
            label="Set allowance"
            size="sm"
            variant="outline"
            title="Set an allowance"
            fields={[
              {
                name: "userId",
                label: "Person",
                type: "select",
                options: directory.filter((p) => !p.isExternal).map((p) => ({ value: p.userId, label: p.name })),
              },
              {
                name: "leaveTypeId",
                label: "Leave type",
                type: "select",
                options: types.filter((t) => !t.archived_at).map((t) => ({ value: t.id, label: t.name })),
              },
              { name: "year", label: "Year", type: "number", required: true },
              { name: "allocated", label: "Days allocated", type: "number", step: "0.5", required: true },
              { name: "carried", label: "Days carried over", type: "number", step: "0.5", required: true },
            ]}
            initial={{ year, carried: "0" }}
            action={setLeaveAllocation.bind(null, { orgSlug: org.slug })}
          />
        </CardHeader>
      </Card>

      <Card>
        <CardHeader className="flex flex-row items-center justify-between">
          <CardTitle className="font-serif text-xl font-normal">Holidays from {year}</CardTitle>
          <FormDialog
            label="Add holiday"
            size="sm"
            variant="outline"
            icon={<PlusIcon />}
            title="Add a holiday"
            fields={[
              { name: "date", label: "Date", type: "date", required: true },
              { name: "name", label: "Name", required: true, maxLength: 80 },
            ]}
            action={addHoliday.bind(null, { orgSlug: org.slug })}
            submitLabel="Add"
          />
        </CardHeader>
        <CardContent className="group/list">
          {holidays.length ? (
            <ul className="divide-y rounded-lg border">
              {holidayPage.rows.map((h) => (
                <li key={h.id} className="flex items-center gap-3 p-3 text-sm">
                  <span className="flex-1">{h.name}</span>
                  <span className="text-muted-foreground">{formatDate(h.holiday_date)}</span>
                  <ConfirmButton
                    size="xs"
                    variant="ghost"
                    title={`Remove ${h.name}?`}
                    description="Leave already requested keeps its day count."
                    confirmLabel="Remove"
                    action={deleteHoliday.bind(null, { orgSlug: org.slug, holidayId: h.id })}
                  >
                    Remove
                  </ConfirmButton>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-muted-foreground">No holidays added yet. Weekends are already excluded.</p>
          )}
          <Pagination {...holidayPage} />
        </CardContent>
      </Card>
    </div>
  );
}
