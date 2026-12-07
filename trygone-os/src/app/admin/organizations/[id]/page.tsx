import Link from "next/link";
import { Suspense } from "react";
import { notFound } from "next/navigation";
import { ArchiveIcon, ArchiveRestoreIcon, ExternalLinkIcon, PauseCircleIcon, PlayCircleIcon } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { getOrganizationDetail } from "@/features/platform/queries";
import { SearchFilter, SelectFilter } from "@/components/filters/controls";
import { FilterBar, ListArea, NoMatches, Results } from "@/components/filters/list";
import { Pagination } from "@/components/filters/pagination";
import { choiceParam, matches, pageParam, paginate, textParam } from "@/lib/list-params";
import {
  archiveOrganization,
  reactivateOrganization,
  removeMember,
  restoreOrganization,
  suspendOrganization,
} from "@/features/platform/actions";
import { AdminActionButton } from "@/features/platform/components/admin-action-button";
import { AddMemberForm, MemberRoleSelect, RenameOrganizationForm } from "@/features/platform/components/org-member-controls";
import { fmtDate, fmtDateTime, OrgStatusBadge } from "@/features/platform/components/format";

export default function AdminOrganizationPage({ params, searchParams }: PageProps<"/admin/organizations/[id]">) {
  return (
    <div className="mx-auto max-w-6xl">
      <Suspense fallback={<Skeleton className="h-96 w-full" />}>
        <Organization params={params} searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

async function Organization({ params, searchParams }: PageProps<"/admin/organizations/[id]">) {
  const [{ id }, query] = await Promise.all([params, searchParams]);
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const detail = await getOrganizationDetail(id);
  if (!detail) notFound();
  const { org, members, roles, pendingInvitations, audit } = detail;
  const active = members.filter((m) => m.status === "active");
  const roleOptions = roles.map((r) => ({ key: r.key, name: r.name }));
  const q = textParam(query, "q");
  const status = choiceParam(query, "status", ["active", "suspended", "removed"]);
  const memberPage = paginate(
    members.filter((m) => matches(q, m.name, m.email) && (!status || m.status === status)),
    pageParam(query),
  );
  const history = paginate(audit, pageParam(query, "historyPage"), 10);

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <Link href="/admin/organizations" className="text-sm text-muted-foreground hover:text-foreground">
            ← Organizations
          </Link>
          <h1 className="mt-1 flex flex-wrap items-center gap-3 font-serif text-3xl">
            {org.name} <OrgStatusBadge suspendedAt={org.suspended_at} deletedAt={org.deleted_at} />
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            /o/{org.slug} · created {fmtDate(org.created_at)} · {active.length} active member{active.length === 1 ? "" : "s"} ·{" "}
            {pendingInvitations} pending invitation{pendingInvitations === 1 ? "" : "s"}
          </p>
          {org.suspended_at ? (
            <p className="mt-2 text-sm text-destructive">
              Suspended {fmtDateTime(org.suspended_at)}
              {org.suspended_reason ? `: ${org.suspended_reason}` : ""}
            </p>
          ) : null}
        </div>
        <div className="flex flex-wrap gap-2">
          {!org.suspended_at && !org.deleted_at ? (
            <Link
              href={`/o/${org.slug}`}
              className="inline-flex h-7 items-center gap-1 rounded-md px-2.5 text-[0.8rem] text-muted-foreground hover:bg-muted"
              title="Open this workspace as super admin"
            >
              <ExternalLinkIcon className="size-3.5" /> Open workspace
            </Link>
          ) : null}
          {org.suspended_at ? (
            <AdminActionButton
              action={reactivateOrganization}
              payload={{ orgId: org.id }}
              label="Reactivate"
              icon={<PlayCircleIcon />}
              title={`Reactivate ${org.name}?`}
              description="Members regain access immediately."
            />
          ) : (
            <AdminActionButton
              action={suspendOrganization}
              payload={{ orgId: org.id }}
              label="Suspend"
              icon={<PauseCircleIcon />}
              destructive
              title={`Suspend ${org.name}?`}
              description="Every member, including owners, is locked out of this organization and its data until you reactivate it. Nothing is deleted."
              field={{ name: "reason", label: "Reason", placeholder: "e.g. unpaid invoice, abuse report #123", hint: "Recorded in the audit log." }}
            />
          )}
          {org.deleted_at ? (
            <AdminActionButton
              action={restoreOrganization}
              payload={{ orgId: org.id }}
              label="Restore"
              icon={<ArchiveRestoreIcon />}
              title={`Restore ${org.name}?`}
              description="The organization becomes visible to its members again (unless it is also suspended)."
            />
          ) : (
            <AdminActionButton
              action={archiveOrganization}
              payload={{ orgId: org.id }}
              label="Archive"
              icon={<ArchiveIcon />}
              destructive
              title={`Archive ${org.name}?`}
              description="Hides the organization from everyone, like deleting it, but keeps all its data so it can be restored."
              field={{ name: "confirmSlug", label: `Type ${org.slug} to confirm`, mustEqual: org.slug }}
            />
          )}
        </div>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="font-serif text-xl font-normal">Profile</CardTitle>
          <CardDescription>Time zone {org.timezone}{org.website ? ` · ${org.website}` : ""}</CardDescription>
        </CardHeader>
        <CardContent>
          <RenameOrganizationForm orgId={org.id} name={org.name} />
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="font-serif text-xl font-normal">Members</CardTitle>
          <CardDescription>
            Changing a role here takes effect immediately. The last owner can&apos;t be demoted or removed.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-5">
          <AddMemberForm orgId={org.id} roles={roleOptions} />
          <ListArea>
            <FilterBar>
              <SearchFilter value={q} label="Search members" />
              <SelectFilter
                name="status"
                label="Filter by status"
                value={status ?? ""}
                options={[
                  { value: "", label: "Any status" },
                  { value: "active", label: "Active" },
                  { value: "suspended", label: "Suspended" },
                  { value: "removed", label: "Removed" },
                ]}
              />
            </FilterBar>
            <Results>
          {memberPage.total ? null : <NoMatches />}
          <div className="overflow-x-auto rounded-lg border">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Member</TableHead>
                  <TableHead>Role</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead>Joined</TableHead>
                  <TableHead />
                </TableRow>
              </TableHeader>
              <TableBody>
                {memberPage.rows.map((m) => (
                  <TableRow key={m.membershipId} className={m.status !== "active" ? "opacity-60" : undefined}>
                    <TableCell>
                      <Link href={`/admin/users/${m.userId}`} className="font-medium hover:underline">
                        {m.name ?? m.email}
                      </Link>
                      {m.name ? <div className="text-xs text-muted-foreground">{m.email}</div> : null}
                    </TableCell>
                    <TableCell>
                      {m.status === "active" ? (
                        <MemberRoleSelect
                          orgId={org.id}
                          membershipId={m.membershipId}
                          current={m.roles[0]?.key ?? ""}
                          roles={roleOptions}
                        />
                      ) : (
                        <span className="text-sm text-muted-foreground">{m.roles.map((r) => r.name).join(", ") || "—"}</span>
                      )}
                      {m.roles.length > 1 ? (
                        <div className="mt-1 text-xs text-muted-foreground">Also: {m.roles.slice(1).map((r) => r.name).join(", ")}</div>
                      ) : null}
                    </TableCell>
                    <TableCell>
                      <Badge variant={m.status === "active" ? "secondary" : "outline"} className="capitalize">
                        {m.status}
                      </Badge>
                    </TableCell>
                    <TableCell className="whitespace-nowrap text-muted-foreground">{fmtDate(m.joinedAt)}</TableCell>
                    <TableCell className="text-right">
                      {m.status === "active" ? (
                        <AdminActionButton
                          action={removeMember}
                          payload={{ orgId: org.id, membershipId: m.membershipId }}
                          label="Remove"
                          variant="ghost"
                          size="xs"
                          destructive
                          title={`Remove ${m.email}?`}
                          description={`They lose access to ${org.name} immediately. Their account and other organizations are unaffected.`}
                        />
                      ) : null}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
              <Pagination {...memberPage} />
            </Results>
          </ListArea>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="font-serif text-xl font-normal">Admin history</CardTitle>
        </CardHeader>
        <CardContent className="group/list">
          {audit.length ? (
            <ul className="divide-y text-sm">
              {history.rows.map((a) => (
                <li key={a.id} className="flex flex-col py-2 sm:flex-row sm:justify-between">
                  <span>{a.summary}</span>
                  <span className="text-xs text-muted-foreground">
                    {a.actor_email} · {fmtDateTime(a.created_at)}
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-muted-foreground">No platform admin actions on this organization yet.</p>
          )}
          <Pagination {...history} param="historyPage" />
        </CardContent>
      </Card>
    </div>
  );
}
