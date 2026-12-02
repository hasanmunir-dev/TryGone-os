import { Suspense } from "react";
import { Skeleton } from "@/components/ui/skeleton";
import { PageHeader } from "@/components/shell/page-header";
import { OpportunityTabs } from "@/features/opportunities/components/opportunity-tabs";
import { getOpportunitiesContext } from "@/features/opportunities/queries";

// Tabs are for display only: each page checks access itself.

export default function OpportunitiesLayout({ children, params }: LayoutProps<"/o/[orgSlug]/opportunities">) {
  return (
    <div className="mx-auto max-w-6xl">
      <PageHeader
        title="Opportunities"
        description="Careers, internships, programs and workshops, published to your websites through the API."
      />
      <Suspense fallback={<Skeleton className="mb-5 h-10 w-full" />}>
        <Tabs params={params} />
      </Suspense>
      <Suspense fallback={<Skeleton className="h-96 w-full" />}>{children}</Suspense>
    </div>
  );
}

async function Tabs({ params }: { params: Promise<{ orgSlug: string }> }) {
  const { orgSlug } = await params;
  const ctx = await getOpportunitiesContext(orgSlug);
  const base = `/o/${ctx.org.slug}/opportunities`;
  return (
    <OpportunityTabs
      tabs={[
        ...(ctx.canManage ? [{ href: base, label: "Listings", exact: true }] : []),
        ...(ctx.canReview ? [{ href: `${base}/applications`, label: "Applications" }] : []),
        ...(ctx.canKeys || ctx.canManage ? [{ href: `${base}/api`, label: "API access" }] : []),
      ]}
    />
  );
}
