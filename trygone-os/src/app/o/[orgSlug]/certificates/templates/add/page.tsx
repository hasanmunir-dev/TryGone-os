import type { Metadata } from "next";
import { Suspense } from "react";
import { Skeleton } from "@/components/ui/skeleton";
import { PageHeader } from "@/components/shell/page-header";
import { TemplateEditorPage } from "@/features/certificates/components/template-editor-page";

export const metadata: Metadata = { title: "Add certificate template" };

type Props = PageProps<"/o/[orgSlug]/certificates/templates/add">;

export default function AddTemplatePage({ params }: Props) {
  return (
    <div className="mx-auto max-w-screen-2xl">
      <PageHeader title="Add a template" description="Saved once and used for every certificate you generate from it." />
      <Suspense fallback={<Skeleton className="h-128 w-full" />}>
        <Editor params={params} />
      </Suspense>
    </div>
  );
}

async function Editor({ params }: Pick<Props, "params">) {
  const { orgSlug } = await params;
  return <TemplateEditorPage orgSlug={orgSlug} section="certificates" />;
}
