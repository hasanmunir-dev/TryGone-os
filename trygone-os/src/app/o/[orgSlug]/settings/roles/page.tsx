import type { Metadata } from "next";
import { Suspense } from "react";
import { CheckIcon, MinusIcon } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { PageHeader } from "@/components/shell/page-header";
import { RoleManager } from "@/features/roles/role-manager";
import { getRoleMatrix } from "@/lib/data/organization";
import { can } from "@/lib/permissions/keys";

export const metadata: Metadata = { title: "Roles" };

export default function RolesPage({ params }: PageProps<"/o/[orgSlug]/settings/roles">) {
  return (
    <div className="mx-auto max-w-6xl">
      <PageHeader
        title="Roles and permissions"
        description="What each role can do. Assign roles to people from People. Clients have no organization permissions."
      />
      <Suspense fallback={<Skeleton className="h-128 w-full" />}>
        <Roles params={params} />
      </Suspense>
    </div>
  );
}

async function Roles({ params }: { params: PageProps<"/o/[orgSlug]/settings/roles">["params"] }) {
  const { orgSlug } = await params;
  // Membership-checked, then served from the server cache (tag org:{id}:roles).
  const { org, roles: roleList, grants, catalog } = await getRoleMatrix(orgSlug);

  const granted = new Set(grants);
  const domains = Map.groupBy(catalog, (p) => p.domain);

  return (
    <div className="space-y-4">
      {can(org, "roles.manage") ? <RoleManager org={org} roles={roleList} grants={grants} catalog={catalog} /> : null}
      <div className="flex flex-wrap gap-2">
        {roleList.map((r) => (
          <Badge key={r.id} variant={org.roleKeys.includes(r.key) ? "default" : "outline"} title={r.description ?? undefined}>
            {r.name}
            {org.roleKeys.includes(r.key) ? " · you" : ""}
          </Badge>
        ))}
      </div>
      <div className="overflow-x-auto rounded-lg border bg-card">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead className="sticky left-0 z-10 min-w-56 bg-card">Permission</TableHead>
              {roleList.map((r) => (
                <TableHead key={r.id} className="text-center text-xs whitespace-nowrap">
                  {r.name}
                </TableHead>
              ))}
            </TableRow>
          </TableHeader>
          <TableBody>
            {[...domains.entries()].map(([domain, perms]) => (
              <DomainRows key={domain} domain={domain} perms={perms} roles={roleList} granted={granted} />
            ))}
          </TableBody>
        </Table>
      </div>
    </div>
  );
}

function DomainRows({
  domain,
  perms,
  roles,
  granted,
}: {
  domain: string;
  perms: { key: string; description: string; is_sensitive: boolean }[];
  roles: { id: string; grants_all: boolean }[];
  granted: Set<string>;
}) {
  return (
    <>
      <TableRow className="bg-muted/50 hover:bg-muted/50">
        <TableCell colSpan={roles.length + 1} className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">
          {domain}
        </TableCell>
      </TableRow>
      {perms.map((p) => (
        <TableRow key={p.key}>
          <TableCell className="sticky left-0 z-10 bg-card">
            <div className="text-sm">{p.description}</div>
            <code className="text-xs text-muted-foreground">{p.key}</code>
            {p.is_sensitive ? <Badge variant="outline" className="ml-2 text-[0.65rem]">sensitive</Badge> : null}
          </TableCell>
          {roles.map((r) => {
            const has = r.grants_all || granted.has(`${r.id}:${p.key}`);
            return (
              <TableCell key={r.id} className="text-center">
                {has ? (
                  <CheckIcon className="mx-auto size-4 text-primary" aria-label="granted" />
                ) : (
                  <MinusIcon className="mx-auto size-4 text-muted-foreground/40" aria-label="not granted" />
                )}
              </TableCell>
            );
          })}
        </TableRow>
      ))}
    </>
  );
}
