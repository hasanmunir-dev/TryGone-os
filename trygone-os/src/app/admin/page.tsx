import Link from "next/link";
import { Suspense } from "react";
import { Skeleton } from "@/components/ui/skeleton";
import { PageHeader } from "@/components/shell/page-header";
import { getPlatformOverview } from "@/features/platform/queries";
import { fmtDateTime, Stat } from "@/features/platform/components/format";

export default function AdminOverviewPage() {
  return (
    <div className="mx-auto max-w-6xl">
      <PageHeader title="Platform overview" description="TryGone OS across every organization." />
      <Suspense fallback={<Skeleton className="h-96 w-full" />}>
        <Overview />
      </Suspense>
    </div>
  );
}

async function Overview() {
  const o = await getPlatformOverview();
  const e = o.email24h;
  const emailTotal = Object.values(e).reduce((a, b) => a + b, 0);

  return (
    <div className="space-y-8">
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Stat
          label="Organizations"
          value={o.organizations.total}
          hint={`${o.organizations.suspended} suspended · ${o.organizations.archived} archived`}
        />
        <Stat label="Users" value={o.users.total} hint={`${o.users.newThisWeek} new in the last 7 days`} />
        <Stat label="Active memberships" value={o.activeMemberships} />
        <Stat label="Platform admins" value={o.platformAdmins} />
        <Stat
          label="Emails, last 24 h"
          value={emailTotal}
          hint={`${e.delivered ?? 0} delivered · ${(e.bounced ?? 0) + (e.complained ?? 0) + (e.failed ?? 0)} problems`}
        />
        <Stat label="Emails waiting to send" value={o.outbox.pending} />
        <Stat label="Emails failed permanently" value={o.outbox.failed} hint={o.outbox.failed ? "See Email → Re-queue" : undefined} />
      </div>

      <section>
        <div className="mb-3 flex items-center justify-between">
          <h2 className="font-serif text-2xl">Recent admin activity</h2>
          <Link href="/admin/audit" className="text-sm text-primary hover:underline">
            Full audit log →
          </Link>
        </div>
        {o.recentAudit.length ? (
          <ul className="divide-y rounded-lg border bg-card">
            {o.recentAudit.map((a) => (
              <li key={a.id} className="flex flex-col gap-0.5 px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
                <span className="text-sm">{a.summary}</span>
                <span className="text-xs text-muted-foreground">
                  {a.actor_email} · {fmtDateTime(a.created_at)}
                </span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="rounded-lg border border-dashed p-6 text-center text-sm text-muted-foreground">No admin actions yet.</p>
        )}
      </section>
    </div>
  );
}
