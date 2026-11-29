import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { FormDialog } from "@/components/forms/form-dialog";
import { PageHeader } from "@/components/shell/page-header";
import { declineAccessRequest } from "@/features/platform/actions";
import { fmtDateTime } from "@/features/platform/components/format";
import { listAccessRequests } from "@/features/platform/queries";
import { ApproveRequest } from "@/features/requests/approve-request";

export const metadata: Metadata = { title: "Access requests" };

export default function RequestsPage() {
  return (
    <div className="mx-auto max-w-4xl">
      <PageHeader title="Access requests" description="Organizations that asked for TryGone OS on the public site." />
      <Suspense fallback={<Skeleton className="h-96 w-full" />}>
        <Requests />
      </Suspense>
    </div>
  );
}

async function Requests() {
  const requests = await listAccessRequests();
  const pending = requests.filter((r) => r.status === "pending");
  const decided = requests.filter((r) => r.status !== "pending");

  return (
    <div className="space-y-6">
      {pending.length ? (
        pending.map((r) => (
          <Card key={r.id}>
            <CardHeader>
              <CardTitle className="font-serif text-2xl font-normal">{r.organization_name}</CardTitle>
              <CardDescription>
                {r.contact_name} ·{" "}
                <a href={`mailto:${r.email}`} className="underline underline-offset-4">
                  {r.email}
                </a>
                {r.phone ? ` · ${r.phone}` : ""} · {fmtDateTime(r.created_at)}
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-3">
              {r.team_size || r.website ? (
                <p className="text-sm text-muted-foreground">
                  {r.team_size ? `${r.team_size} people` : ""}
                  {r.team_size && r.website ? " · " : ""}
                  {/* Shown as text: the address comes from an anonymous form. */}
                  {r.website}
                </p>
              ) : null}
              {r.message ? <p className="text-sm whitespace-pre-wrap">{r.message}</p> : null}
              <div className="flex gap-2">
                <ApproveRequest requestId={r.id} name={r.organization_name} email={r.email} />
                <FormDialog
                  label="Decline"
                  size="sm"
                  variant="outline"
                  title={`Decline ${r.organization_name}?`}
                  description="No email is sent. Reply to them yourself if you want to explain."
                  fields={[{ name: "note", label: "Note for your records (optional)", type: "textarea", maxLength: 500 }]}
                  action={declineAccessRequest.bind(null, { requestId: r.id })}
                  submitLabel="Decline request"
                />
              </div>
            </CardContent>
          </Card>
        ))
      ) : (
        <p className="rounded-lg border bg-card p-6 text-sm text-muted-foreground">No requests are waiting.</p>
      )}

      {decided.length ? (
        <section className="space-y-2">
          <h2 className="font-serif text-2xl">Decided</h2>
          <ul className="divide-y rounded-lg border bg-card">
            {decided.map((r) => (
              <li key={r.id} className="flex flex-wrap items-center gap-2 p-3 text-sm">
                <span className="min-w-0 flex-1">
                  <span className="font-medium">{r.organization_name}</span>{" "}
                  <span className="text-muted-foreground">
                    · {r.email}
                    {r.decided_at ? ` · ${fmtDateTime(r.decided_at)}` : ""}
                    {r.decision_note ? ` · ${r.decision_note}` : ""}
                  </span>
                </span>
                <Badge variant={r.status === "approved" ? "default" : "outline"} className="capitalize">
                  {r.status}
                </Badge>
                {r.organization_id ? (
                  <Link href={`/admin/organizations/${r.organization_id}`} className="text-primary hover:underline">
                    Open
                  </Link>
                ) : null}
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </div>
  );
}
