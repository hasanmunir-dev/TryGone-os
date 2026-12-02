import type { Metadata } from "next";
import { Suspense } from "react";
import Link from "next/link";
import { PaperclipIcon } from "lucide-react";
import { z } from "zod";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Skeleton } from "@/components/ui/skeleton";
import { NoAccess } from "@/components/shell/page-header";
import { ApplicationStatusBadge, KindBadge } from "@/features/opportunities/components/badges";
import { APPLICATION_STATUSES, isListingKind, KIND_CONFIG, LISTING_KINDS } from "@/features/opportunities/kinds";
import { APPLICATION_PAGE, getApplications, getListings, getOpportunitiesContext } from "@/features/opportunities/queries";
import { getViewerTimeZone } from "@/lib/data/time-zone";
import { formatDate } from "@/lib/format";
import { cn } from "@/lib/utils";

export const metadata: Metadata = { title: "Applications" };

type Props = PageProps<"/o/[orgSlug]/opportunities/applications">;

export default function ApplicationsPage(props: Props) {
  return (
    <Suspense fallback={<Skeleton className="h-96 w-full" />}>
      <ApplicationsPageContent {...props} />
    </Suspense>
  );
}

async function ApplicationsPageContent({ params, searchParams }: Props) {
  const { orgSlug } = await params;
  const query = await searchParams;
  const ctx = await getOpportunitiesContext(orgSlug);
  if (!ctx.canReview) return <NoAccess permission="opportunities.applications" />;

  const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);
  const kind = isListingKind(one(query.kind)) ? (one(query.kind) as string) : undefined;
  const status = (APPLICATION_STATUSES as readonly string[]).includes(one(query.status) ?? "") ? one(query.status) : undefined;
  const listingId = z.uuid().safeParse(one(query.listing)).success ? one(query.listing) : undefined;
  const page = Math.max(Number(one(query.page)) || 0, 0);

  const [{ rows, total }, listings, timeZone] = await Promise.all([
    getApplications(ctx.org.id, { kind, status, listingId, page }),
    getListings(ctx.org.id),
    getViewerTimeZone(ctx.org.id),
  ]);
  const base = `/o/${ctx.org.slug}/opportunities/applications`;
  const link = (changes: Record<string, string | undefined>) => {
    const merged = { kind, status, listing: listingId, ...changes };
    const qs = Object.entries(merged)
      .filter(([, v]) => v)
      .map(([k, v]) => `${k}=${encodeURIComponent(String(v))}`)
      .join("&");
    return qs ? `${base}?${qs}` : base;
  };
  const listing = listings.find((l) => l.id === listingId);

  const pill = (active: boolean) =>
    cn("rounded-full border px-3 py-1 text-sm", active ? "border-primary bg-primary/5 font-medium" : "text-muted-foreground hover:text-foreground");

  return (
    <div className="space-y-4">
      <div className="space-y-2">
        <nav aria-label="Filter by kind" className="flex flex-wrap gap-1.5">
          {[undefined, ...LISTING_KINDS].map((k) => (
            <Link key={k ?? "all"} href={link({ kind: k, page: undefined })} className={pill(k === kind)}>
              {k ? KIND_CONFIG[k].people : "Everyone"}
            </Link>
          ))}
        </nav>
        <nav aria-label="Filter by status" className="flex flex-wrap gap-1.5">
          {[undefined, ...APPLICATION_STATUSES].map((s) => (
            <Link key={s ?? "any"} href={link({ status: s, page: undefined })} className={pill(s === status)}>
              {s ? (kind && isListingKind(kind) ? KIND_CONFIG[kind].statusLabels[s] : KIND_CONFIG.career.statusLabels[s]) : "Any status"}
            </Link>
          ))}
        </nav>
        {listing ? (
          <p className="text-sm text-muted-foreground">
            Only for <span className="font-medium text-foreground">{listing.title}</span> ·{" "}
            <Link href={link({ listing: undefined, page: undefined })} className="underline">
              show all
            </Link>
          </p>
        ) : null}
      </div>

      {rows.length ? (
        <div className="overflow-x-auto rounded-lg border">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Name</TableHead>
                <TableHead>For</TableHead>
                <TableHead>Status</TableHead>
                <TableHead>Received</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map((a) => (
                <TableRow key={a.id}>
                  <TableCell>
                    <Link href={`${base}/${a.id}`} className="font-medium hover:underline">
                      {a.full_name}
                    </Link>
                    {a.resume_url ? <PaperclipIcon aria-label="Has a CV" className="ml-1.5 inline size-3.5 text-muted-foreground" /> : null}
                    <div className="text-xs text-muted-foreground">{a.email}</div>
                  </TableCell>
                  <TableCell>
                    <div>{a.listing?.title ?? "—"}</div>
                    {a.listing ? <KindBadge kind={a.listing.kind} /> : null}
                  </TableCell>
                  <TableCell>
                    <ApplicationStatusBadge kind={a.listing?.kind ?? "career"} status={a.status} />
                  </TableCell>
                  <TableCell className="whitespace-nowrap text-muted-foreground">{formatDate(a.created_at, timeZone)}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      ) : (
        <p className="rounded-xl border border-dashed p-10 text-center text-sm text-muted-foreground">
          Nobody has applied yet{kind || status || listing ? " for this selection" : ""}.
        </p>
      )}

      {total > APPLICATION_PAGE ? (
        <div className="flex items-center justify-between text-sm text-muted-foreground">
          <span>
            {page * APPLICATION_PAGE + 1}–{Math.min((page + 1) * APPLICATION_PAGE, total)} of {total}
          </span>
          <span className="flex gap-3">
            {page > 0 ? (
              <Link className="underline" href={link({ page: String(page - 1) })}>
                Previous
              </Link>
            ) : null}
            {(page + 1) * APPLICATION_PAGE < total ? (
              <Link className="underline" href={link({ page: String(page + 1) })}>
                Next
              </Link>
            ) : null}
          </span>
        </div>
      ) : null}
    </div>
  );
}
