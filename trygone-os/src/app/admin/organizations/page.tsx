import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { buttonVariants } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { PageHeader } from "@/components/shell/page-header";
import { PillFilter, SearchFilter } from "@/components/filters/controls";
import { ListArea, Results } from "@/components/filters/list";
import { Pagination } from "@/components/filters/pagination";
import { listOrganizations, type OrgStatusFilter } from "@/features/platform/queries";
import { fmtDate, OrgStatusBadge } from "@/features/platform/components/format";
import { choiceParam, pageParam, textParam } from "@/lib/list-params";

export const metadata: Metadata = { title: "Organizations" };

const FILTERS: { value: Exclude<OrgStatusFilter, "all"> | ""; label: string }[] = [
  { value: "", label: "All" },
  { value: "active", label: "Active" },
  { value: "suspended", label: "Suspended" },
  { value: "archived", label: "Archived" },
];

export default function AdminOrganizationsPage({ searchParams }: PageProps<"/admin/organizations">) {
  return (
    <div className="mx-auto max-w-6xl">
      <PageHeader
        title="Organizations"
        description="Every workspace on TryGone OS."
        actions={
          <Link href="/onboarding" className={buttonVariants()}>
            New organization
          </Link>
        }
      />
      <Suspense fallback={<Skeleton className="h-96 w-full" />}>
        <Organizations searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

async function Organizations({ searchParams }: { searchParams: PageProps<"/admin/organizations">["searchParams"] }) {
  const sp = await searchParams;
  const q = textParam(sp, "q");
  const status = choiceParam(sp, "status", ["active", "suspended", "archived"]);
  const result = await listOrganizations({ q, status, page: pageParam(sp) });

  return (
    <ListArea>
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <SearchFilter value={q} label="Search name or address" />
        <PillFilter name="status" label="Filter by status" value={status ?? ""} options={FILTERS} />
      </div>

      <Results>
      <div className="overflow-x-auto rounded-lg border bg-card">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Organization</TableHead>
              <TableHead className="text-right">Members</TableHead>
              <TableHead>Status</TableHead>
              <TableHead>Created</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {result.rows.length === 0 ? (
              <TableRow>
                <TableCell colSpan={4} className="py-10 text-center text-muted-foreground">
                  No organizations match.
                </TableCell>
              </TableRow>
            ) : (
              result.rows.map((o) => (
                <TableRow key={o.id}>
                  <TableCell>
                    <Link href={`/admin/organizations/${o.id}`} className="font-medium hover:underline">
                      {o.name}
                    </Link>
                    <div className="text-xs text-muted-foreground">/o/{o.slug}</div>
                  </TableCell>
                  <TableCell className="text-right tabular-nums">{o.members}</TableCell>
                  <TableCell>
                    <OrgStatusBadge suspendedAt={o.suspended_at} deletedAt={o.deleted_at} />
                  </TableCell>
                  <TableCell className="whitespace-nowrap text-muted-foreground">{fmtDate(o.created_at)}</TableCell>
                </TableRow>
              ))
            )}
          </TableBody>
        </Table>
      </div>
        <Pagination {...result} />
      </Results>
    </ListArea>
  );
}
