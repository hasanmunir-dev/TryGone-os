import type { Metadata } from "next";
import { Suspense } from "react";
import { Skeleton } from "@/components/ui/skeleton";
import { ProjectDiscussion } from "@/features/messages/components/project-discussion";

export const metadata: Metadata = { title: "Discussion" };

type Props = PageProps<"/o/[orgSlug]/projects/[projectKey]/discussion">;

export default function DiscussionPage({ params, searchParams }: Props) {
  return (
    <Suspense fallback={<Skeleton className="h-96 w-full" />}>
      <Thread params={params} searchParams={searchParams} />
    </Suspense>
  );
}

async function Thread({ params, searchParams }: Props) {
  const [{ orgSlug, projectKey }, query] = await Promise.all([params, searchParams]);
  const base = `/o/${orgSlug}/projects/${projectKey}/discussion`;

  return (
    // Fills what is left of the screen below the project header.
    <div className="mx-auto flex h-[calc(100dvh-15rem)] min-h-96 max-w-3xl flex-col gap-3">
      <ProjectDiscussion
        orgSlug={orgSlug}
        projectKey={projectKey}
        // Staff start in the team-only thread, so nothing reaches a client by accident.
        internal={query.tab !== "client"}
        tabs={{ team: `${base}?tab=team`, client: `${base}?tab=client` }}
        // The project's name is the page's heading.
        header={{ titleAs: "h2" }}
      />
    </div>
  );
}
