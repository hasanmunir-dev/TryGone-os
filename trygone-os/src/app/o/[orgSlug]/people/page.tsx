import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { PageHeader } from "@/components/shell/page-header";
import { UserAvatar } from "@/components/shell/user-avatar";
import { SearchFilter, SelectFilter } from "@/components/filters/controls";
import { FilterBar, ListArea, NoMatches, Results } from "@/components/filters/list";
import { Pagination } from "@/components/filters/pagination";
import { InviteForm } from "@/features/members/components/invite-form";
import { InvitationActions, MemberRoleSelect, RemoveMemberButton } from "@/features/members/components/member-controls";
import { getManagedProjects, getMembers, getPendingInvitations, getRoleOptions } from "@/features/members/queries";
import { getCurrentUser, getInternalOrganization } from "@/lib/auth/dal";
import { getViewerTimeZone } from "@/lib/data/time-zone";
import { formatDate } from "@/lib/format";
import { choiceParam, idParam, matches, pageParam, paginate, textParam } from "@/lib/list-params";
import { can } from "@/lib/permissions/keys";

export const metadata: Metadata = { title: "People" };

export default function PeoplePage({ params, searchParams }: PageProps<"/o/[orgSlug]/people">) {
  return (
    <div className="mx-auto max-w-5xl">
      <PageHeader title="People" description="Invite people, set their roles and manage access." />
      <Suspense fallback={<Skeleton className="h-128 w-full" />}>
        <People params={params} searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

async function People({ params, searchParams }: PageProps<"/o/[orgSlug]/people">) {
  const [{ orgSlug }, query] = await Promise.all([params, searchParams]);
  const [org, user] = await Promise.all([getInternalOrganization(orgSlug), getCurrentUser()]);
  const canInvite = can(org, "members.invite");
  const [roles, members, invitations, projects, timeZone] = await Promise.all([
    getRoleOptions(org),
    getMembers(org.id),
    canInvite ? getPendingInvitations(org.id) : [],
    canInvite ? getManagedProjects(org) : [],
    getViewerTimeZone(org.id),
  ]);
  const roleName = new Map(roles.map((r) => [r.id, r.name]));
  const asText = (value: string | string[] | undefined) => (typeof value === "string" ? value : undefined);
  // `role` and `project` already fill in the invite form, so these differ.
  const q = textParam(query, "q");
  const memberRole = idParam(query, "memberRole");
  const memberStatus = choiceParam(query, "status", ["active", "suspended"]);
  const memberPage = paginate(
    members.filter(
      (m) =>
        matches(q, m.name, m.email, m.memberNumber) &&
        (!memberRole || m.roleIds.includes(memberRole)) &&
        (!memberStatus || m.status === memberStatus),
    ),
    pageParam(query),
  );
  const invitePage = paginate(invitations, pageParam(query, "invitesPage"), 10);

  return (
    <div className="space-y-6">
      {canInvite ? (
        <Card>
          <CardHeader>
            <CardTitle className="font-serif text-xl font-normal">Invite people</CardTitle>
            <CardDescription>They get a single-use link by email. You can also copy it and share it yourself.</CardDescription>
          </CardHeader>
          <CardContent>
            <InviteForm
              // Arriving from a letter fills in the address.
              key={asText(query.email) ?? ""}
              defaultEmail={asText(query.email)?.slice(0, 320)}
              orgSlug={org.slug}
              roles={roles}
              projects={projects}
              defaultRoleKey={asText(query.role)}
              defaultProjectId={asText(query.project)}
            />
          </CardContent>
        </Card>
      ) : null}

      {invitations.length ? (
        <Card>
          <CardHeader>
            <CardTitle className="font-serif text-xl font-normal">Pending invitations</CardTitle>
          </CardHeader>
          <CardContent className="group/list">
            <div className="overflow-x-auto rounded-lg border">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Email</TableHead>
                    <TableHead>Role</TableHead>
                    <TableHead>Expires</TableHead>
                    <TableHead />
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {invitePage.rows.map((i) => (
                    <TableRow key={i.id}>
                      <TableCell className="font-medium">{i.email}</TableCell>
                      <TableCell>{i.roleIds.map((id) => roleName.get(id)).join(", ")}</TableCell>
                      <TableCell className="whitespace-nowrap">
                        {i.expired ? <Badge variant="destructive">Expired</Badge> : formatDate(i.expiresAt, timeZone)}
                      </TableCell>
                      <TableCell className="min-w-64 text-right">
                        <InvitationActions orgSlug={org.slug} invitationId={i.id} email={i.email} />
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
            <Pagination {...invitePage} param="invitesPage" />
          </CardContent>
        </Card>
      ) : null}

      <Card>
        <CardHeader>
          <CardTitle className="font-serif text-xl font-normal">Members</CardTitle>
          <CardDescription>
            {members.length} {members.length === 1 ? "person" : "people"}. The last owner can&apos;t be demoted or removed.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <ListArea>
            <FilterBar>
              <SearchFilter value={q} label="Search name, email or ID" />
              <SelectFilter
                name="memberRole"
                label="Filter by role"
                value={memberRole ?? ""}
                options={[{ value: "", label: "All roles" }, ...roles.map((r) => ({ value: r.id, label: r.name }))]}
              />
              <SelectFilter
                name="status"
                label="Filter by status"
                value={memberStatus ?? ""}
                options={[
                  { value: "", label: "Any status" },
                  { value: "active", label: "Active" },
                  { value: "suspended", label: "Suspended" },
                ]}
              />
            </FilterBar>
            <Results>
          {memberPage.total ? (
          <div className="overflow-x-auto rounded-lg border">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Person</TableHead>
                  <TableHead>ID</TableHead>
                  <TableHead>Role</TableHead>
                  <TableHead>Joined</TableHead>
                  <TableHead />
                </TableRow>
              </TableHeader>
              <TableBody>
                {memberPage.rows.map((m) => (
                  <TableRow key={m.membershipId}>
                    <TableCell>
                      <div className="flex items-center gap-3">
                        <UserAvatar name={m.name} email={m.email} path={m.avatarPath} />
                        <div className="min-w-0">
                          <div className="font-medium">
                            {m.status === "active" && m.memberNumber !== null ? (
                              <Link href={`/o/${org.slug}/people/${m.userId}`} className="hover:underline">
                                {m.name ?? m.email}
                              </Link>
                            ) : (
                              (m.name ?? m.email)
                            )}
                            {m.userId === user.id ? <span className="text-muted-foreground"> (you)</span> : null}
                            {m.status !== "active" ? (
                              <Badge variant="outline" className="ml-2 capitalize">
                                {m.status}
                              </Badge>
                            ) : null}
                          </div>
                          {m.name ? <div className="text-xs text-muted-foreground">{m.email}</div> : null}
                        </div>
                      </div>
                    </TableCell>
                    <TableCell className="tabular-nums">{m.memberNumber ?? "—"}</TableCell>
                    <TableCell>
                      {can(org, "roles.assign") && m.status === "active" && m.userId !== user.id ? (
                        <MemberRoleSelect
                          orgSlug={org.slug}
                          membershipId={m.membershipId}
                          current={m.roleIds[0] ?? ""}
                          roles={roles}
                          label={m.email}
                        />
                      ) : (
                        <span className="text-sm">{m.roleIds.map((id) => roleName.get(id)).join(", ") || "—"}</span>
                      )}
                      {m.roleIds.length > 1 ? (
                        <div className="mt-1 text-xs text-muted-foreground">
                          Also: {m.roleIds.slice(1).map((id) => roleName.get(id)).join(", ")}
                        </div>
                      ) : null}
                    </TableCell>
                    <TableCell className="whitespace-nowrap text-muted-foreground">{formatDate(m.joinedAt, timeZone)}</TableCell>
                    <TableCell className="text-right">
                      {can(org, "members.manage") && m.userId !== user.id ? (
                        <RemoveMemberButton orgSlug={org.slug} membershipId={m.membershipId} email={m.email} />
                      ) : null}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
          ) : (
            <NoMatches />
          )}
              <Pagination {...memberPage} />
            </Results>
          </ListArea>
        </CardContent>
      </Card>
    </div>
  );
}
