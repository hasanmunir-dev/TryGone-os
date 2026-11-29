"use client";

import { useOptimistic, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Input } from "@/components/ui/input";
import { Dropdown } from "@/components/forms/dropdown";
import { cn } from "@/lib/utils";
import { createTask, updateTask } from "../actions";
import type { Person, ProjectTask } from "../queries";
import { AssigneeStack, DueDate, PriorityLabel, TypeIcon } from "./task-bits";

type Status = { id: string; name: string; color: string; category: string };
type Move = { taskId: string; statusId: string; position: number };

/** A position between two neighbours; gaps of 1 at the ends. */
function between(before: number | undefined, after: number | undefined) {
  if (before === undefined) return after === undefined ? Date.now() / 1000 : after - 1;
  return after === undefined ? before + 1 : (before + after) / 2;
}

/**
 * Kanban board. Drag a card (or use its status menu on touch screens). The
 * move shows immediately and is rolled back if the database refuses it.
 */
export function Board({
  base,
  projectKey,
  projectId,
  organizationId,
  statuses,
  tasks,
  people,
  canWrite,
  showPeople,
  labels,
  sprints,
}: {
  /** False for clients: who does the work is not shown. */
  showPeople: boolean;
  labels: { id: string; name: string; color: string }[];
  sprints: { id: string; name: string; status: string }[];
  base: string;
  projectKey: string;
  projectId: string;
  organizationId: string;
  statuses: Status[];
  tasks: ProjectTask[];
  people: Person[];
  canWrite: boolean;
}) {
  const router = useRouter();
  const [, startTransition] = useTransition();
  const [optimistic, applyMove] = useOptimistic(tasks, (current: ProjectTask[], move: Move) =>
    current
      .map((t) => (t.id === move.taskId ? { ...t, status_id: move.statusId, position: move.position } : t))
      .sort((a, b) => a.position - b.position),
  );
  const [search, setSearch] = useState("");
  const [assignee, setAssignee] = useState("");
  const [labelId, setLabelId] = useState("");
  const [sprintId, setSprintId] = useState("all");
  const [over, setOver] = useState<string | null>(null);

  const query = search.trim().toLowerCase();
  const subtasksOf = Map.groupBy(
    optimistic.filter((t) => t.parent_id),
    (t) => t.parent_id as string,
  );
  const matches = (t: ProjectTask) =>
    !query || `${projectKey}-${t.number} ${t.title}`.toLowerCase().includes(query);
  // Subtasks live inside their parent's card, and are searched with it.
  const visible = optimistic.filter(
    (t) =>
      !t.parent_id &&
      (matches(t) || (subtasksOf.get(t.id) ?? []).some(matches)) &&
      (!assignee || t.assigneeIds.includes(assignee)) &&
      (!labelId || t.labelIds.includes(labelId)) &&
      (sprintId === "all" || (t.sprint_id ?? "") === sprintId),
  );
  const labelById = new Map(labels.map((l) => [l.id, l]));

  function move(taskId: string, statusId: string, beforeTaskId?: string) {
    if (taskId === beforeTaskId) return;
    const column = optimistic.filter((t) => !t.parent_id && t.status_id === statusId && t.id !== taskId);
    const index = beforeTaskId ? column.findIndex((t) => t.id === beforeTaskId) : column.length;
    const position = between(column[index - 1]?.position, column[index]?.position);
    startTransition(async () => {
      applyMove({ taskId, statusId, position });
      const result = await updateTask({ taskId, statusId, position });
      if (!result.ok) toast.error(result.error);
      router.refresh();
    });
  }

  const drop = (statusId: string, beforeTaskId?: string) => (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setOver(null);
    const taskId = e.dataTransfer.getData("text/task");
    if (taskId) move(taskId, statusId, beforeTaskId);
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-2">
        <Input
          type="search"
          aria-label="Search tasks"
          placeholder="Search tasks"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          className="w-full sm:w-64"
        />
        {showPeople ? (
          <Dropdown
            aria-label="Filter by assignee"
            className="w-48"
            value={assignee}
            onChange={setAssignee}
            options={[{ value: "", label: "Everyone" }, ...people.map((p) => ({ value: p.userId, label: p.name }))]}
          />
        ) : null}
        {labels.length ? (
          <Dropdown
            aria-label="Filter by label"
            className="w-40"
            value={labelId}
            onChange={setLabelId}
            options={[{ value: "", label: "All labels" }, ...labels.map((l) => ({ value: l.id, label: l.name }))]}
          />
        ) : null}
        {sprints.length ? (
          <Dropdown
            aria-label="Filter by sprint"
            className="w-48"
            value={sprintId}
            onChange={setSprintId}
            options={[
              { value: "all", label: "All tasks" },
              { value: "", label: "Backlog (no sprint)" },
              ...sprints.map((s) => ({ value: s.id, label: s.status === "active" ? `${s.name} (active)` : s.name })),
            ]}
          />
        ) : null}
      </div>

      <div className="flex gap-3 overflow-x-auto pb-4">
        {statuses.map((status) => {
          const cards = visible.filter((t) => t.status_id === status.id);
          return (
            <section
              key={status.id}
              aria-label={status.name}
              className={cn(
                "flex w-72 shrink-0 flex-col rounded-lg border bg-muted/40 p-2",
                over === status.id && "border-primary bg-secondary/50",
              )}
              onDragOver={(e) => {
                if (!canWrite) return;
                e.preventDefault();
                setOver(status.id);
              }}
              onDragLeave={(e) => {
                if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setOver(null);
              }}
              onDrop={drop(status.id)}
            >
              <h2 className="flex items-center gap-2 px-1 pb-2 text-sm font-medium">
                <span className="size-2 rounded-full" style={{ backgroundColor: status.color }} />
                {status.name}
                <span className="text-muted-foreground">{cards.length}</span>
              </h2>
              <ul className="flex min-h-12 flex-1 flex-col gap-2">
                {cards.map((task) => (
                  <li
                    key={task.id}
                    draggable={canWrite}
                    onDragStart={(e) => {
                      e.dataTransfer.setData("text/task", task.id);
                      e.dataTransfer.effectAllowed = "move";
                    }}
                    onDrop={drop(status.id, task.id)}
                    className={cn("space-y-2 rounded-md border bg-card p-2.5 shadow-xs", canWrite && "cursor-grab")}
                  >
                    <Link
                      href={`${base}/tasks/${task.number}`}
                      draggable={false}
                      className="block text-sm leading-snug hover:underline"
                    >
                      {task.title}
                    </Link>
                    <div className="flex items-center gap-2">
                      <TypeIcon type={task.type} />
                      <span className="text-xs text-muted-foreground">
                        {projectKey}-{task.number}
                      </span>
                      <PriorityLabel priority={task.priority} />
                      {showPeople ? (
                        <span className="ml-auto">
                          <AssigneeStack ids={task.assigneeIds} people={people} />
                        </span>
                      ) : null}
                    </div>
                    {task.labelIds.some((id) => labelById.has(id)) ? (
                      <div className="flex flex-wrap gap-1">
                        {task.labelIds.map((id) => {
                          const label = labelById.get(id);
                          return label ? (
                            <span key={id} className="inline-flex items-center gap-1 rounded-full border px-1.5 text-[0.7rem]">
                              <span className="size-2 rounded-full" style={{ backgroundColor: label.color }} />
                              {label.name}
                            </span>
                          ) : null;
                        })}
                      </div>
                    ) : null}
                    <DueDate dueAt={task.due_at} done={Boolean(task.completed_at)} />
                    <Subtasks base={base} projectKey={projectKey} items={subtasksOf.get(task.id) ?? []} />
                    {canWrite ? (
                      /* Touch screens can't drag, so they get a menu. */
                      <div className="md:sr-only md:focus-within:not-sr-only">
                        <Dropdown
                          aria-label={`Move ${projectKey}-${task.number}`}
                          size="sm"
                          className="w-full text-xs"
                          value={task.status_id}
                          onChange={(statusId) => move(task.id, statusId)}
                          options={statuses.map((s) => ({ value: s.id, label: `Move to: ${s.name}` }))}
                        />
                      </div>
                    ) : null}
                  </li>
                ))}
              </ul>
              {canWrite ? <QuickAdd projectId={projectId} organizationId={organizationId} statusId={status.id} name={status.name} /> : null}
            </section>
          );
        })}
      </div>
    </div>
  );
}

function Subtasks({ base, projectKey, items }: { base: string; projectKey: string; items: ProjectTask[] }) {
  if (!items.length) return null;
  const done = items.filter((t) => t.completed_at).length;
  return (
    <details className="text-xs">
      <summary className="cursor-pointer text-muted-foreground">
        Subtasks {done}/{items.length}
      </summary>
      <ul className="mt-1 space-y-1 border-l pl-2">
        {items.map((s) => (
          <li key={s.id}>
            <Link
              href={`${base}/tasks/${s.number}`}
              draggable={false}
              className={cn("hover:underline", s.completed_at && "text-muted-foreground line-through")}
            >
              {projectKey}-{s.number} {s.title}
            </Link>
          </li>
        ))}
      </ul>
    </details>
  );
}

function QuickAdd({
  projectId,
  organizationId,
  statusId,
  name,
}: {
  projectId: string;
  organizationId: string;
  statusId: string;
  name: string;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [title, setTitle] = useState("");

  return (
    <form
      className="pt-2"
      onSubmit={(e) => {
        e.preventDefault();
        if (!title.trim()) return;
        startTransition(async () => {
          const result = await createTask({ projectId, organizationId, statusId, title });
          if (!result.ok) {
            toast.error(result.error);
            return;
          }
          setTitle("");
          router.refresh();
        });
      }}
    >
      <Input
        aria-label={`Add a task to ${name}`}
        placeholder="+ Add a task"
        maxLength={300}
        value={title}
        disabled={pending}
        onChange={(e) => setTitle(e.target.value)}
        className="bg-card"
      />
    </form>
  );
}
