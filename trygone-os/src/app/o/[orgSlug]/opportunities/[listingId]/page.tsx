import type { Metadata } from "next";
import { Suspense } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { z } from "zod";
import { Skeleton } from "@/components/ui/skeleton";
import { NoAccess } from "@/components/shell/page-header";
import { KindBadge, ListingStatusBadge } from "@/features/opportunities/components/badges";
import { ListingActions } from "@/features/opportunities/components/listing-actions";
import { ListingForm } from "@/features/opportunities/components/listing-form";
import { isListingKind } from "@/features/opportunities/kinds";
import { getApplicationCounts, getListing, getOpportunitiesContext } from "@/features/opportunities/queries";

export const metadata: Metadata = { title: "Listing" };

type Props = PageProps<"/o/[orgSlug]/opportunities/[listingId]">;

export default function ListingPage(props: Props) {
  return (
    <Suspense fallback={<Skeleton className="h-96 w-full" />}>
      <ListingPageContent {...props} />
    </Suspense>
  );
}

async function ListingPageContent({ params }: Props) {
  const { orgSlug, listingId } = await params;
  const ctx = await getOpportunitiesContext(orgSlug);
  if (!ctx.canManage) return <NoAccess permission="opportunities.manage" />;
  if (!z.uuid().safeParse(listingId).success) notFound();

  const [listing, counts] = await Promise.all([
    getListing(ctx.org.id, listingId),
    ctx.canReview ? getApplicationCounts(ctx.org.id) : Promise.resolve(new Map<string, { total: number; new: number }>()),
  ]);
  if (!listing || !isListingKind(listing.kind)) notFound();
  const people = counts.get(listing.id);
  const base = `/o/${ctx.org.slug}/opportunities`;

  // The form edits flat values: facts stored in `details` sit next to the columns.
  const saved = { ...(listing.details as Record<string, unknown>), ...listing };

  return (
    <div className="max-w-3xl space-y-8">
      <header className="space-y-3">
        <div className="flex flex-wrap items-center gap-2">
          <KindBadge kind={listing.kind} />
          <ListingStatusBadge status={listing.status} availability={listing.availability} />
          {ctx.canReview ? (
            <Link href={`${base}/applications?listing=${listing.id}`} className="text-sm text-muted-foreground hover:underline">
              {people?.total ?? 0} {listing.kind === "workshop" ? "registrations" : "applications"}
              {people?.new ? ` · ${people.new} new` : ""}
            </Link>
          ) : null}
        </div>
        <h2 className="font-serif text-2xl">{listing.title}</h2>
        <ListingActions
          orgSlug={ctx.org.slug}
          id={listing.id}
          status={listing.status}
          availability={listing.availability}
          hasApplications={(people?.total ?? 0) > 0}
        />
      </header>
      <ListingForm orgSlug={ctx.org.slug} listingId={listing.id} kind={listing.kind} saved={saved} />
    </div>
  );
}
