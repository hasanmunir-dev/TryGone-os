import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { AssigneeStack, DueDate, PriorityLabel, TypeIcon } from "@/features/projects/components/task-bits";
import { getProject, getProjectPeople, getProjectTasks, getStatuses } from "@/features/projects/queries";

export const metadata: Metadata = { title: "Task list" };

export default function ListPage({ params }: PageProps<"/o/[orgSlug]/projects/[projectKey]/list">) {
  return (
    <Suspense fallback={<Skeleton className="h-96 w-full" />}>
      <TaskList params={params} />
    </Suspense>
  );
}

async function TaskList({ params }: { params: PageProps<"/o/[orgSlug]/projects/[projectKey]/list">["params"] }) {
  const { orgSlug, projectKey } = await params;
  const { org, project } = await getProject(orgSlug, projectKey);
  const [statuses, tasks, people] = await Promise.all([
    getStatuses(project.id),
    getProjectTasks(project.id),
    org.isExternal ? [] : getProjectPeople(project.id),
  ]);
  const statusById = new Map(statuses.map((s) => [s.id, s]));
  const base = `/o/${org.slug}/projects/${project.key}`;
  const byNumber = [...tasks].sort((a, b) => a.number - b.number);
  const ordered = byNumber
    .filter((t) => !t.parent_id || !byNumber.some((p) => p.id === t.parent_id))
    .flatMap((t) => [t, ...byNumber.filter((s) => s.parent_id === t.id)]);

  if (!tasks.length) return <p className="text-sm text-muted-foreground">No tasks yet.</p>;

  return (
    <div className="overflow-x-auto rounded-lg border bg-card">
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>Task</TableHead>
            <TableHead>Status</TableHead>
            <TableHead>Priority</TableHead>
            {org.isExternal ? null : <TableHead>Assignees</TableHead>}
            <TableHead>Due</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {ordered.map((t) => (
              <TableRow key={t.id}>
                <TableCell className="min-w-64">
                  <Link
                    href={`${base}/tasks/${t.number}`}
                    className={`flex items-center gap-2 hover:underline ${t.parent_id ? "pl-6" : ""}`}
                  >
                    <TypeIcon type={t.type} />
                    <span className="text-xs whitespace-nowrap text-muted-foreground">
                      {project.key}-{t.number}
                    </span>
                    <span className={t.completed_at ? "text-muted-foreground line-through" : undefined}>{t.title}</span>
                  </Link>
                </TableCell>
                <TableCell className="whitespace-nowrap">{statusById.get(t.status_id)?.name}</TableCell>
                <TableCell>
                  <PriorityLabel priority={t.priority} />
                </TableCell>
                {org.isExternal ? null : (
                  <TableCell>
                    <AssigneeStack ids={t.assigneeIds} people={people} />
                  </TableCell>
                )}
                <TableCell>
                  <DueDate dueAt={t.due_at} done={Boolean(t.completed_at)} />
                </TableCell>
              </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  );
}
