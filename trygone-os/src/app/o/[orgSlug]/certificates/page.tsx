import type { Metadata } from "next";
import { Suspense } from "react";
import { Skeleton } from "@/components/ui/skeleton";
import { DocumentsPage } from "@/features/certificates/components/documents-page";

export const metadata: Metadata = { title: "Certificates" };

type Props = PageProps<"/o/[orgSlug]/certificates">;

export default function CertificatesPage({ params, searchParams }: Props) {
  return (
    <div className="mx-auto max-w-6xl">
      <Suspense fallback={<Skeleton className="h-128 w-full" />}>
        <Documents params={params} searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

async function Documents({ params, searchParams }: Props) {
  const [{ orgSlug }, query] = await Promise.all([params, searchParams]);
  return <DocumentsPage orgSlug={orgSlug} section="certificates" query={query} />;
}
