import type { Metadata } from "next";
import { Suspense } from "react";
import { Skeleton } from "@/components/ui/skeleton";
import { NoAccess } from "@/components/shell/page-header";
import { ListingForm } from "@/features/opportunities/components/listing-form";
import { isListingKind } from "@/features/opportunities/kinds";
import { getOpportunitiesContext } from "@/features/opportunities/queries";

export const metadata: Metadata = { title: "New listing" };

type Props = PageProps<"/o/[orgSlug]/opportunities/new">;

export default function NewListingPage(props: Props) {
  return (
    <Suspense fallback={<Skeleton className="h-96 w-full" />}>
      <NewListingPageContent {...props} />
    </Suspense>
  );
}

async function NewListingPageContent({ params, searchParams }: Props) {
  const { orgSlug } = await params;
  const { kind } = await searchParams;
  const ctx = await getOpportunitiesContext(orgSlug);
  if (!ctx.canManage) return <NoAccess permission="opportunities.manage" />;
  return (
    <div className="max-w-3xl">
      <ListingForm orgSlug={ctx.org.slug} initialKind={isListingKind(kind) ? kind : "career"} />
    </div>
  );
}
