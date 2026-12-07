import type { Metadata } from "next";
import { Suspense } from "react";
import { Skeleton } from "@/components/ui/skeleton";
import { TemplatesPage } from "@/features/certificates/components/templates-page";

export const metadata: Metadata = { title: "Letter templates" };

type Props = PageProps<"/o/[orgSlug]/letters/templates">;

export default function LetterTemplatesPage({ params, searchParams }: Props) {
  return (
    <div className="mx-auto max-w-5xl">
      <Suspense fallback={<Skeleton className="h-96 w-full" />}>
        <Templates params={params} searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

async function Templates({ params, searchParams }: Props) {
  const [{ orgSlug }, query] = await Promise.all([params, searchParams]);
  return <TemplatesPage orgSlug={orgSlug} section="letters" query={query} />;
}
