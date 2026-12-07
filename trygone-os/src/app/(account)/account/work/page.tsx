import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { getMemberOrganizations, getMyPlace } from "@/features/account/queries";
import { ProfileCertificates } from "@/features/certificates/components/profile-certificates";
import { EMPLOYMENT_TYPES, label, RECORD_KINDS, SALARY_PERIODS } from "@/features/hr/meta";
import { getEmploymentRecords, getLeaveBalances } from "@/features/hr/queries";
import { PROJECT_STATUSES } from "@/features/projects/meta";
import { getCurrentUser, type MyOrganization } from "@/lib/auth/dal";
import { formatDate } from "@/lib/format";
import type { Query } from "@/lib/list-params";

export const metadata: Metadata = { title: "My work" };

export default function WorkPage({ searchParams }: PageProps<"/account/work">) {
  return (
    <Suspense fallback={<Skeleton className="h-96 w-full" />}>
      <Work searchParams={searchParams} />
    </Suspense>
  );
}

async function Work({ searchParams }: Pick<PageProps<"/account/work">, "searchParams">) {
  const [orgs, query] = await Promise.all([getMemberOrganizations(), searchParams]);
  if (!orgs.length) {
    return <p className="text-sm text-muted-foreground">You&apos;re not a member of an organization yet.</p>;
  }
  return (
    <div className="space-y-10">
      {orgs.map((org) => (
        <Organization key={org.id} org={org} showName={orgs.length > 1} query={query} />
      ))}
    </div>
  );
}

function Section({ title, description, children }: { title: string; description?: string; children: React.ReactNode }) {
  return (
    <Card>
      <CardHeader>
        <CardTitle className="font-serif text-xl font-normal">{title}</CardTitle>
        {description ? <CardDescription>{description}</CardDescription> : null}
      </CardHeader>
      <CardContent>{children}</CardContent>
    </Card>
  );
}

function Facts({ rows }: { rows: [string, string | number | null | undefined][] }) {
  return (
    <dl className="grid gap-3 sm:grid-cols-2">
      {rows.map(([term, value]) => (
        <div key={term}>
          <dt className="text-xs text-muted-foreground">{term}</dt>
          <dd className="text-sm">{value || "—"}</dd>
        </div>
      ))}
    </dl>
  );
}

const Empty = ({ children }: { children: React.ReactNode }) => <p className="text-sm text-muted-foreground">{children}</p>;
const date = (value: string | null | undefined) => (value ? formatDate(value) : null);

async function Organization({ org, showName, query }: { org: MyOrganization; showName: boolean; query: Query }) {
  const [user, place] = await Promise.all([getCurrentUser(), getMyPlace(org)]);
  const staff = !org.isExternal;
  const [balances, records] = staff
    ? await Promise.all([getLeaveBalances(org.id, user.id, place.year), getEmploymentRecords(org.id, user.id)])
    : [[], []];
  const base = `/o/${org.slug}`;
  const { employee, intern } = place;

  return (
    <div className="space-y-6">
      {showName ? <h2 className="font-serif text-2xl">{org.name}</h2> : null}

      <Section title={staff ? "Employment" : "Membership"} description={staff ? "Kept by HR. Ask them to correct anything here." : undefined}>
        <Facts
          rows={
            staff
              ? [
                  ["Employee ID", place.memberNumber],
                  ["Organization", org.name],
                  ["Role", place.roles],
                  ["Job title", place.title],
                  ...(employee?.executive_title ? [["Executive title", employee.executive_title] as [string, string]] : []),
                  ["Department", place.department],
                  ["Department head", place.departmentHead],
                  ["Manager", place.manager],
                  ["Employment type", employee ? EMPLOYMENT_TYPES[employee.employment_type] : null],
                  ["Work location", employee?.work_location],
                  ["Start date", date(employee?.start_date)],
                  ["End date", date(employee?.end_date)],
                  ["Member since", date(place.joinedAt)],
                ]
              : [
                  ["Organization", org.name],
                  ["Role", place.roles],
                  ["Member since", date(place.joinedAt)],
                ]
          }
        />
      </Section>

      {intern ? (
        <Section title="Internship">
          <Facts
            rows={[
              ["Institution", intern.institution],
              ["Degree", intern.degree],
              ["Graduation year", intern.graduation_year],
              ["Status", intern.status[0].toUpperCase() + intern.status.slice(1)],
              ["Start date", date(intern.start_date)],
              ["End date", date(intern.end_date)],
            ]}
          />
        </Section>
      ) : null}

      {staff ? (
        <Section title="Teams">
          {place.teams.length ? (
            <ul className="divide-y rounded-lg border">
              {place.teams.map((t) => (
                <li key={t.id} className="flex items-center justify-between gap-3 p-3">
                  <div className="min-w-0">
                    <Link href={`${base}/teams/${t.id}`} className="text-sm font-medium hover:underline">
                      {t.name}
                    </Link>
                    {t.description ? <p className="truncate text-xs text-muted-foreground">{t.description}</p> : null}
                  </div>
                  <Badge variant={t.isLead ? "default" : "secondary"}>{t.isLead ? "Lead" : "Member"}</Badge>
                </li>
              ))}
            </ul>
          ) : (
            <Empty>You&apos;re not in a team yet.</Empty>
          )}
        </Section>
      ) : null}

      <Section title="Projects" description="Projects you were added to by name.">
        {place.projects.length ? (
          <ul className="divide-y rounded-lg border">
            {place.projects.map((p) => (
              <li key={p.key} className="flex items-center justify-between gap-3 p-3 text-sm">
                <Link href={`${base}/projects/${p.key}`} className="min-w-0 truncate font-medium hover:underline">
                  {p.name} <span className="text-xs text-muted-foreground">{p.key}</span>
                </Link>
                <span className="flex shrink-0 gap-2">
                  {p.status !== "active" ? <Badge variant="outline">{PROJECT_STATUSES[p.status]}</Badge> : null}
                  <Badge variant="secondary" className="capitalize">
                    {p.role}
                  </Badge>
                </span>
              </li>
            ))}
          </ul>
        ) : (
          <Empty>No projects yet.</Empty>
        )}
      </Section>

      {staff ? (
        <>
          <Section title={`Leave in ${place.year}`}>
            {balances.length ? (
              <ul className="divide-y rounded-lg border">
                {balances.map((b) => (
                  <li key={b.id} className="flex flex-wrap items-center justify-between gap-2 p-3 text-sm">
                    <span className="flex items-center gap-2 font-medium">
                      <span className="size-2.5 rounded-full" style={{ backgroundColor: b.color }} />
                      {b.name}
                    </span>
                    <span className="text-muted-foreground">
                      {b.used} used
                      {b.pending ? ` · ${b.pending} waiting` : ""}
                      {b.allowance === null ? " · no limit" : ` · ${Math.max(b.allowance - b.used - b.pending, 0)} of ${b.allowance} left`}
                    </span>
                  </li>
                ))}
              </ul>
            ) : (
              <Empty>No leave types are set up.</Empty>
            )}
            <Link href={`${base}/hr/leave`} className="mt-3 inline-block text-sm text-primary underline-offset-4 hover:underline">
              Request leave
            </Link>
          </Section>

          <Section title="Employment history" description="Visible to HR and to you.">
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
              <Empty>No records yet.</Empty>
            )}
          </Section>

          <ProfileCertificates org={org} userId={user.id} memberNumber={place.memberNumber} query={query} />
        </>
      ) : null}
    </div>
  );
}
