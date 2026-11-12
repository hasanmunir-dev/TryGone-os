import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { PageHeader } from "@/components/shell/page-header";
import { cn } from "@/lib/utils";
import { listAuditLog } from "@/features/platform/queries";
import { fmtDateTime, Pager } from "@/features/platform/components/format";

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
  const type = TYPES.find((t) => t === sp.type);
  const page = Number(sp.page) || 1;
  const { rows, total, pageSize } = await listAuditLog({ targetType: type, page });
  const href = (p: number, t: string | undefined = type) =>
    `/admin/audit?${new URLSearchParams({ ...(t ? { type: t } : {}), ...(p > 1 ? { page: String(p) } : {}) })}`;

  return (
    <>
      <nav className="mb-4 flex flex-wrap gap-1 text-sm">
        {[undefined, ...TYPES].map((t) => (
          <Link
            key={t ?? "all"}
            href={href(1, t)}
            className={cn("rounded-md px-2.5 py-1 capitalize", t === type ? "bg-secondary text-secondary-foreground" : "text-muted-foreground hover:bg-muted")}
          >
            {t ? t.replace("_", " ") : "All"}
          </Link>
        ))}
      </nav>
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
            {rows.length === 0 ? (
              <TableRow>
                <TableCell colSpan={4} className="py-10 text-center text-muted-foreground">Nothing recorded yet.</TableCell>
              </TableRow>
            ) : (
              rows.map((r) => {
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
      <Pager page={page} pageSize={pageSize} total={total} href={(p) => href(p)} />
    </>
  );
}
