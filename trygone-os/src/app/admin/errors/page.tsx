import type { Metadata } from "next";
import { Suspense } from "react";
import { Skeleton } from "@/components/ui/skeleton";
import { PageHeader } from "@/components/shell/page-header";
import { SearchFilter } from "@/components/filters/controls";
import { ListArea, NoMatches, Results } from "@/components/filters/list";
import { Pagination } from "@/components/filters/pagination";
import { pageParam, textParam } from "@/lib/list-params";
import { clearErrorLog } from "@/features/platform/actions";
import { AdminActionButton } from "@/features/platform/components/admin-action-button";
import { fmtDateTime } from "@/features/platform/components/format";
import { listErrors } from "@/features/platform/queries";

export const metadata: Metadata = { title: "Errors" };

export default function AdminErrorsPage({ searchParams }: PageProps<"/admin/errors">) {
  return (
    <div className="mx-auto max-w-5xl">
      <PageHeader title="Errors" description="Server errors across TryGone OS." />
      <Suspense fallback={<Skeleton className="h-96 w-full" />}>
        <Errors searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

async function Errors({ searchParams }: Pick<PageProps<"/admin/errors">, "searchParams">) {
  const query = await searchParams;
  const q = textParam(query, "q");
  const errors = await listErrors({ search: q, page: pageParam(query) });
  if (!errors.total && !q) {
    return <p className="rounded-lg border bg-card p-6 text-sm text-muted-foreground">No errors recorded.</p>;
  }
  return (
    <ListArea className="space-y-3">
      <div className="flex flex-wrap justify-between gap-2">
        <SearchFilter value={q} label="Search message, path or digest" />
        <AdminActionButton
          action={clearErrorLog}
          payload={{}}
          label="Clear log"
          title="Clear the error log?"
          description="All recorded errors are deleted. The action itself is written to the audit log."
        />
      </div>
      <Results>
      {errors.total ? null : <NoMatches />}
      <ul className="divide-y rounded-lg border bg-card empty:hidden">
        {errors.rows.map((e) => (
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
        <Pagination {...errors} />
      </Results>
    </ListArea>
  );
}
