import type { Metadata } from "next";
import { Suspense } from "react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { PlusIcon } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Skeleton } from "@/components/ui/skeleton";
import { NoAccess } from "@/components/shell/page-header";
import { PillFilter, SearchFilter, SelectFilter } from "@/components/filters/controls";
import { FilterBar, ListArea, NoMatches, Results } from "@/components/filters/list";
import { Pagination } from "@/components/filters/pagination";
import { KindBadge, ListingStatusBadge } from "@/features/opportunities/components/badges";
import { KIND_CONFIG, LISTING_KINDS, LISTING_STATUSES } from "@/features/opportunities/kinds";
import { getApplicationCounts, getListingPage, getOpportunitiesContext } from "@/features/opportunities/queries";
import { formatDate } from "@/lib/format";
import { choiceParam, pageParam, textParam } from "@/lib/list-params";

export const metadata: Metadata = { title: "Opportunities" };

type Props = PageProps<"/o/[orgSlug]/opportunities">;

export default function ListingsPage(props: Props) {
  return (
    <Suspense fallback={<Skeleton className="h-96 w-full" />}>
      <ListingsPageContent {...props} />
    </Suspense>
  );
}

async function ListingsPageContent({ params, searchParams }: Props) {
  const [{ orgSlug }, query] = await Promise.all([params, searchParams]);
  const ctx = await getOpportunitiesContext(orgSlug);
  if (!ctx.canManage) {
    // Reviewers without listing rights start at the applications.
    if (ctx.canReview) redirect(`/o/${ctx.org.slug}/opportunities/applications`);
    return <NoAccess permission="opportunities.manage" />;
  }
  const base = `/o/${ctx.org.slug}/opportunities`;
  const kind = choiceParam(query, "kind", LISTING_KINDS);
  const status = choiceParam(query, "status", Object.keys(LISTING_STATUSES));
  const q = textParam(query, "q");
  const [listings, counts] = await Promise.all([
    getListingPage(ctx.org.id, { kind, status, search: q }, pageParam(query)),
    ctx.canReview ? getApplicationCounts(ctx.org.id) : Promise.resolve(new Map<string, { total: number; new: number }>()),
  ]);

  return (
    <ListArea>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <PillFilter
          name="kind"
          label="Filter by kind"
          value={kind ?? ""}
          options={[{ value: "", label: "All" }, ...LISTING_KINDS.map((k) => ({ value: k, label: KIND_CONFIG[k].plural }))]}
        />
        <Link href={`${base}/new${kind ? `?kind=${kind}` : ""}`} className={buttonVariants()}>
          <PlusIcon data-icon="inline-start" /> New
        </Link>
      </div>
      <FilterBar>
        <SearchFilter value={q} label="Search listings" />
        <SelectFilter
          name="status"
          label="Filter by status"
          value={status ?? ""}
          options={[{ value: "", label: "Any status" }, ...Object.entries(LISTING_STATUSES).map(([value, label]) => ({ value, label }))]}
        />
      </FilterBar>
      <Results>
      {listings.total ? (
        <div className="overflow-x-auto rounded-lg border">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Title</TableHead>
                <TableHead>Kind</TableHead>
                <TableHead>Status</TableHead>
                <TableHead>When</TableHead>
                {ctx.canReview ? <TableHead className="text-right">People</TableHead> : null}
              </TableRow>
            </TableHeader>
            <TableBody>
              {listings.rows.map((l) => {
                const c = counts.get(l.id);
                return (
                  <TableRow key={l.id}>
                    <TableCell>
                      <Link href={`${base}/${l.id}`} className="font-medium hover:underline">
                        {l.title}
                      </Link>
                      <div className="text-xs text-muted-foreground">{l.department ?? l.slug}</div>
                    </TableCell>
                    <TableCell>
                      <KindBadge kind={l.kind} />
                    </TableCell>
                    <TableCell>
                      <ListingStatusBadge status={l.status} availability={l.availability} />
                    </TableCell>
                    <TableCell className="whitespace-nowrap text-muted-foreground">
                      {l.starts_on ? formatDate(l.starts_on) : l.apply_by ? `Apply by ${formatDate(l.apply_by)}` : "Open"}
                    </TableCell>
                    {ctx.canReview ? (
                      <TableCell className="text-right whitespace-nowrap">
                        <Link href={`${base}/applications?listing=${l.id}`} className="hover:underline">
                          {c?.total ?? 0}
                        </Link>
                        {c?.new ? <span className="ml-1.5 text-xs font-medium text-primary">{c.new} new</span> : null}
                      </TableCell>
                    ) : null}
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </div>
      ) : q || kind || status ? (
        <NoMatches />
      ) : (
        <div className="rounded-xl border border-dashed p-10 text-center">
          <p className="font-serif text-2xl">Nothing here yet</p>
          <p className="mx-auto mt-2 max-w-md text-sm text-muted-foreground">
            Add a career, internship, program or workshop. Once it is published, your website can show it through the API.
          </p>
        </div>
      )}
        <Pagination {...listings} />
      </Results>
    </ListArea>
  );
}
