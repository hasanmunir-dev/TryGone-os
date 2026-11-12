import type { Metadata } from "next";
import { Suspense } from "react";
import { RefreshCwIcon, SendIcon } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { PageHeader } from "@/components/shell/page-header";
import { getEmailOperations } from "@/features/platform/queries";
import { dispatchEmailsNow, requeueFailedEmails } from "@/features/platform/actions";
import { AdminActionButton } from "@/features/platform/components/admin-action-button";
import { fmtDateTime, Stat } from "@/features/platform/components/format";

export const metadata: Metadata = { title: "Email" };

export default function AdminEmailPage() {
  return (
    <div className="mx-auto max-w-6xl">
      <Suspense fallback={<Skeleton className="h-96 w-full" />}>
        <EmailOps />
      </Suspense>
    </div>
  );
}

async function EmailOps() {
  const { outbox, failed, logs, suppressed } = await getEmailOperations();

  return (
    <>
      <PageHeader
        title="Email"
        description="The application email queue and delivery across every organization. Auth emails (sign-up, reset) go through Supabase SMTP and appear in Resend, not here."
        actions={
          <>
            <AdminActionButton
              action={dispatchEmailsNow}
              payload={{}}
              label="Send queued now"
              icon={<SendIcon />}
              title="Run the email dispatcher now?"
              description="Sends up to 25 queued emails immediately instead of waiting for the next scheduled run."
              confirmLabel="Send now"
            />
            <AdminActionButton
              action={requeueFailedEmails}
              payload={{}}
              label="Re-queue failed"
              icon={<RefreshCwIcon />}
              title="Re-queue every failed email?"
              description={`${outbox.failed} email(s) go back into the queue with their attempts reset. Fix the cause first (see the errors below), or they'll fail again.`}
              confirmLabel="Re-queue"
            />
          </>
        }
      />

      <div className="mb-8 grid gap-3 sm:grid-cols-3 lg:grid-cols-6">
        <Stat label="Queued" value={outbox.queued} />
        <Stat label="Sending" value={outbox.processing} />
        <Stat label="Sent" value={outbox.sent} />
        <Stat label="Failed" value={outbox.failed} />
        <Stat label="Skipped" value={outbox.suppressed} hint="preferences / suppression" />
        <Stat label="Suppressed addresses" value={suppressed} hint="bounced or complained" />
      </div>

      {failed.length ? (
        <section className="mb-8">
          <h2 className="mb-3 font-serif text-2xl">Failed emails</h2>
          <div className="overflow-x-auto rounded-lg border bg-card">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Queued</TableHead>
                  <TableHead>Template</TableHead>
                  <TableHead>Recipient</TableHead>
                  <TableHead>Error</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {failed.map((f) => (
                  <TableRow key={f.id}>
                    <TableCell className="whitespace-nowrap text-muted-foreground">{fmtDateTime(f.created_at)}</TableCell>
                    <TableCell><code className="text-xs">{f.template}</code></TableCell>
                    <TableCell className="max-w-48 truncate">{f.to_email}</TableCell>
                    <TableCell className="max-w-96 text-xs whitespace-normal text-destructive">{f.last_error ?? "—"} ({f.attempts} attempts)</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        </section>
      ) : null}

      <section>
        <h2 className="mb-3 font-serif text-2xl">Recent deliveries</h2>
        <div className="overflow-x-auto rounded-lg border bg-card">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Sent</TableHead>
                <TableHead>Organization</TableHead>
                <TableHead>Recipient</TableHead>
                <TableHead>Subject</TableHead>
                <TableHead>Status</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {logs.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={5} className="py-10 text-center text-muted-foreground">No emails yet.</TableCell>
                </TableRow>
              ) : (
                logs.map((l) => (
                  <TableRow key={l.id}>
                    <TableCell className="whitespace-nowrap text-muted-foreground">{fmtDateTime(l.created_at)}</TableCell>
                    <TableCell className="max-w-40 truncate">{l.organization?.name ?? "—"}</TableCell>
                    <TableCell className="max-w-48 truncate">{l.to_email}</TableCell>
                    <TableCell className="max-w-64 truncate" title={l.subject}>{l.subject}</TableCell>
                    <TableCell>
                      <Badge
                        variant="outline"
                        className={["bounced", "complained", "failed"].includes(l.status) ? "border-destructive/40 text-destructive" : undefined}
                        title={l.failure_reason ?? undefined}
                      >
                        {l.status.replace("_", " ")}
                      </Badge>
                    </TableCell>
                  </TableRow>
                ))
              )}
            </TableBody>
          </Table>
        </div>
      </section>
    </>
  );
}
