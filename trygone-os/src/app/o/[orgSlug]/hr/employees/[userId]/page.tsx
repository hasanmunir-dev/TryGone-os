import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { PlusIcon } from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { FormDialog } from "@/components/forms/form-dialog";
import { UserAvatar } from "@/components/shell/user-avatar";
import { PersonalDetailsCard } from "@/features/account/components/personal-details-card";
import { ProfileCertificates } from "@/features/certificates/components/profile-certificates";
import { addEmploymentRecord, saveEmployeeProfile } from "@/features/hr/actions";
import { EMPLOYMENT_TYPES, label, options, RECORD_KINDS, SALARY_PERIODS } from "@/features/hr/meta";
import { getEmployeeProfiles, getEmploymentRecords, getHrContext } from "@/features/hr/queries";
import { getDirectory } from "@/features/members/directory";
import { getDepartments } from "@/features/teams/queries";
import { formatDate } from "@/lib/format";
import { can } from "@/lib/permissions/keys";

export const metadata: Metadata = { title: "Employee" };

type Props = PageProps<"/o/[orgSlug]/hr/employees/[userId]">;

export default function EmployeePage({ params, searchParams }: Props) {
  return (
    <Suspense fallback={<Skeleton className="h-96 w-full" />}>
      <Employee params={params} searchParams={searchParams} />
    </Suspense>
  );
}

async function Employee({ params, searchParams }: Props) {
  const [{ orgSlug, userId }, query] = await Promise.all([params, searchParams]);
  const hr = await getHrContext(orgSlug);
  if (!hr.canViewEmployees) notFound();
  const { org } = hr;
  const directory = await getDirectory(org.id);
  const person = directory.find((p) => p.userId === userId && !p.isExternal);
  if (!person) notFound();

  const [profiles, departments, records] = await Promise.all([
    getEmployeeProfiles(org.id),
    getDepartments(org.id),
    getEmploymentRecords(org.id, userId),
  ]);
  const profile = profiles.find((p) => p.user_id === userId);
  const names = new Map(directory.map((p) => [p.userId, p.name]));
  const canEdit = can(org, "hr.manage") || can(org, "members.manage");
  const canSeeRecords = can(org, "hr.view") || userId === hr.user.id;

  const details: [string, string | number | null | undefined][] = [
    ["ID", person.memberNumber],
    ["Job title", profile?.job_title],
    ["Department", departments.find((d) => d.id === profile?.department_id)?.name],
    ["Manager", profile?.manager_user_id ? names.get(profile.manager_user_id) : null],
    ["Employment type", profile ? EMPLOYMENT_TYPES[profile.employment_type] : null],
    ["Work location", profile?.work_location],
    ["Start date", profile?.start_date ? formatDate(profile.start_date) : null],
    ["End date", profile?.end_date ? formatDate(profile.end_date) : null],
  ];

  return (
    <div className="space-y-6">
      <Link href={`/o/${org.slug}/hr/employees`} className="text-sm text-muted-foreground hover:text-foreground">
        ← Employees
      </Link>
      <Card>
        <CardHeader className="flex flex-row items-start justify-between gap-3">
          <div className="flex min-w-0 items-center gap-4">
            <UserAvatar name={person.name} email={person.email} path={person.avatarPath} className="size-16" />
            <div className="min-w-0">
              <CardTitle className="font-serif text-2xl font-normal">{person.name}</CardTitle>
              <CardDescription>
                {person.email} · {person.roles}
              </CardDescription>
            </div>
          </div>
          {canEdit ? (
            <FormDialog
              label="Edit details"
              size="sm"
              variant="outline"
              title={`Employee details: ${person.name}`}
              fields={[
                { name: "jobTitle", label: "Job title", maxLength: 120 },
                {
                  name: "departmentId",
                  label: "Department",
                  type: "select",
                  options: [{ value: "", label: "None" }, ...departments.map((d) => ({ value: d.id, label: d.name }))],
                },
                {
                  name: "managerId",
                  label: "Manager",
                  type: "select",
                  hint: "Managers see their reports' attendance and leave.",
                  options: [
                    { value: "", label: "None" },
                    ...directory
                      .filter((p) => !p.isExternal && p.userId !== userId)
                      .map((p) => ({ value: p.userId, label: p.name })),
                  ],
                },
                { name: "employmentType", label: "Employment type", type: "select", options: options(EMPLOYMENT_TYPES) },
                { name: "workLocation", label: "Work location", maxLength: 120 },
                { name: "startDate", label: "Start date", type: "date" },
                { name: "endDate", label: "End date", type: "date" },
              ]}
              initial={{
                jobTitle: profile?.job_title ?? "",
                departmentId: profile?.department_id ?? "",
                managerId: profile?.manager_user_id ?? "",
                employmentType: profile?.employment_type ?? "full_time",
                workLocation: profile?.work_location ?? "",
                startDate: profile?.start_date ?? "",
                endDate: profile?.end_date ?? "",
              }}
              action={saveEmployeeProfile.bind(null, { orgSlug: org.slug, userId })}
            />
          ) : null}
        </CardHeader>
        <CardContent>
          <dl className="grid gap-3 sm:grid-cols-2">
            {details.map(([term, value]) => (
              <div key={term}>
                <dt className="text-xs text-muted-foreground">{term}</dt>
                <dd className="text-sm">{value || "—"}</dd>
              </div>
            ))}
          </dl>
        </CardContent>
      </Card>

      {can(org, "hr.view") ? <PersonalDetailsCard userId={userId} /> : null}

      <ProfileCertificates org={org} userId={userId} memberNumber={person.memberNumber} query={query} />

      {canSeeRecords ? (
        <Card>
          <CardHeader className="flex flex-row items-center justify-between">
            <div>
              <CardTitle className="font-serif text-xl font-normal">Employment history</CardTitle>
              <CardDescription>Visible to HR and to this person.</CardDescription>
            </div>
            {can(org, "hr.manage") ? (
              <FormDialog
                label="Add record"
                size="sm"
                variant="outline"
                icon={<PlusIcon />}
                title="Add an employment record"
                fields={[
                  { name: "kind", label: "What happened", type: "select", options: options(RECORD_KINDS) },
                  { name: "effectiveDate", label: "Effective date", type: "date", required: true },
                  { name: "jobTitle", label: "Job title", maxLength: 120 },
                  { name: "salary", label: "Pay amount (optional)", type: "number", step: "0.01" },
                  { name: "currency", label: "Currency", maxLength: 3, placeholder: "PKR" },
                  { name: "period", label: "Pay period", type: "select", options: [{ value: "", label: "—" }, ...options(SALARY_PERIODS)] },
                  { name: "notes", label: "Notes", type: "textarea", maxLength: 2000 },
                ]}
                action={addEmploymentRecord.bind(null, { orgSlug: org.slug, userId })}
                submitLabel="Add record"
              />
            ) : null}
          </CardHeader>
          <CardContent>
            {records.length ? (
              <ul className="divide-y rounded-lg border">
                {records.map((r) => (
                  <li key={r.id} className="space-y-1 p-3 text-sm">
                    <div className="flex flex-wrap justify-between gap-2">
                      <span className="font-medium">
                        {label(RECORD_KINDS, r.kind)}
                        {r.job_title ? `: ${r.job_title}` : ""}
                      </span>
                      <span className="text-muted-foreground">{formatDate(r.effective_date)}</span>
                    </div>
                    {r.salary_amount !== null ? (
                      <p>
                        {r.salary_currency} {Number(r.salary_amount).toLocaleString("en-GB")}{" "}
                        {r.salary_period ? label(SALARY_PERIODS, r.salary_period) : ""}
                      </p>
                    ) : null}
                    {r.notes ? <p className="whitespace-pre-wrap text-muted-foreground">{r.notes}</p> : null}
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-sm text-muted-foreground">No records yet.</p>
            )}
          </CardContent>
        </Card>
      ) : null}
    </div>
  );
}
