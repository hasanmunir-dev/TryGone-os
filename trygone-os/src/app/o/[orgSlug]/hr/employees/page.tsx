import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { UserAvatar } from "@/components/shell/user-avatar";
import { SearchFilter, SelectFilter } from "@/components/filters/controls";
import { FilterBar, ListArea, NoMatches, Results } from "@/components/filters/list";
import { Pagination } from "@/components/filters/pagination";
import { EMPLOYMENT_TYPES } from "@/features/hr/meta";
import { getEmployeeProfiles, getHrContext } from "@/features/hr/queries";
import { getDirectory } from "@/features/members/directory";
import { getDepartments } from "@/features/teams/queries";
import { choiceParam, idParam, matches, pageParam, paginate, textParam } from "@/lib/list-params";

export const metadata: Metadata = { title: "Employees" };

type Props = PageProps<"/o/[orgSlug]/hr/employees">;

export default function EmployeesPage({ params, searchParams }: Props) {
  return (
    <Suspense fallback={<Skeleton className="h-96 w-full" />}>
      <Employees params={params} searchParams={searchParams} />
    </Suspense>
  );
}

async function Employees({ params, searchParams }: Props) {
  const [{ orgSlug }, query] = await Promise.all([params, searchParams]);
  const hr = await getHrContext(orgSlug);
  if (!hr.canViewEmployees) notFound();
  const { org } = hr;
  const [directory, profiles, departments] = await Promise.all([
    getDirectory(org.id),
    getEmployeeProfiles(org.id),
    getDepartments(org.id),
  ]);
  const byUser = new Map(profiles.map((p) => [p.user_id, p]));
  const names = new Map(directory.map((p) => [p.userId, p.name]));
  const departmentName = new Map(departments.map((d) => [d.id, d.name]));
  const q = textParam(query, "q");
  const department = idParam(query, "department");
  const type = choiceParam(query, "type", Object.keys(EMPLOYMENT_TYPES));
  const page = paginate(
    directory.filter((p) => {
      const profile = byUser.get(p.userId);
      return (
        !p.isExternal &&
        matches(q, p.name, p.email, p.memberNumber, profile?.job_title) &&
        (!department || profile?.department_id === department) &&
        (!type || profile?.employment_type === type)
      );
    }),
    pageParam(query),
  );

  return (
    <ListArea>
      <FilterBar>
        <SearchFilter value={q} label="Search name, email, ID or title" />
        <SelectFilter
          name="department"
          label="Filter by department"
          value={department ?? ""}
          options={[{ value: "", label: "All departments" }, ...departments.map((d) => ({ value: d.id, label: d.name }))]}
        />
        <SelectFilter
          name="type"
          label="Filter by employment type"
          value={type ?? ""}
          options={[{ value: "", label: "Any type" }, ...Object.entries(EMPLOYMENT_TYPES).map(([value, label]) => ({ value, label }))]}
        />
      </FilterBar>
      <Results>
        {page.total ? (
    <div className="overflow-x-auto rounded-lg border bg-card">
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>Person</TableHead>
            <TableHead>ID</TableHead>
            <TableHead>Job title</TableHead>
            <TableHead>Department</TableHead>
            <TableHead>Manager</TableHead>
            <TableHead>Type</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {page.rows
            .map((p) => {
              const profile = byUser.get(p.userId);
              return (
                <TableRow key={p.userId}>
                  <TableCell>
                    <div className="flex items-center gap-3">
                      <UserAvatar name={p.name} email={p.email} path={p.avatarPath} />
                      <div className="min-w-0">
                        <Link href={`/o/${org.slug}/hr/employees/${p.userId}`} className="font-medium hover:underline">
                          {p.name}
                        </Link>
                        <div className="text-xs text-muted-foreground">{p.email}</div>
                      </div>
                    </div>
                  </TableCell>
                  <TableCell className="tabular-nums">{p.memberNumber ?? "—"}</TableCell>
                  <TableCell>{profile?.job_title ?? "—"}</TableCell>
                  <TableCell>{profile?.department_id ? departmentName.get(profile.department_id) : "—"}</TableCell>
                  <TableCell>{profile?.manager_user_id ? names.get(profile.manager_user_id) : "—"}</TableCell>
                  <TableCell>{profile ? EMPLOYMENT_TYPES[profile.employment_type] : "—"}</TableCell>
                </TableRow>
              );
            })}
        </TableBody>
      </Table>
    </div>
        ) : (
          <NoMatches />
        )}
        <Pagination {...page} />
      </Results>
    </ListArea>
  );
}
