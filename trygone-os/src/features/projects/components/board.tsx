"use client";

import { useOptimistic, useState, useTransition, type HTMLAttributes, type ReactNode, type Ref } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import {
  closestCenter,
  closestCorners,
  DndContext,
  DragOverlay,
  KeyboardSensor,
  MouseSensor,
  pointerWithin,
  rectIntersection,
  TouchSensor,
  useDroppable,
  useSensor,
  useSensors,
  type CollisionDetection,
  type DragEndEvent,
  type DragOverEvent,
} from "@dnd-kit/core";
import { arrayMove, SortableContext, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { toast } from "sonner";
import { Input } from "@/components/ui/input";
import { Dropdown } from "@/components/forms/dropdown";
import { replaceSearch, useLiveSearch } from "@/components/filters/use-url-filters";
import { changedRecord, changedTable, useTopics, type TopicEvent } from "@/lib/realtime/topics";
import { cn } from "@/lib/utils";
import { createTask, updateTask } from "../actions";
import type { Person, ProjectTask } from "../queries";
import { ProjectProgress } from "./project-progress";
import { AssigneeStack, DueDate, PriorityLabel, TypeIcon } from "./task-bits";

type Status = { id: string; name: string; color: string; category: string };
type Label = { id: string; name: string; color: string };
type Change = { move: { taskId: string; statusId: string; position: number } } | { add: ProjectTask };
/** Where a task stands, as it arrives from someone else's change. */
type Standing = Pick<ProjectTask, "id" | "status_id" | "position" | "completed_at">;
/** Task ids per status while a card is being dragged. */
type Columns = Record<string, string[]>;

const PENDING = "pending-";
const byPosition = (a: ProjectTask, b: ProjectTask) => a.position - b.position;

/** A position between two neighbours; gaps of 1 at the ends. */
function between(before: number | undefined, after: number | undefined) {
  if (before === undefined) return after === undefined ? Date.now() / 1000 : after - 1;
  return after === undefined ? before + 1 : (before + after) / 2;
}

/**
 * Kanban board with the project's progress above it. Drag a card to another
 * column or place. Moves show immediately (and the progress with them), and are
 * rolled back if the database refuses them.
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
  toolbar,
}: {
  /** False for clients: who does the work is not shown. */
  showPeople: boolean;
  labels: Label[];
  sprints: { id: string; name: string; status: string }[];
  base: string;
  projectKey: string;
  projectId: string;
  organizationId: string;
  statuses: Status[];
  tasks: ProjectTask[];
  people: Person[];
  canWrite: boolean;
  /** Shown between the progress and the filters. */
  toolbar?: ReactNode;
}) {
  const router = useRouter();
  const [, startTransition] = useTransition();
  // Called inside the same transition, so what is shown now stays until the
  // fresh data has arrived.
  const refresh = () => startTransition(() => router.refresh());

  // Changes made by others, applied the moment they arrive. Fresh server data
  // replaces them.
  const [live, setLive] = useState<{ source: ProjectTask[]; changes: Map<string, Standing> }>(() => ({
    source: tasks,
    changes: new Map(),
  }));
  const current =
    live.source === tasks && live.changes.size
      ? tasks.map((t) => ({ ...t, ...live.changes.get(t.id) })).sort(byPosition)
      : tasks;

  useTopics([`${showPeople ? "project" : "progress"}:${projectId}`], (_topic, message: TopicEvent) => {
    const row =
      message.event === "task"
        ? (message.payload as Partial<Standing>)
        : changedTable(message) === "tasks"
          ? changedRecord<Standing>(message)
          : undefined;
    if (!row?.id || !row.status_id || row.position === undefined) return;
    const standing: Standing = {
      id: row.id,
      status_id: row.status_id,
      position: Number(row.position),
      completed_at: row.completed_at ?? null,
    };
    setLive((previous) => ({
      source: tasks,
      changes: new Map(previous.source === tasks ? previous.changes : []).set(standing.id, standing),
    }));
  });

  const [optimistic, apply] = useOptimistic(current, (list: ProjectTask[], change: Change) => {
    if ("add" in change) return [...list, change.add];
    const { taskId, statusId, position } = change.move;
    const completed = statuses.find((s) => s.id === statusId)?.category === "completed";
    return list
      .map((t) =>
        t.id === taskId
          ? { ...t, status_id: statusId, position, completed_at: completed ? (t.completed_at ?? new Date().toISOString()) : null }
          : t,
      )
      .sort(byPosition);
  });

  // The filters live in the URL. Every task is already here, so the board is
  // filtered in the browser and the address bar updated without a reload.
  const params = useSearchParams();
  const [search, setSearch] = useLiveSearch("q");
  const assignee = params.get("assignee") ?? "";
  const labelId = params.get("label") ?? "";
  const sprintId = params.get("sprint") ?? "all";
  const [drag, setDrag] = useState<{ id: string; columns: Columns } | null>(null);

  const query = search.trim().toLowerCase();
  const subtasksOf = Map.groupBy(
    optimistic.filter((t) => t.parent_id),
    (t) => t.parent_id as string,
  );
  const matches = (t: ProjectTask) =>
    !query || `${projectKey}-${t.number} ${t.title}`.toLowerCase().includes(query);
  const topLevel = optimistic.filter((t) => !t.parent_id);
  // Subtasks live inside their parent's card, and are searched with it.
  const visible = topLevel.filter(
    (t) =>
      (matches(t) || (subtasksOf.get(t.id) ?? []).some(matches)) &&
      (!assignee || t.assigneeIds.includes(assignee)) &&
      (!labelId || t.labelIds.includes(labelId)) &&
      (sprintId === "all" || (t.sprint_id ?? "none") === sprintId),
  );
  const taskById = new Map(optimistic.map((t) => [t.id, t]));
  const labelById = new Map(labels.map((l) => [l.id, l]));
  const settled: Columns = Object.fromEntries(
    statuses.map((s) => [s.id, visible.filter((t) => t.status_id === s.id).map((t) => t.id)]),
  );
  const columns = drag?.columns ?? settled;
  const columnOf = (id: string, from: Columns) => (id in from ? id : Object.keys(from).find((key) => from[key].includes(id)));

  function move(taskId: string, statusId: string, position: number) {
    startTransition(async () => {
      apply({ move: { taskId, statusId, position } });
      const result = await updateTask({ taskId, statusId, position }).catch(() => null);
      if (!result) toast.error("Couldn't reach the server. Check your connection and try again.");
      else if (!result.ok) toast.error(result.error);
      refresh();
    });
  }

  /** The status menu on a card: to the end of the chosen column. */
  function moveToEnd(taskId: string, statusId: string) {
    const last = topLevel.filter((t) => t.status_id === statusId && t.id !== taskId).at(-1);
    move(taskId, statusId, between(last?.position, undefined));
  }

  function add(statusId: string, title: string, done: (ok: boolean) => void) {
    startTransition(async () => {
      apply({
        add: {
          id: `${PENDING}${crypto.randomUUID()}`,
          number: 0,
          title,
          type: "task",
          priority: "none",
          status_id: statusId,
          parent_id: null,
          sprint_id: null,
          due_at: null,
          completed_at: null,
          position: Number.MAX_SAFE_INTEGER,
          assigneeIds: [],
          labelIds: [],
        },
      });
      const result = await createTask({ projectId, organizationId, statusId, title }).catch(() => null);
      if (!result?.ok) toast.error(result?.error ?? "Couldn't reach the server. Check your connection and try again.");
      done(Boolean(result?.ok));
      refresh();
    });
  }

  const sensors = useSensors(
    // A few pixels of movement, so that clicking a title still opens the task.
    useSensor(MouseSensor, { activationConstraint: { distance: 5 } }),
    // On touch screens, press and hold; a swipe still scrolls.
    useSensor(TouchSensor, { activationConstraint: { delay: 220, tolerance: 8 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );

  const collision: CollisionDetection = (args) => {
    const pointer = pointerWithin(args);
    const hits = pointer.length ? pointer : rectIntersection(args);
    const card = hits.find((hit) => !(String(hit.id) in columns));
    if (card) return [card];
    const column = hits.find((hit) => String(hit.id) in columns);
    if (!column) return closestCorners(args);
    const inside = args.droppableContainers.filter((c) => columns[String(column.id)].includes(String(c.id)));
    return inside.length ? closestCenter({ ...args, droppableContainers: inside }) : [column];
  };

  /** Make room in another column while the card is over it. */
  function dragOver({ active, over }: DragOverEvent) {
    if (!over) return;
    setDrag((state) => {
      if (!state) return state;
      const id = String(active.id);
      const overId = String(over.id);
      const from = columnOf(id, state.columns);
      const to = columnOf(overId, state.columns);
      if (!from || !to || from === to) return state;
      const target = state.columns[to];
      let index = overId === to ? target.length : target.indexOf(overId);
      const top = active.rect.current.translated?.top;
      if (overId !== to && top !== undefined && top > over.rect.top + over.rect.height / 2) index += 1;
      return {
        id: state.id,
        columns: {
          ...state.columns,
          [from]: state.columns[from].filter((x) => x !== id),
          [to]: [...target.slice(0, index), id, ...target.slice(index)],
        },
      };
    });
  }

  function dragEnd({ active, over }: DragEndEvent) {
    const state = drag;
    setDrag(null);
    if (!state || !over) return;
    const id = String(active.id);
    const status = columnOf(id, state.columns);
    const task = taskById.get(id);
    if (!status || !task) return;
    let list = state.columns[status];
    const from = list.indexOf(id);
    const to = list.indexOf(String(over.id));
    if (to !== -1 && to !== from) list = arrayMove(list, from, to);
    const index = list.indexOf(id);
    if (status === task.status_id && settled[status].indexOf(id) === index) return; // put back
    const neighbour = (i: number) => taskById.get(list[i])?.position;
    move(id, status, between(neighbour(index - 1), neighbour(index + 1)));
  }

  const card = (task: ProjectTask) => ({
    task,
    base,
    projectKey,
    people,
    showPeople,
    labelById,
    subtasks: subtasksOf.get(task.id) ?? [],
    statuses,
    onMove: canWrite ? (statusId: string) => moveToEnd(task.id, statusId) : undefined,
  });
  const dragged = drag ? taskById.get(drag.id) : undefined;

  return (
    <div className="min-w-0 max-w-full space-y-4">
      <ProjectProgress statuses={statuses} tasks={topLevel} />
      {toolbar}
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
            onChange={(value) => replaceSearch({ assignee: value })}
            options={[{ value: "", label: "Everyone" }, ...people.map((p) => ({ value: p.userId, label: p.name }))]}
          />
        ) : null}
        {labels.length ? (
          <Dropdown
            aria-label="Filter by label"
            className="w-40"
            value={labelId}
            onChange={(value) => replaceSearch({ label: value })}
            options={[{ value: "", label: "All labels" }, ...labels.map((l) => ({ value: l.id, label: l.name }))]}
          />
        ) : null}
        {sprints.length ? (
          <Dropdown
            aria-label="Filter by sprint"
            className="w-48"
            value={sprintId}
            onChange={(value) => replaceSearch({ sprint: value === "all" ? undefined : value })}
            options={[
              { value: "all", label: "All tasks" },
              { value: "none", label: "Backlog (no sprint)" },
              ...sprints.map((s) => ({ value: s.id, label: s.status === "active" ? `${s.name} (active)` : s.name })),
            ]}
          />
        ) : null}
      </div>

      <DndContext
        id={`board-${projectId}`}
        sensors={sensors}
        collisionDetection={collision}
        onDragStart={({ active }) => setDrag({ id: String(active.id), columns: settled })}
        onDragOver={dragOver}
        onDragEnd={dragEnd}
        onDragCancel={() => setDrag(null)}
      >
        <div className="flex max-w-full gap-3 overflow-x-auto pb-4">
          {statuses.map((status) => {
            const ids = columns[status.id] ?? [];
            return (
              <Column key={status.id} status={status} count={ids.length} dragging={Boolean(drag)}>
                <SortableContext items={ids} strategy={verticalListSortingStrategy}>
                  <ul className="flex min-h-16 flex-1 flex-col gap-2">
                    {ids.map((id) => {
                      const task = taskById.get(id);
                      if (!task) return null;
                      return <SortableCard key={id} {...card(task)} disabled={!canWrite || id.startsWith(PENDING)} />;
                    })}
                  </ul>
                </SortableContext>
                {canWrite ? <QuickAdd statusId={status.id} name={status.name} onAdd={add} /> : null}
              </Column>
            );
          })}
        </div>
        {/* The card itself follows the pointer. */}
        <DragOverlay>
          {dragged ? (
            <TaskCard {...card(dragged)} className="rotate-3 cursor-grabbing shadow-xl ring-1 ring-primary/30 select-none" />
          ) : null}
        </DragOverlay>
      </DndContext>
    </div>
  );
}

function Column({ status, count, dragging, children }: { status: Status; count: number; dragging: boolean; children: ReactNode }) {
  const { setNodeRef, isOver } = useDroppable({ id: status.id });
  return (
    <section
      ref={setNodeRef}
      aria-label={status.name}
      className={cn(
        "flex w-72 shrink-0 flex-col rounded-lg border bg-muted/40 p-2",
        dragging && "select-none",
        isOver && "border-primary/60",
      )}
    >
      <h2 className="flex items-center gap-2 px-1 pb-2 text-sm font-medium">
        <span className="size-2 rounded-full" style={{ backgroundColor: status.color }} />
        {status.name}
        <span className="text-muted-foreground">{count}</span>
      </h2>
      {children}
    </section>
  );
}

type CardProps = {
  task: ProjectTask;
  base: string;
  projectKey: string;
  people: Person[];
  showPeople: boolean;
  labelById: Map<string, Label>;
  subtasks: ProjectTask[];
  statuses: Status[];
  /** Absent when the person may not move tasks. */
  onMove?: (statusId: string) => void;
};

function SortableCard({ disabled, ...props }: CardProps & { disabled: boolean }) {
  const { setNodeRef, setActivatorNodeRef, attributes, listeners, transform, transition, isDragging } = useSortable({
    id: props.task.id,
    disabled,
    attributes: { role: "listitem", roleDescription: "task card" },
  });
  return (
    <TaskCard
      {...props}
      ref={(node) => {
        setNodeRef(node);
        setActivatorNodeRef(node);
      }}
      style={{ transform: CSS.Translate.toString(transform), transition }}
      {...(disabled ? {} : { ...attributes, ...listeners })}
      // While its copy is in the air, the card leaves an empty slot behind.
      className={cn(
        !disabled && "cursor-grab touch-manipulation",
        isDragging && "border-dashed border-primary/50 bg-secondary/40 *:invisible",
        props.task.id.startsWith(PENDING) && "opacity-60",
      )}
    />
  );
}

/** Stop presses on a card's own controls from starting a drag. */
const keepPresses = {
  onMouseDown: (e: React.SyntheticEvent) => e.stopPropagation(),
  onTouchStart: (e: React.SyntheticEvent) => e.stopPropagation(),
  onKeyDown: (e: React.SyntheticEvent) => e.stopPropagation(),
};

function TaskCard({
  task,
  base,
  projectKey,
  people,
  showPeople,
  labelById,
  subtasks,
  statuses,
  onMove,
  className,
  ref,
  ...props
}: CardProps & HTMLAttributes<HTMLLIElement> & { ref?: Ref<HTMLLIElement> }) {
  const pending = task.id.startsWith(PENDING);
  return (
    <li ref={ref} {...props} className={cn("list-none space-y-2 rounded-md border bg-card p-2.5 shadow-xs", className)}>
      {pending ? (
        <p className="text-sm leading-snug">{task.title}</p>
      ) : (
        <Link
          href={`${base}/tasks/${task.number}`}
          draggable={false}
          className="block text-sm leading-snug hover:underline"
        >
          {task.title}
        </Link>
      )}
      <div className="flex items-center gap-2">
        <TypeIcon type={task.type} />
        <span className="text-xs text-muted-foreground">{pending ? "Saving…" : `${projectKey}-${task.number}`}</span>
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
      <Subtasks base={base} projectKey={projectKey} items={subtasks} />
      {onMove && !pending ? (
        /* Shown on phones, and on a desktop when it has keyboard focus. */
        <div {...keepPresses} className="md:sr-only md:focus-within:not-sr-only">
          <Dropdown
            aria-label={`Move ${projectKey}-${task.number}`}
            size="sm"
            className="w-full text-xs"
            value={task.status_id}
            onChange={onMove}
            options={statuses.map((s) => ({ value: s.id, label: `Move to: ${s.name}` }))}
          />
        </div>
      ) : null}
    </li>
  );
}

function Subtasks({ base, projectKey, items }: { base: string; projectKey: string; items: ProjectTask[] }) {
  if (!items.length) return null;
  const done = items.filter((t) => t.completed_at).length;
  return (
    <details {...keepPresses} className="text-xs">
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
  statusId,
  name,
  onAdd,
}: {
  statusId: string;
  name: string;
  onAdd: (statusId: string, title: string, done: (ok: boolean) => void) => void;
}) {
  const [title, setTitle] = useState("");

  return (
    <form
      className="pt-2"
      onSubmit={(e) => {
        e.preventDefault();
        const text = title.trim();
        if (!text) return;
        setTitle(""); // the card is already on the board; type the next one
        onAdd(statusId, text, (ok) => {
          if (!ok) setTitle((now) => now || text);
        });
      }}
    >
      <Input
        aria-label={`Add a task to ${name}`}
        placeholder="+ Add a task"
        maxLength={300}
        value={title}
        onChange={(e) => setTitle(e.target.value)}
        className="bg-card"
      />
    </form>
  );
}
