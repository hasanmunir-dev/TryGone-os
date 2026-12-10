import type { Metadata } from "next";
import { Suspense } from "react";
import { Skeleton } from "@/components/ui/skeleton";
import { PageHeader } from "@/components/shell/page-header";
import { TemplateEditorPage } from "@/features/certificates/components/template-editor-page";

export const metadata: Metadata = { title: "Add letter template" };

type Props = PageProps<"/o/[orgSlug]/letters/templates/add">;

export default function AddTemplatePage({ params, searchParams }: Props) {
  return (
    <div className="mx-auto max-w-screen-2xl">
      <PageHeader title="Add a template" description="Saved once and used for every letter you generate from it." />
      <Suspense fallback={<Skeleton className="h-128 w-full" />}>
        <Editor params={params} searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

async function Editor({ params, searchParams }: Props) {
  const { orgSlug } = await params;
  const { upload } = await searchParams;
  return <TemplateEditorPage orgSlug={orgSlug} section="letters" upload={Boolean(upload)} />;
}
