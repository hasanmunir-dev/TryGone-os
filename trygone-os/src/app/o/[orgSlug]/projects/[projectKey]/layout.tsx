import { Suspense } from "react";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { LiveRefresh } from "@/features/projects/components/live-refresh";
import { ProjectTabs } from "@/features/projects/components/project-tabs";
import { PROJECT_STATUSES } from "@/features/projects/meta";
import { getProject } from "@/features/projects/queries";

// The header is for display only: every page below calls getProject() itself,
// which is what enforces access.

export default function ProjectLayout({ children, params }: LayoutProps<"/o/[orgSlug]/projects/[projectKey]">) {
  return (
    <>
      <Suspense fallback={<Skeleton className="mb-5 h-24 w-full" />}>
        <ProjectHeader params={params} />
      </Suspense>
      <Suspense fallback={<Skeleton className="h-96 w-full" />}>{children}</Suspense>
    </>
  );
}

async function ProjectHeader({ params }: { params: Promise<{ orgSlug: string; projectKey: string }> }) {
  const { orgSlug, projectKey } = await params;
  const { org, project, canManage } = await getProject(orgSlug, projectKey);

  return (
    <div>
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <h1 className="font-serif text-3xl">{project.name}</h1>
        <Badge variant="secondary">{project.key}</Badge>
        {project.status !== "active" ? <Badge variant="outline">{PROJECT_STATUSES[project.status]}</Badge> : null}
      </div>
      <ProjectTabs base={`/o/${org.slug}/projects/${project.key}`} canManage={canManage} isClient={org.isExternal} />
      <LiveRefresh projectId={project.id} isClient={org.isExternal} />
    </div>
  );
}
