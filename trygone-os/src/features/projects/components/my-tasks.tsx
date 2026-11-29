import Link from "next/link";
import type { getMyTasks } from "../queries";
import { DueDate, PriorityLabel, TypeIcon } from "./task-bits";

export function MyTaskList({ orgSlug, tasks }: { orgSlug: string; tasks: Awaited<ReturnType<typeof getMyTasks>> }) {
  if (!tasks.length) {
    return <p className="rounded-lg border bg-card p-6 text-sm text-muted-foreground">Nothing assigned to you right now.</p>;
  }
  return (
    <ul className="divide-y rounded-lg border bg-card">
      {tasks.map((t) => (
        <li key={t.id}>
          <Link
            href={`/o/${orgSlug}/projects/${t.projects?.key}/tasks/${t.number}`}
            className="flex flex-wrap items-center gap-x-3 gap-y-1 p-3 text-sm hover:bg-muted"
          >
            <TypeIcon type={t.type} />
            <span className="text-xs text-muted-foreground">
              {t.projects?.key}-{t.number}
            </span>
            <span className="min-w-40 flex-1">{t.title}</span>
            <PriorityLabel priority={t.priority} />
            <span className="flex items-center gap-1.5 text-xs text-muted-foreground">
              <span className="size-2 rounded-full" style={{ backgroundColor: t.task_statuses?.color }} />
              {t.task_statuses?.name}
            </span>
            <DueDate dueAt={t.due_at} />
          </Link>
        </li>
      ))}
    </ul>
  );
}
