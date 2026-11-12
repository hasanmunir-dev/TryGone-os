import type { ReactNode } from "react";
import { LockIcon } from "lucide-react";

export function PageHeader({
  title,
  description,
  actions,
}: {
  title: ReactNode;
  description?: ReactNode;
  actions?: ReactNode;
}) {
  return (
    <div className="mb-6 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
      <div className="min-w-0 space-y-1">
        <h1 className="font-serif text-3xl leading-tight">{title}</h1>
        {description ? <p className="text-sm text-muted-foreground">{description}</p> : null}
      </div>
      {actions ? <div className="flex shrink-0 gap-2">{actions}</div> : null}
    </div>
  );
}

/** Shown when a member opens a page their roles don't grant. */
export function NoAccess({ permission }: { permission: string }) {
  return (
    <div className="mx-auto mt-16 max-w-md rounded-xl border bg-card p-8 text-center">
      <LockIcon className="mx-auto mb-3 size-6 text-muted-foreground" />
      <h2 className="font-serif text-2xl">You don&apos;t have access</h2>
      <p className="mt-2 text-sm text-muted-foreground">
        This page needs the <code className="rounded bg-muted px-1 py-0.5 text-xs">{permission}</code> permission. Ask an
        organization owner or administrator if you need it.
      </p>
    </div>
  );
}
