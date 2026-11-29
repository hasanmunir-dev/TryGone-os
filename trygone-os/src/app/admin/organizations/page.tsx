import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { SearchIcon } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Button, buttonVariants } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { PageHeader } from "@/components/shell/page-header";
import { cn } from "@/lib/utils";
import { listOrganizations, type OrgStatusFilter } from "@/features/platform/queries";
import { fmtDate, OrgStatusBadge, Pager } from "@/features/platform/components/format";

export const metadata: Metadata = { title: "Organizations" };

const FILTERS: { value: OrgStatusFilter; label: string }[] = [
  { value: "all", label: "All" },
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
  const q = typeof sp.q === "string" ? sp.q : "";
  const status = (FILTERS.some((f) => f.value === sp.status) ? sp.status : "all") as OrgStatusFilter;
  const page = Number(sp.page) || 1;
  const { rows, total, pageSize } = await listOrganizations({ q, status, page });
  const href = (p: number, s: OrgStatusFilter = status) =>
    `/admin/organizations?${new URLSearchParams({ ...(q ? { q } : {}), ...(s !== "all" ? { status: s } : {}), ...(p > 1 ? { page: String(p) } : {}) })}`;

  return (
    <>
      <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <form className="flex w-full max-w-sm gap-2" action="/admin/organizations">
          <Input name="q" defaultValue={q} placeholder="Search name or address" aria-label="Search organizations" />
          {status !== "all" ? <input type="hidden" name="status" value={status} /> : null}
          <Button type="submit" variant="outline" size="icon" aria-label="Search">
            <SearchIcon />
          </Button>
        </form>
        <nav className="flex gap-1 text-sm">
          {FILTERS.map((f) => (
            <Link
              key={f.value}
              href={href(1, f.value)}
              className={cn("rounded-md px-2.5 py-1", f.value === status ? "bg-secondary text-secondary-foreground" : "text-muted-foreground hover:bg-muted")}
            >
              {f.label}
            </Link>
          ))}
        </nav>
      </div>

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
            {rows.length === 0 ? (
              <TableRow>
                <TableCell colSpan={4} className="py-10 text-center text-muted-foreground">
                  No organizations match.
                </TableCell>
              </TableRow>
            ) : (
              rows.map((o) => (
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
      <Pager page={page} pageSize={pageSize} total={total} href={(p) => href(p)} />
    </>
  );
}
