import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { LockIcon, PlusIcon } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { ConfirmButton } from "@/components/forms/confirm-button";
import { FormDialog } from "@/components/forms/form-dialog";
import { PageHeader } from "@/components/shell/page-header";
import { getDirectory } from "@/features/members/directory";
import { createTeam, deleteDepartment, saveDepartment } from "@/features/teams/actions";
import { departmentFields, teamFields } from "@/features/teams/fields";
import { getDepartments, getTeams } from "@/features/teams/queries";
import { getInternalOrganization } from "@/lib/auth/dal";
import { can } from "@/lib/permissions/keys";

export const metadata: Metadata = { title: "Teams" };

export default function TeamsPage({ params }: PageProps<"/o/[orgSlug]/teams">) {
  return (
    <div className="mx-auto max-w-5xl">
      <Suspense fallback={<Skeleton className="h-96 w-full" />}>
        <Teams params={params} />
      </Suspense>
    </div>
  );
}

async function Teams({ params }: { params: PageProps<"/o/[orgSlug]/teams">["params"] }) {
  const { orgSlug } = await params;
  const org = await getInternalOrganization(orgSlug);
  const [teams, departments, people] = await Promise.all([getTeams(org.id), getDepartments(org.id), getDirectory(org.id)]);
  const names = new Map(people.map((p) => [p.userId, p.name]));
  const departmentName = new Map(departments.map((d) => [d.id, d.name]));
  const manageTeams = can(org, "teams.manage");
  const manageDepartments = can(org, "departments.manage");

  return (
    <div className="space-y-6">
      <PageHeader
        title="Teams"
        description="Group people, and give a whole team access to a project."
        actions={
          manageTeams ? (
            <FormDialog
              label="New team"
              icon={<PlusIcon />}
              title="New team"
              fields={teamFields(departments)}
              action={createTeam.bind(null, { orgSlug: org.slug })}
              submitLabel="Create team"
              navigate
            />
          ) : undefined
        }
      />

      {teams.length ? (
        <ul className="grid gap-4 sm:grid-cols-2">
          {teams.map((t) => {
            const leads = t.team_members.filter((m) => m.role === "lead").map((m) => names.get(m.user_id));
            return (
              <li key={t.id}>
                <Link
                  href={`/o/${org.slug}/teams/${t.id}`}
                  className="flex h-full flex-col gap-2 rounded-xl border bg-card p-5 hover:border-primary/50"
                >
                  <div className="flex items-center gap-2">
                    <h2 className="font-serif text-2xl">{t.name}</h2>
                    {t.is_private ? <LockIcon className="size-3.5 text-muted-foreground" aria-label="Private" /> : null}
                  </div>
                  {t.department_id ? <Badge variant="secondary">{departmentName.get(t.department_id)}</Badge> : null}
                  {t.description ? <p className="line-clamp-2 text-sm text-muted-foreground">{t.description}</p> : null}
                  <p className="mt-auto text-xs text-muted-foreground">
                    {t.team_members.length} {t.team_members.length === 1 ? "member" : "members"}
                    {leads.length ? ` · led by ${leads.join(", ")}` : ""}
                  </p>
                </Link>
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="rounded-lg border bg-card p-6 text-sm text-muted-foreground">No teams yet.</p>
      )}

      <Card>
        <CardHeader className="flex flex-row items-center justify-between">
          <CardTitle className="font-serif text-xl font-normal">Departments</CardTitle>
          {manageDepartments ? (
            <FormDialog
              label="New department"
              size="sm"
              variant="outline"
              icon={<PlusIcon />}
              title="New department"
              fields={departmentFields(people)}
              action={saveDepartment.bind(null, { orgSlug: org.slug })}
            />
          ) : null}
        </CardHeader>
        <CardContent>
          {departments.length ? (
            <ul className="divide-y rounded-lg border">
              {departments.map((d) => (
                <li key={d.id} className="flex flex-wrap items-center gap-2 p-3">
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-medium">{d.name}</p>
                    <p className="text-xs text-muted-foreground">
                      {d.head_user_id ? `Head: ${names.get(d.head_user_id) ?? "Former member"}` : "No head"}
                      {d.description ? ` · ${d.description}` : ""}
                    </p>
                  </div>
                  {manageDepartments ? (
                    <>
                      <FormDialog
                        label="Edit"
                        size="xs"
                        variant="outline"
                        title={`Edit ${d.name}`}
                        fields={departmentFields(people)}
                        initial={{ name: d.name, description: d.description ?? "", headUserId: d.head_user_id ?? "" }}
                        action={saveDepartment.bind(null, { orgSlug: org.slug, departmentId: d.id })}
                      />
                      <ConfirmButton
                        size="xs"
                        variant="ghost"
                        title={`Delete ${d.name}?`}
                        description="Only possible when no teams or people are in it."
                        confirmLabel="Delete"
                        action={deleteDepartment.bind(null, { orgSlug: org.slug, departmentId: d.id })}
                      >
                        Delete
                      </ConfirmButton>
                    </>
                  ) : null}
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-muted-foreground">No departments yet.</p>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
