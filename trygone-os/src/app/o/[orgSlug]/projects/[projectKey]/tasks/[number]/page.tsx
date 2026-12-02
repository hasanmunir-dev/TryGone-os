import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { CheckCircle2Icon, CircleIcon } from "lucide-react";
import { Skeleton } from "@/components/ui/skeleton";
import { UserAvatar } from "@/components/shell/user-avatar";
import {
  AddSubtask,
  CommentForm,
  DeleteCommentButton,
  TaskBody,
  TaskFields,
} from "@/features/projects/components/task-detail";
import { TaskAttachments } from "@/features/projects/components/task-attachments";
import { TypeIcon } from "@/features/projects/components/task-bits";
import { getLabels, getProject, getProjectPeople, getSprints, getStatuses, getTask } from "@/features/projects/queries";
import { Badge } from "@/components/ui/badge";
import { getCurrentUser } from "@/lib/auth/dal";
import { getViewerTimeZone } from "@/lib/data/time-zone";
import { formatDateTime } from "@/lib/format";

export const metadata: Metadata = { title: "Task" };

type Props = PageProps<"/o/[orgSlug]/projects/[projectKey]/tasks/[number]">;

export default function TaskPage({ params }: Props) {
  return (
    <Suspense fallback={<Skeleton className="h-128 w-full" />}>
      <Task params={params} />
    </Suspense>
  );
}

const CHANGE_LABELS: Record<string, string> = {
  title: "title",
  description: "description",
  status_id: "status",
  priority: "priority",
  type: "type",
  due_at: "due date",
  start_date: "start date",
  parent_id: "parent",
};

function describe(action: string, changes: unknown, names: Map<string, string>) {
  const data = (changes ?? {}) as Record<string, unknown>;
  if (action === "assigned" || action === "unassigned") {
    return `${action} ${names.get(String(data.user_id)) ?? "someone"}`;
  }
  if (action === "updated") {
    const fields = Object.keys(data).map((k) => CHANGE_LABELS[k]).filter(Boolean);
    return fields.length ? `changed the ${fields.join(", ")}` : "updated the task";
  }
  return `${action} the task`;
}

async function Task({ params }: Pick<Props, "params">) {
  const { orgSlug, projectKey, number } = await params;
  if (!/^\d{1,9}$/.test(number)) notFound();
  const { org, project, canWrite, canManage } = await getProject(orgSlug, projectKey);
  const [{ task, subtasks, comments, activity, parent, files, names, avatars }, statuses, everyone, user, sprints, labels, timeZone] =
    await Promise.all([
      getTask(project.id, Number(number)),
      getStatuses(project.id),
      getProjectPeople(project.id),
      getCurrentUser(),
      org.isExternal ? [] : getSprints(project.id),
      org.isExternal ? [] : getLabels(org.id),
      getViewerTimeZone(org.id),
    ]);
  // Clients see their own side only; staff appear as the organization's team.
  const people = org.isExternal ? everyone.filter((p) => p.isExternal) : everyone;
  const authorName = (id: string) => {
    if (org.isExternal && id !== user.id && !people.some((p) => p.userId === id)) return `${org.name} team`;
    return names.get(id) ?? "Former member";
  };
  const base = `/o/${org.slug}/projects/${project.key}`;
  const ids = { projectId: project.id, organizationId: project.organization_id, taskId: task.id };
  const defaultStatus = statuses.find((s) => s.category === "unstarted") ?? statuses[0];
  // Staff on the project, plus anyone already assigned who has since left it.
  const assignable = [
    ...people.filter((p) => !p.isExternal),
    ...task.assigneeIds
      .filter((id) => !people.some((p) => p.userId === id))
      .map((id) => ({ userId: id, name: names.get(id) ?? "Former member", isExternal: false })),
  ];

  return (
    <div className="mx-auto max-w-5xl">
      <p className="mb-3 flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
        <TypeIcon type={task.type} />
        <span>
          {project.key}-{task.number}
        </span>
        {parent ? (
          <>
            · part of
            <Link href={`${base}/tasks/${parent.number}`} className="text-primary hover:underline">
              {project.key}-{parent.number} {parent.title}
            </Link>
          </>
        ) : null}
      </p>

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_18rem]">
        <div className="space-y-8">
          <TaskBody
            key={task.id}
            taskId={task.id}
            title={task.title}
            description={task.description ?? ""}
            canWrite={canWrite}
          />

          {!task.parent_id ? (
            <section className="space-y-2">
              <h3 className="font-serif text-xl">Subtasks</h3>
              {subtasks.length ? (
                <ul className="divide-y rounded-lg border bg-card">
                  {subtasks.map((s) => (
                    <li key={s.id}>
                      <Link href={`${base}/tasks/${s.number}`} className="flex items-center gap-2 p-2.5 text-sm hover:bg-muted">
                        {s.completed_at ? (
                          <CheckCircle2Icon className="size-4 text-primary" aria-label="Done" />
                        ) : (
                          <CircleIcon className="size-4 text-muted-foreground" aria-label="Open" />
                        )}
                        <span className="text-xs text-muted-foreground">
                          {project.key}-{s.number}
                        </span>
                        {s.title}
                      </Link>
                    </li>
                  ))}
                </ul>
              ) : null}
              {canWrite && defaultStatus ? <AddSubtask {...ids} statusId={defaultStatus.id} /> : null}
              {!canWrite && !subtasks.length ? <p className="text-sm text-muted-foreground">None.</p> : null}
            </section>
          ) : null}

          <TaskAttachments {...ids} userId={user.id} canManage={canManage} files={files} canUpload={!org.isExternal} />

          <section className="space-y-4">
            <h3 className="font-serif text-xl">Comments</h3>
            {comments.length ? (
              <ul className="space-y-4">
                {comments.map((c) => {
                  const name = authorName(c.author_id);
                  return (
                    <li key={c.id} id={`comment-${c.id}`} className="flex gap-3">
                      {/* Clients see staff as the team, without their pictures. */}
                      <UserAvatar name={name} email={name} path={name === names.get(c.author_id) ? avatars.get(c.author_id) : null} />
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-x-2 text-sm">
                          <span className="font-medium">{name}</span>
                          <span className="text-xs text-muted-foreground">
                            {formatDateTime(c.created_at, timeZone)}
                            {c.edited_at ? " · edited" : ""}
                          </span>
                          {org.isExternal ? null : c.is_internal ? (
                            <Badge variant="outline">Internal</Badge>
                          ) : (
                            <Badge variant="secondary">Clients can see this</Badge>
                          )}
                          {c.author_id === user.id || canManage ? (
                            <span className="ml-auto">
                              <DeleteCommentButton commentId={c.id} />
                            </span>
                          ) : null}
                        </div>
                        <p className="text-sm break-words whitespace-pre-wrap">{c.body}</p>
                      </div>
                    </li>
                  );
                })}
              </ul>
            ) : null}
            <CommentForm {...ids} people={people.filter((p) => p.userId !== user.id)} canBeInternal={!org.isExternal} />
          </section>

          {org.isExternal ? null : (
            <section className="space-y-2">
              <h3 className="font-serif text-xl">Activity</h3>
              <ul className="space-y-1 text-sm text-muted-foreground">
                {activity.map((a) => (
                  <li key={a.id}>
                    {a.actor_id ? (names.get(a.actor_id) ?? "Someone") : "System"} {describe(a.action, a.changes, names)} ·{" "}
                    <span className="text-xs">{formatDateTime(a.created_at, timeZone)}</span>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </div>

        <aside>
          <TaskFields
            {...ids}
            base={base}
            statusId={task.status_id}
            priority={task.priority}
            type={task.type}
            dueDate={task.due_at?.slice(0, 10) ?? ""}
            assigneeIds={task.assigneeIds}
            statuses={statuses}
            people={assignable}
            canWrite={canWrite}
            showAssignees={!org.isExternal}
            sprintId={task.sprint_id ?? ""}
            sprints={sprints}
            labelIds={task.labelIds}
            labels={labels}
          />
        </aside>
      </div>
    </div>
  );
}
