import type { Metadata } from "next";
import { Suspense } from "react";
import { Skeleton } from "@/components/ui/skeleton";
import { Board } from "@/features/projects/components/board";
import { NewTaskDialog } from "@/features/projects/components/new-task-dialog";
import { ProjectProgress } from "@/features/projects/components/project-progress";
import {
  getLabels,
  getProject,
  getProjectPeople,
  getProjectTasks,
  getSprints,
  getStatuses,
} from "@/features/projects/queries";

export const metadata: Metadata = { title: "Board" };

export default function BoardPage({ params }: PageProps<"/o/[orgSlug]/projects/[projectKey]">) {
  return (
    <Suspense fallback={<Skeleton className="h-96 w-full" />}>
      <ProjectBoard params={params} />
    </Suspense>
  );
}

async function ProjectBoard({ params }: { params: PageProps<"/o/[orgSlug]/projects/[projectKey]">["params"] }) {
  const { orgSlug, projectKey } = await params;
  const { org, project, canWrite } = await getProject(orgSlug, projectKey);
  const [statuses, tasks, people, labels, sprints] = await Promise.all([
    getStatuses(project.id),
    getProjectTasks(project.id),
    // Clients are never told who is on the work.
    org.isExternal ? [] : getProjectPeople(project.id).then((all) => all.filter((p) => !p.isExternal)),
    org.isExternal ? [] : getLabels(org.id),
    org.isExternal ? [] : getSprints(project.id),
  ]);
  const defaultStatus = statuses.find((s) => s.category === "unstarted") ?? statuses[0];

  return (
    <div className="space-y-4">
      <ProjectProgress statuses={statuses} tasks={tasks.filter((t) => !t.parent_id)} />
      {canWrite && defaultStatus ? (
        <div className="flex justify-end">
          <NewTaskDialog
            projectId={project.id}
            organizationId={project.organization_id}
            statuses={statuses}
            defaultStatusId={defaultStatus.id}
            people={people}
            canAssign={!org.isExternal}
          />
        </div>
      ) : null}
      <Board
        base={`/o/${org.slug}/projects/${project.key}`}
        projectKey={project.key}
        projectId={project.id}
        organizationId={project.organization_id}
        statuses={statuses}
        tasks={tasks}
        people={people}
        canWrite={canWrite}
        showPeople={!org.isExternal}
        labels={labels}
        sprints={sprints}
      />
    </div>
  );
}
