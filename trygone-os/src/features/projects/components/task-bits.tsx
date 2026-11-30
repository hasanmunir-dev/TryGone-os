import { UserAvatar } from "@/components/shell/user-avatar";
import { formatDate } from "@/lib/format";
import { cn } from "@/lib/utils";
import { PRIORITIES, TASK_TYPES, type TaskPriority, type TaskType } from "../meta";

export function TypeIcon({ type, className }: { type: TaskType; className?: string }) {
  const { icon: Icon, label, className: color } = TASK_TYPES[type];
  return <Icon role="img" aria-label={label} className={cn("size-3.5 shrink-0", color, className)} />;
}

export function PriorityLabel({ priority }: { priority: TaskPriority }) {
  if (priority === "none") return null;
  return <span className={cn("text-xs font-medium", PRIORITIES[priority].className)}>{PRIORITIES[priority].label}</span>;
}

const isPast = (iso: string) => new Date(iso).getTime() < Date.now();

export function DueDate({ dueAt, done }: { dueAt: string | null; done?: boolean }) {
  if (!dueAt) return null;
  const overdue = !done && isPast(dueAt);
  return (
    <span className={cn("text-xs whitespace-nowrap", overdue ? "font-medium text-destructive" : "text-muted-foreground")}>
      {overdue ? "Overdue · " : "Due "}
      {formatDate(dueAt)}
    </span>
  );
}

export function AssigneeStack({
  ids,
  people,
}: {
  ids: string[];
  people: { userId: string; name: string; email: string; avatarPath?: string | null }[];
}) {
  if (!ids.length) return null;
  const byId = new Map(people.map((p) => [p.userId, p]));
  return (
    <span className="flex -space-x-1.5" title={ids.map((id) => byId.get(id)?.name ?? "Former member").join(", ")}>
      {ids.slice(0, 3).map((id) => (
        <UserAvatar
          key={id}
          name={byId.get(id)?.name ?? "?"}
          email={byId.get(id)?.email ?? "?"}
          path={byId.get(id)?.avatarPath}
          className="size-6 ring-2 ring-card"
        />
      ))}
      {ids.length > 3 ? <span className="pl-3 text-xs text-muted-foreground">+{ids.length - 3}</span> : null}
    </span>
  );
}
