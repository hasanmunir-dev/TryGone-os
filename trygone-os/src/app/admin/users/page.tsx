import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { PageHeader } from "@/components/shell/page-header";
import { listUsers } from "@/features/platform/queries";
import { fmtDate } from "@/features/platform/components/format";
import { SearchFilter } from "@/components/filters/controls";
import { ListArea, Results } from "@/components/filters/list";
import { Pagination } from "@/components/filters/pagination";
import { pageParam, textParam } from "@/lib/list-params";

export const metadata: Metadata = { title: "Users" };

export default function AdminUsersPage({ searchParams }: PageProps<"/admin/users">) {
  return (
    <div className="mx-auto max-w-6xl">
      <PageHeader title="Users" description="Every account on TryGone OS." />
      <Suspense fallback={<Skeleton className="h-96 w-full" />}>
        <Users searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

async function Users({ searchParams }: { searchParams: PageProps<"/admin/users">["searchParams"] }) {
  const sp = await searchParams;
  const q = textParam(sp, "q");
  const result = await listUsers({ q, page: pageParam(sp) });

  return (
    <ListArea>
      <SearchFilter value={q} label="Search email or name" />
      <Results>
      <div className="overflow-x-auto rounded-lg border bg-card">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>User</TableHead>
              <TableHead className="text-right">Organizations</TableHead>
              <TableHead>Joined</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {result.rows.length === 0 ? (
              <TableRow>
                <TableCell colSpan={3} className="py-10 text-center text-muted-foreground">
                  No users match.
                </TableCell>
              </TableRow>
            ) : (
              result.rows.map((u) => (
                <TableRow key={u.id}>
                  <TableCell>
                    <Link href={`/admin/users/${u.id}`} className="font-medium hover:underline">
                      {u.full_name ?? u.email}
                    </Link>
                    {u.isPlatformAdmin ? <Badge className="ml-2 border-transparent bg-clay text-white">Platform admin</Badge> : null}
                    {u.full_name ? <div className="text-xs text-muted-foreground">{u.email}</div> : null}
                  </TableCell>
                  <TableCell className="text-right tabular-nums">{u.organizations}</TableCell>
                  <TableCell className="whitespace-nowrap text-muted-foreground">{fmtDate(u.created_at)}</TableCell>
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
