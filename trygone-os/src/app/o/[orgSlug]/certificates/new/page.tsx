import type { Metadata } from "next";
import { Suspense } from "react";
import { Skeleton } from "@/components/ui/skeleton";
import { PageHeader } from "@/components/shell/page-header";
import { GeneratePage } from "@/features/certificates/components/generate-page";

export const metadata: Metadata = { title: "Generate certificates" };

type Props = PageProps<"/o/[orgSlug]/certificates/new">;

export default function NewCertificatePage({ params, searchParams }: Props) {
  return (
    <div className="mx-auto max-w-screen-2xl">
      <PageHeader
        title="Generate certificates"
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
  return <GeneratePage orgSlug={orgSlug} section="certificates" query={query} />;
}
