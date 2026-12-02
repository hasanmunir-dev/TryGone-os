import type { Metadata } from "next";
import { Suspense } from "react";
import { MailIcon } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { NoAccess, PageHeader } from "@/components/shell/page-header";
import { getOrganization } from "@/lib/auth/dal";
import { getViewerTimeZone } from "@/lib/data/time-zone";
import { formatDateTime } from "@/lib/format";
import { can } from "@/lib/permissions/keys";
import { createClient } from "@/lib/supabase/server";
import { SendTestEmailButton } from "@/features/email/components/send-test-email-button";
import type { Database } from "@/types/database.types";

export const metadata: Metadata = { title: "Email logs" };

type Status = Database["public"]["Enums"]["email_status"];

const STATUS_STYLE: Record<Status, string> = {
  accepted: "border-transparent bg-muted text-muted-foreground",
  sent: "border-transparent bg-secondary text-secondary-foreground",
  delivered: "border-transparent bg-primary text-primary-foreground",
  delivery_delayed: "border-transparent bg-accent text-accent-foreground",
  bounced: "border-transparent bg-destructive/15 text-destructive",
  complained: "border-transparent bg-destructive/15 text-destructive",
  failed: "border-transparent bg-destructive/15 text-destructive",
};

export default function EmailLogsPage({ params }: PageProps<"/o/[orgSlug]/settings/email">) {
  return (
    <div className="mx-auto max-w-6xl">
      <Suspense fallback={<Skeleton className="h-96 w-full" />}>
        <EmailLogs params={params} />
      </Suspense>
    </div>
  );
}

async function EmailLogs({ params }: { params: PageProps<"/o/[orgSlug]/settings/email">["params"] }) {
  const { orgSlug } = await params;
  const org = await getOrganization(orgSlug);
  if (!can(org, "email.view_logs")) return <NoAccess permission="email.view_logs" />;

  const [supabase, timeZone] = await Promise.all([createClient(), getViewerTimeZone(org.id)]);
  // RLS: "email_logs: email.view_logs reads". Variables are never stored here.
  const { data: logs, error } = await supabase
    .from("email_logs")
    .select("id, template, category, to_email, subject, status, status_updated_at, failure_reason, created_at")
    .eq("organization_id", org.id)
    .order("created_at", { ascending: false })
    .limit(100);

  return (
    <>
      <PageHeader
        title="Email logs"
        description="Every email sent for this organization, with its latest delivery status from Resend. Times in ${timeZone}."
        actions={<SendTestEmailButton orgSlug={org.slug} />}
      />
      {error ? (
        <p className="text-sm text-destructive">Couldn&apos;t load email logs: {error.message}</p>
      ) : !logs?.length ? (
        <div className="rounded-lg border border-dashed p-12 text-center">
          <MailIcon className="mx-auto mb-2 size-6 text-muted-foreground" />
          <p className="text-sm text-muted-foreground">No emails yet. Send yourself a test email to check delivery.</p>
        </div>
      ) : (
        <div className="overflow-x-auto rounded-lg border bg-card">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Sent</TableHead>
                <TableHead>Recipient</TableHead>
                <TableHead>Subject</TableHead>
                <TableHead>Template</TableHead>
                <TableHead>Status</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {logs.map((log) => (
                <TableRow key={log.id}>
                  <TableCell className="whitespace-nowrap text-muted-foreground">{formatDateTime(log.created_at, timeZone)}</TableCell>
                  <TableCell className="max-w-56 truncate">{log.to_email}</TableCell>
                  <TableCell className="max-w-72 truncate" title={log.subject}>{log.subject}</TableCell>
                  <TableCell>
                    <code className="text-xs">{log.template}</code>
                  </TableCell>
                  <TableCell>
                    <Badge className={STATUS_STYLE[log.status]} title={log.failure_reason ?? undefined}>
                      {log.status.replace("_", " ")}
                    </Badge>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}
    </>
  );
}
