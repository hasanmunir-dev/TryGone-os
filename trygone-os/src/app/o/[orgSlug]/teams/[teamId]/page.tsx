import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { UserPlusIcon } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { ActionButton } from "@/components/forms/action-button";
import { ConfirmButton } from "@/components/forms/confirm-button";
import { FormDialog } from "@/components/forms/form-dialog";
import { PageHeader } from "@/components/shell/page-header";
import { SearchFilter } from "@/components/filters/controls";
import { ListArea, NoMatches, Results } from "@/components/filters/list";
import { Pagination } from "@/components/filters/pagination";
import { getDirectory } from "@/features/members/directory";
import { addTeamMembers, deleteTeam, removeTeamMember, setTeamRole, updateTeam } from "@/features/teams/actions";
import { DeleteAndLeave } from "@/features/teams/components/delete-and-leave";
import { teamFields } from "@/features/teams/fields";
import { getDepartments, getTeams } from "@/features/teams/queries";
import { getCurrentUser, getInternalOrganization } from "@/lib/auth/dal";
import { matches, pageParam, paginate, textParam } from "@/lib/list-params";
import { can } from "@/lib/permissions/keys";

export const metadata: Metadata = { title: "Team" };

type Props = PageProps<"/o/[orgSlug]/teams/[teamId]">;

export default function TeamPage({ params, searchParams }: Props) {
  return (
    <div className="mx-auto max-w-3xl">
      <Suspense fallback={<Skeleton className="h-96 w-full" />}>
        <Team params={params} searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

async function Team({ params, searchParams }: Props) {
  const [{ orgSlug, teamId }, query] = await Promise.all([params, searchParams]);
  const org = await getInternalOrganization(orgSlug);
  const [teams, departments, people, user] = await Promise.all([
    getTeams(org.id),
    getDepartments(org.id),
    getDirectory(org.id),
    getCurrentUser(),
  ]);
  const team = teams.find((t) => t.id === teamId);
  if (!team) notFound();

  const byId = new Map(people.map((p) => [p.userId, p]));
  const manageAll = can(org, "teams.manage");
  const manage = manageAll || team.team_members.some((m) => m.user_id === user.id && m.role === "lead");
  const candidates = people
    .filter((p) => !p.isExternal && !team.team_members.some((m) => m.user_id === p.userId))
    .map((p) => ({ value: p.userId, label: `${p.name} · ${p.roles}` }));
  const q = textParam(query, "q");
  const page = paginate(
    team.team_members.filter((m) => matches(q, byId.get(m.user_id)?.name, byId.get(m.user_id)?.email)),
    pageParam(query),
  );

  return (
    <div className="space-y-6">
      <Link href={`/o/${org.slug}/teams`} className="text-sm text-muted-foreground hover:text-foreground">
        ← Teams
      </Link>
      <PageHeader
        title={team.name}
        description={team.description ?? undefined}
        actions={
          manage ? (
            <>
              <FormDialog
                label="Edit"
                variant="outline"
                title={`Edit ${team.name}`}
                fields={teamFields(departments)}
                initial={{
                  name: team.name,
                  description: team.description ?? "",
                  departmentId: team.department_id ?? "",
                  isPrivate: team.is_private ? "on" : "",
                }}
                action={updateTeam.bind(null, { teamId: team.id })}
              />
              {manageAll ? (
                <DeleteAndLeave
                  action={deleteTeam.bind(null, { orgSlug: org.slug, teamId: team.id })}
                  name={team.name}
                  backTo={`/o/${org.slug}/teams`}
                />
              ) : null}
            </>
          ) : undefined
        }
      />
      <Card>
        <CardHeader className="flex flex-row items-center justify-between">
          <CardTitle className="font-serif text-xl font-normal">Members</CardTitle>
          {manage && candidates.length ? (
            <FormDialog
              label="Add people"
              size="sm"
              variant="outline"
              icon={<UserPlusIcon />}
              title="Add people to the team"
              fields={[
                { name: "userIds", label: "People", type: "checklist", options: candidates },
                {
                  name: "role",
                  label: "As",
                  type: "select",
                  options: [
                    { value: "member", label: "Member" },
                    { value: "lead", label: "Team lead" },
                  ],
                },
              ]}
              action={addTeamMembers.bind(null, { organizationId: org.id, teamId: team.id })}
              submitLabel="Add"
            />
          ) : null}
        </CardHeader>
        <CardContent>
          {team.team_members.length ? (
            <ListArea>
              <SearchFilter value={q} label="Search members" />
              <Results>
            {page.total ? null : <NoMatches />}
            <ul className="divide-y rounded-lg border empty:hidden">
              {page.rows.map((m) => {
                const person = byId.get(m.user_id);
                return (
                  <li key={m.user_id} className="flex flex-wrap items-center gap-2 p-3">
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-medium">{person?.name ?? "Former member"}</p>
                      <p className="text-xs text-muted-foreground">{person?.email}</p>
                    </div>
                    {m.role === "lead" ? <Badge variant="secondary">Lead</Badge> : null}
                    {manage ? (
                      <>
                        <ActionButton
                          size="xs"
                          variant="outline"
                          action={setTeamRole.bind(null, {
                            teamId: team.id,
                            userId: m.user_id,
                            role: m.role === "lead" ? "member" : "lead",
                          })}
                        >
                          {m.role === "lead" ? "Make member" : "Make lead"}
                        </ActionButton>
                        <ConfirmButton
                          size="xs"
                          variant="ghost"
                          title={`Remove ${person?.name ?? "this person"} from the team?`}
                          description="They lose any project access that came from this team."
                          confirmLabel="Remove"
                          action={removeTeamMember.bind(null, { teamId: team.id, userId: m.user_id })}
                        >
                          Remove
                        </ConfirmButton>
                      </>
                    ) : null}
                  </li>
                );
              })}
            </ul>
                <Pagination {...page} />
              </Results>
            </ListArea>
          ) : (
            <p className="text-sm text-muted-foreground">Nobody is in this team yet.</p>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
