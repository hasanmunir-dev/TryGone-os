import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { UserAvatar } from "@/components/shell/user-avatar";
import { EMPLOYMENT_TYPES } from "@/features/hr/meta";
import { getEmployeeProfiles, getHrContext } from "@/features/hr/queries";
import { getDirectory } from "@/features/members/directory";
import { getDepartments } from "@/features/teams/queries";

export const metadata: Metadata = { title: "Employees" };

type Props = PageProps<"/o/[orgSlug]/hr/employees">;

export default function EmployeesPage({ params }: Props) {
  return (
    <Suspense fallback={<Skeleton className="h-96 w-full" />}>
      <Employees params={params} />
    </Suspense>
  );
}

async function Employees({ params }: Pick<Props, "params">) {
  const { orgSlug } = await params;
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

  return (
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
          {directory
            .filter((p) => !p.isExternal)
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
  );
}
