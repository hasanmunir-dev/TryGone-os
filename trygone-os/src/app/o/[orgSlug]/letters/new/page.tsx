import type { Metadata } from "next";
import { Suspense } from "react";
import { Skeleton } from "@/components/ui/skeleton";
import { PageHeader } from "@/components/shell/page-header";
import { GeneratePage } from "@/features/certificates/components/generate-page";

export const metadata: Metadata = { title: "Generate letters" };

type Props = PageProps<"/o/[orgSlug]/letters/new">;

export default function NewLetterPage({ params, searchParams }: Props) {
  return (
    <div className="mx-auto max-w-screen-2xl">
      <PageHeader
        title="Generate letters"
        description="Choose who they are for, fill in the details and check the preview."
      />
      <Suspense fallback={<Skeleton className="h-128 w-full" />}>
        <Generator params={params} searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

async function Generator({ params, searchParams }: Props) {
  const [{ orgSlug }, query] = await Promise.all([params, searchParams]);
  return <GeneratePage orgSlug={orgSlug} section="letters" query={query} />;
}
