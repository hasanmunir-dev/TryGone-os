import type { Metadata } from "next";
import { Suspense } from "react";
import Link from "next/link";
import { PaperclipIcon } from "lucide-react";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Skeleton } from "@/components/ui/skeleton";
import { NoAccess } from "@/components/shell/page-header";
import { PillFilter, SearchFilter, SelectFilter } from "@/components/filters/controls";
import { FilterBar, ListArea, Results } from "@/components/filters/list";
import { Pagination } from "@/components/filters/pagination";
import { ApplicationStatusBadge, KindBadge } from "@/features/opportunities/components/badges";
import { APPLICATION_STATUSES, KIND_CONFIG, LISTING_KINDS } from "@/features/opportunities/kinds";
import { getApplications, getListings, getOpportunitiesContext } from "@/features/opportunities/queries";
import { getViewerTimeZone } from "@/lib/data/time-zone";
import { formatDate } from "@/lib/format";
import { choiceParam, idParam, pageParam, textParam } from "@/lib/list-params";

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

  const kind = choiceParam(query, "kind", LISTING_KINDS);
  const status = choiceParam(query, "status", APPLICATION_STATUSES);
  const listingId = idParam(query, "listing");
  const q = textParam(query, "q");

  const [applications, listings, timeZone] = await Promise.all([
    getApplications(ctx.org.id, { kind, status, listingId, search: q }, pageParam(query)),
    getListings(ctx.org.id),
    getViewerTimeZone(ctx.org.id),
  ]);
  const base = `/o/${ctx.org.slug}/opportunities/applications`;
  const statusLabels = KIND_CONFIG[kind ?? "career"].statusLabels;

  return (
    <ListArea>
      <div className="space-y-2">
        <PillFilter
          name="kind"
          label="Filter by kind"
          value={kind ?? ""}
          options={[{ value: "", label: "Everyone" }, ...LISTING_KINDS.map((k) => ({ value: k, label: KIND_CONFIG[k].people }))]}
        />
        <PillFilter
          name="status"
          label="Filter by status"
          value={status ?? ""}
          options={[{ value: "", label: "Any status" }, ...APPLICATION_STATUSES.map((s) => ({ value: s, label: statusLabels[s] }))]}
        />
        <FilterBar>
          <SearchFilter value={q} label="Search name or email" />
          <SelectFilter
            name="listing"
            label="Filter by listing"
            className="w-64"
            value={listingId ?? ""}
            options={[{ value: "", label: "All listings" }, ...listings.map((l) => ({ value: l.id, label: l.title }))]}
          />
        </FilterBar>
      </div>

      <Results>
        {applications.total ? (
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
                {applications.rows.map((a) => (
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
            {kind || status || listingId || q ? "Nothing matches these filters." : "Nobody has applied yet."}
          </p>
        )}
        <Pagination {...applications} />
      </Results>
    </ListArea>
  );
}
