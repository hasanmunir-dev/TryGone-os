import type { Metadata } from "next";
import { Suspense } from "react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { PlusIcon } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Skeleton } from "@/components/ui/skeleton";
import { NoAccess } from "@/components/shell/page-header";
import { KindBadge, ListingStatusBadge } from "@/features/opportunities/components/badges";
import { isListingKind, KIND_CONFIG, LISTING_KINDS } from "@/features/opportunities/kinds";
import { getApplicationCounts, getListings, getOpportunitiesContext } from "@/features/opportunities/queries";
import { formatDate } from "@/lib/format";
import { cn } from "@/lib/utils";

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
  const { orgSlug } = await params;
  const { kind: rawKind } = await searchParams;
  const ctx = await getOpportunitiesContext(orgSlug);
  if (!ctx.canManage) {
    // Reviewers without listing rights start at the applications.
    if (ctx.canReview) redirect(`/o/${ctx.org.slug}/opportunities/applications`);
    return <NoAccess permission="opportunities.manage" />;
  }
  const base = `/o/${ctx.org.slug}/opportunities`;
  const kind = isListingKind(rawKind) ? rawKind : undefined;
  const [listings, counts] = await Promise.all([
    getListings(ctx.org.id, kind),
    ctx.canReview ? getApplicationCounts(ctx.org.id) : Promise.resolve(new Map<string, { total: number; new: number }>()),
  ]);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <nav aria-label="Filter by kind" className="flex flex-wrap gap-1.5">
          {[undefined, ...LISTING_KINDS].map((k) => (
            <Link
              key={k ?? "all"}
              href={k ? `${base}?kind=${k}` : base}
              aria-current={k === kind ? "page" : undefined}
              className={cn(
                "rounded-full border px-3 py-1 text-sm",
                k === kind ? "border-primary bg-primary/5 font-medium" : "text-muted-foreground hover:text-foreground",
              )}
            >
              {k ? KIND_CONFIG[k].plural : "All"}
            </Link>
          ))}
        </nav>
        <Link href={`${base}/new${kind ? `?kind=${kind}` : ""}`} className={buttonVariants()}>
          <PlusIcon data-icon="inline-start" /> New
        </Link>
      </div>

      {listings.length ? (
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
              {listings.map((l) => {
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
      ) : (
        <div className="rounded-xl border border-dashed p-10 text-center">
          <p className="font-serif text-2xl">Nothing here yet</p>
          <p className="mx-auto mt-2 max-w-md text-sm text-muted-foreground">
            Add a career, internship, program or workshop. Once it is published, your website can show it through the API.
          </p>
        </div>
      )}
    </div>
  );
}
