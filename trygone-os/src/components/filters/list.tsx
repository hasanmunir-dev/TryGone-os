import { cn } from "@/lib/utils";

// Layout for a filtered list. While a filter or page change is loading, the
// controls mark themselves `data-pending` and the results fade.

export function ListArea({ className, children }: { className?: string; children: React.ReactNode }) {
  return <div className={cn("group/list space-y-4", className)}>{children}</div>;
}

export function FilterBar({ className, children }: { className?: string; children: React.ReactNode }) {
  return <div className={cn("flex flex-wrap items-center gap-2", className)}>{children}</div>;
}

export function Results({ className, children }: { className?: string; children: React.ReactNode }) {
  return (
    <div className={cn("transition-opacity group-has-[[data-pending]]/list:opacity-50", className)}>{children}</div>
  );
}

export function NoMatches({ children = "Nothing matches these filters." }: { children?: React.ReactNode }) {
  return <p className="rounded-lg border border-dashed p-8 text-center text-sm text-muted-foreground">{children}</p>;
}
