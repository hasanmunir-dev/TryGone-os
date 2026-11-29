import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { UserPlusIcon } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { AddPeopleForm, MemberAccess, RoleAccess } from "@/features/projects/components/access-controls";
import { PROJECT_ROLES, VISIBILITIES } from "@/features/projects/meta";
import { getOrganizationPeople, getProject, getProjectAccess, getProjectPeople } from "@/features/projects/queries";
import { can } from "@/lib/permissions/keys";

export const metadata: Metadata = { title: "Project people" };

type Props = PageProps<"/o/[orgSlug]/projects/[projectKey]/access">;

export default function AccessPage({ params }: Props) {
  return (
    <Suspense fallback={<Skeleton className="h-96 w-full" />}>
      <Access params={params} />
    </Suspense>
  );
}

async function Access({ params }: Pick<Props, "params">) {
  const { orgSlug, projectKey } = await params;
  const { org, project, canManage } = await getProject(orgSlug, projectKey);
  if (org.isExternal) notFound();
  const [everyone, access, organizationPeople] = await Promise.all([
    getProjectPeople(project.id),
    getProjectAccess(project.id, org.id),
    canManage ? getOrganizationPeople(org.id) : [],
  ]);
  const direct = new Set(access.members.map((m) => m.userId));
  const details = new Map(everyone.map((p) => [p.userId, p]));

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <Card>
        <CardHeader>
          <CardTitle className="font-serif text-xl font-normal">People</CardTitle>
          <CardDescription>{VISIBILITIES[project.visibility]}.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-5">
          <div className="overflow-x-auto rounded-lg border">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Person</TableHead>
                  <TableHead className="text-right">Access</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {access.members.map((m) => (
                  <TableRow key={m.userId}>
                    <TableCell>
                      <div className="font-medium">
                        {m.name}
                        {details.get(m.userId)?.isExternal ? (
                          <Badge variant="outline" className="ml-2">
                            Client
                          </Badge>
                        ) : null}
                      </div>
                      <div className="text-xs text-muted-foreground">{details.get(m.userId)?.email}</div>
                    </TableCell>
                    <TableCell className="text-right">
                      {canManage ? (
                        <MemberAccess
                          projectId={project.id}
                          userId={m.userId}
                          name={m.name}
                          role={m.role}
                          isClient={details.get(m.userId)?.isExternal ?? false}
                        />
                      ) : (
                        <span className="text-sm">{PROJECT_ROLES[m.role]}</span>
                      )}
                    </TableCell>
                  </TableRow>
                ))}
                {everyone
                  .filter((p) => !direct.has(p.userId))
                  .map((p) => (
                    <TableRow key={p.userId}>
                      <TableCell>
                        <div className="font-medium">{p.name}</div>
                        <div className="text-xs text-muted-foreground">{p.email}</div>
                      </TableCell>
                      <TableCell className="text-right text-sm text-muted-foreground">
                        Through a role or team ({p.access})
                      </TableCell>
                    </TableRow>
                  ))}
                {!everyone.length && !access.members.length ? (
                  <TableRow>
                    <TableCell colSpan={2} className="text-muted-foreground">
                      Nobody has been added yet.
                    </TableCell>
                  </TableRow>
                ) : null}
              </TableBody>
            </Table>
          </div>
          {canManage ? (
            <>
              <AddPeopleForm
                projectId={project.id}
                organizationId={project.organization_id}
                candidates={organizationPeople.filter((p) => !direct.has(p.userId))}
              />
              {can(org, "members.invite") ? (
                <div className="flex flex-wrap items-center gap-2 border-t pt-4 text-sm text-muted-foreground">
                  Not in the organization yet?
                  <Link
                    href={`/o/${org.slug}/people?project=${project.id}&role=client`}
                    className={buttonVariants({ variant: "outline", size: "sm" })}
                  >
                    <UserPlusIcon /> Invite a client
                  </Link>
                  <Link
                    href={`/o/${org.slug}/people?project=${project.id}`}
                    className={buttonVariants({ variant: "outline", size: "sm" })}
                  >
                    <UserPlusIcon /> Invite a teammate
                  </Link>
                </div>
              ) : null}
            </>
          ) : null}
        </CardContent>
      </Card>

      {canManage && access.roles.length ? (
        <Card>
          <CardHeader>
            <CardTitle className="font-serif text-xl font-normal">Add by role</CardTitle>
            <CardDescription>
              Give everyone who holds a role access, now and in future. Choosing the Client role shows this project to
              every client in the organization.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <ul className="divide-y rounded-lg border">
              {access.roles.map((r) => (
                <li key={r.id} className="flex flex-wrap items-center justify-between gap-2 p-3">
                  <span className="text-sm font-medium">{r.name}</span>
                  <RoleAccess
                    projectId={project.id}
                    organizationId={project.organization_id}
                    roleId={r.id}
                    name={r.name}
                    isClient={r.is_external}
                    access={access.roleGrants.find((g) => g.role_id === r.id)?.access ?? ""}
                  />
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>
      ) : null}
    </div>
  );
}
