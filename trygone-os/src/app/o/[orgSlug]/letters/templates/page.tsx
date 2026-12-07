import type { Metadata } from "next";
import { Suspense } from "react";
import { Skeleton } from "@/components/ui/skeleton";
import { TemplatesPage } from "@/features/certificates/components/templates-page";

export const metadata: Metadata = { title: "Letter templates" };

type Props = PageProps<"/o/[orgSlug]/letters/templates">;

export default function LetterTemplatesPage({ params }: Props) {
  return (
    <div className="mx-auto max-w-5xl">
      <Suspense fallback={<Skeleton className="h-96 w-full" />}>
        <Templates params={params} />
      </Suspense>
    </div>
  );
}

async function Templates({ params }: Pick<Props, "params">) {
  const { orgSlug } = await params;
  return <TemplatesPage orgSlug={orgSlug} section="letters" />;
}
