import type { Metadata } from "next";
import { Suspense } from "react";
import { Skeleton } from "@/components/ui/skeleton";
import { PageHeader } from "@/components/shell/page-header";
import { clearErrorLog } from "@/features/platform/actions";
import { AdminActionButton } from "@/features/platform/components/admin-action-button";
import { fmtDateTime } from "@/features/platform/components/format";
import { listErrors } from "@/features/platform/queries";

export const metadata: Metadata = { title: "Errors" };

export default function AdminErrorsPage() {
  return (
    <div className="mx-auto max-w-5xl">
      <PageHeader title="Errors" description="The latest 100 server errors across TryGone OS." />
      <Suspense fallback={<Skeleton className="h-96 w-full" />}>
        <Errors />
      </Suspense>
    </div>
  );
}

async function Errors() {
  const errors = await listErrors();
  if (!errors.length) {
    return <p className="rounded-lg border bg-card p-6 text-sm text-muted-foreground">No errors recorded.</p>;
  }
  return (
    <div className="space-y-3">
      <div className="flex justify-end">
        <AdminActionButton
          action={clearErrorLog}
          payload={{}}
          label="Clear log"
          title="Clear the error log?"
          description="All recorded errors are deleted. The action itself is written to the audit log."
        />
      </div>
      <ul className="divide-y rounded-lg border bg-card">
        {errors.map((e) => (
          <li key={e.id} className="p-3">
            <details>
              <summary className="cursor-pointer">
                <span className="text-sm font-medium break-words">{e.message.slice(0, 200)}</span>
                <span className="block text-xs text-muted-foreground">
                  {fmtDateTime(e.created_at)} · {e.method} {e.path}
                  {e.digest ? ` · ${e.digest}` : ""}
                </span>
              </summary>
              <pre className="mt-2 overflow-x-auto rounded-md bg-muted p-3 text-xs">{e.stack ?? e.message}</pre>
            </details>
          </li>
        ))}
      </ul>
    </div>
  );
}
