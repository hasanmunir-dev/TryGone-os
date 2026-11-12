import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { SearchIcon } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { PageHeader } from "@/components/shell/page-header";
import { listUsers } from "@/features/platform/queries";
import { fmtDate, Pager } from "@/features/platform/components/format";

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
  const q = typeof sp.q === "string" ? sp.q : "";
  const page = Number(sp.page) || 1;
  const { rows, total, pageSize } = await listUsers({ q, page });
  const href = (p: number) => `/admin/users?${new URLSearchParams({ ...(q ? { q } : {}), ...(p > 1 ? { page: String(p) } : {}) })}`;

  return (
    <>
      <form className="mb-4 flex w-full max-w-sm gap-2" action="/admin/users">
        <Input name="q" defaultValue={q} placeholder="Search email or name" aria-label="Search users" />
        <Button type="submit" variant="outline" size="icon" aria-label="Search">
          <SearchIcon />
        </Button>
      </form>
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
            {rows.length === 0 ? (
              <TableRow>
                <TableCell colSpan={3} className="py-10 text-center text-muted-foreground">
                  No users match.
                </TableCell>
              </TableRow>
            ) : (
              rows.map((u) => (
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
      <Pager page={page} pageSize={pageSize} total={total} href={href} />
    </>
  );
}
