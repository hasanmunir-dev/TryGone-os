/** How far the work has got. Cancelled tasks don't count. */
export function ProjectProgress({
  statuses,
  tasks,
}: {
  statuses: { id: string; name: string; color: string; category: string }[];
  tasks: { status_id: string }[];
}) {
  const counted = statuses
    .filter((s) => s.category !== "cancelled")
    .map((s) => ({ ...s, count: tasks.filter((t) => t.status_id === s.id).length }));
  const total = counted.reduce((n, s) => n + s.count, 0);
  if (!total) return null;
  const done = counted.filter((s) => s.category === "completed").reduce((n, s) => n + s.count, 0);
  const percent = Math.round((done / total) * 100);

  return (
    <section aria-label="Progress" className="space-y-2 rounded-lg border bg-card p-4">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="text-sm font-medium">Progress</h2>
        <p className="text-sm text-muted-foreground">
          {done} of {total} tasks done · {percent}%
        </p>
      </div>
      <div className="flex h-2 overflow-hidden rounded-full bg-muted" aria-hidden>
        {/* Every segment stays mounted so its width can animate, briefly. */}
        {counted.map((s) => (
          <div
            key={s.id}
            className="transition-[width] duration-75 ease-out"
            style={{ width: `${(s.count / total) * 100}%`, backgroundColor: s.color }}
          />
        ))}
      </div>
      <ul className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
        {counted.map((s) => (
          <li key={s.id} className="flex items-center gap-1.5">
            <span className="size-2 rounded-full" style={{ backgroundColor: s.color }} />
            {s.name} {s.count}
          </li>
        ))}
      </ul>
    </section>
  );
}
