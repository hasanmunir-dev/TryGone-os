import type { Metadata } from "next";
import { Suspense } from "react";
import { Skeleton } from "@/components/ui/skeleton";
import { DocumentsPage } from "@/features/certificates/components/documents-page";

export const metadata: Metadata = { title: "Certificates" };

type Props = PageProps<"/o/[orgSlug]/certificates">;

export default function CertificatesPage({ params }: Props) {
  return (
    <div className="mx-auto max-w-6xl">
      <Suspense fallback={<Skeleton className="h-128 w-full" />}>
        <Documents params={params} />
      </Suspense>
    </div>
  );
}

async function Documents({ params }: Pick<Props, "params">) {
  const { orgSlug } = await params;
  return <DocumentsPage orgSlug={orgSlug} section="certificates" />;
}
