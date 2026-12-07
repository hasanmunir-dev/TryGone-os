import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { PageHeader } from "@/components/shell/page-header";
import { PillFilter, SearchFilter } from "@/components/filters/controls";
import { ListArea, Results } from "@/components/filters/list";
import { Pagination } from "@/components/filters/pagination";
import { choiceParam, pageParam, textParam } from "@/lib/list-params";
import { listAuditLog } from "@/features/platform/queries";
import { fmtDateTime } from "@/features/platform/components/format";

export const metadata: Metadata = { title: "Audit log" };

const TYPES = ["organization", "user", "platform_admin", "email", "system"] as const;

export default function AdminAuditPage({ searchParams }: PageProps<"/admin/audit">) {
  return (
    <div className="mx-auto max-w-6xl">
      <PageHeader title="Audit log" description="Every platform admin action. Entries can't be edited or deleted, even by admins." />
      <Suspense fallback={<Skeleton className="h-96 w-full" />}>
        <Audit searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

function targetHref(type: string, id: string | null) {
  if (!id) return null;
  if (type === "organization") return `/admin/organizations/${id}`;
  if (type === "user" || type === "platform_admin") return `/admin/users/${id}`;
  return null;
}

async function Audit({ searchParams }: { searchParams: PageProps<"/admin/audit">["searchParams"] }) {
  const sp = await searchParams;
  const type = choiceParam(sp, "type", TYPES);
  const q = textParam(sp, "q");
  const result = await listAuditLog({ targetType: type, search: q, page: pageParam(sp) });

  return (
    <ListArea>
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <SearchFilter value={q} label="Search admin, action or text" />
        <PillFilter
          name="type"
          label="Filter by target"
          className="capitalize"
          value={type ?? ""}
          options={[{ value: "", label: "All" }, ...TYPES.map((t) => ({ value: t, label: t.replace("_", " ") }))]}
        />
      </div>
      <Results>
      <div className="overflow-x-auto rounded-lg border bg-card">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>When (UTC)</TableHead>
              <TableHead>Admin</TableHead>
              <TableHead>Action</TableHead>
              <TableHead>What happened</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {result.rows.length === 0 ? (
              <TableRow>
                <TableCell colSpan={4} className="py-10 text-center text-muted-foreground">{q || type ? "Nothing matches these filters." : "Nothing recorded yet."}</TableCell>
              </TableRow>
            ) : (
              result.rows.map((r) => {
                const link = targetHref(r.target_type, r.target_id);
                return (
                  <TableRow key={r.id}>
                    <TableCell className="whitespace-nowrap text-muted-foreground">{fmtDateTime(r.created_at)}</TableCell>
                    <TableCell className="max-w-48 truncate">{r.actor_email}</TableCell>
                    <TableCell><code className="text-xs">{r.action}</code></TableCell>
                    <TableCell className="whitespace-normal">
                      {link ? <Link href={link} className="hover:underline">{r.summary}</Link> : r.summary}
                      {r.details && typeof r.details === "object" && "reason" in r.details ? (
                        <div className="text-xs text-muted-foreground">Reason: {String((r.details as { reason?: unknown }).reason)}</div>
                      ) : null}
                    </TableCell>
                  </TableRow>
                );
              })
            )}
          </TableBody>
        </Table>
      </div>
        <Pagination {...result} />
      </Results>
    </ListArea>
  );
}
