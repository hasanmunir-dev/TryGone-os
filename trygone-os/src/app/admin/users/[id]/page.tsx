import Link from "next/link";
import { Suspense } from "react";
import { notFound } from "next/navigation";
import { BanIcon, KeyRoundIcon, ShieldCheckIcon, ShieldOffIcon, UnlockIcon } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { Pagination } from "@/components/filters/pagination";
import { pageParam, paginate } from "@/lib/list-params";
import { getPlatformAdmin } from "@/lib/platform/admin";
import { getUserDetail } from "@/features/platform/queries";
import { banUser, grantPlatformAdmin, revokePlatformAdmin, sendPasswordReset, unbanUser } from "@/features/platform/actions";
import { AdminActionButton } from "@/features/platform/components/admin-action-button";
import { fmtDate, fmtDateTime, OrgStatusBadge } from "@/features/platform/components/format";

export default function AdminUserPage({ params, searchParams }: PageProps<"/admin/users/[id]">) {
  return (
    <div className="mx-auto max-w-5xl">
      <Suspense fallback={<Skeleton className="h-96 w-full" />}>
        <User params={params} searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="grid grid-cols-[10rem_1fr] gap-2 py-1.5 text-sm">
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="min-w-0 break-words">{children}</dd>
    </div>
  );
}

async function User({ params, searchParams }: PageProps<"/admin/users/[id]">) {
  const [{ id }, query] = await Promise.all([params, searchParams]);
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const [u, me] = await Promise.all([getUserDetail(id), getPlatformAdmin()]);
  if (!u) notFound();
  const blocked = Boolean(u.auth?.bannedUntil && new Date(u.auth.bannedUntil) > new Date());
  const isSelf = me?.id === u.id;
  const history = paginate(u.audit, pageParam(query, "historyPage"), 10);

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <Link href="/admin/users" className="text-sm text-muted-foreground hover:text-foreground">
            ← Users
          </Link>
          <h1 className="mt-1 flex flex-wrap items-center gap-3 font-serif text-3xl">
            {u.profile?.full_name ?? u.email}
            {u.platformAdmin ? <Badge className="border-transparent bg-clay text-white">Platform admin</Badge> : null}
            {blocked ? <Badge className="border-transparent bg-destructive/15 text-destructive">Blocked</Badge> : null}
            {isSelf ? <Badge variant="outline">You</Badge> : null}
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">{u.email}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <AdminActionButton
            action={sendPasswordReset}
            payload={{ userId: u.id }}
            label="Send password reset"
            icon={<KeyRoundIcon />}
            title="Send a password reset email?"
            description={`${u.email} gets a link to choose a new password. Their current password keeps working until they do.`}
          />
          {u.platformAdmin ? (
            <AdminActionButton
              action={revokePlatformAdmin}
              payload={{ userId: u.id }}
              label="Remove platform admin"
              icon={<ShieldOffIcon />}
              destructive
              title="Remove platform admin access?"
              description={isSelf ? "You will lose access to this admin area immediately." : `${u.email} loses access to this admin area immediately.`}
            />
          ) : (
            <AdminActionButton
              action={grantPlatformAdmin}
              payload={{ userId: u.id }}
              label="Make platform admin"
              icon={<ShieldCheckIcon />}
              title={`Make ${u.email} a platform admin?`}
              description="They will be able to manage every organization and user on TryGone OS, suspend organizations, change roles and block accounts. Only grant this to TryGone staff."
              field={{ name: "note", label: "Note (why)", placeholder: "e.g. support team", hint: "At least 3 characters. Recorded in the audit log." }}
            />
          )}
          {blocked ? (
            <AdminActionButton
              action={unbanUser}
              payload={{ userId: u.id }}
              label="Unblock"
              icon={<UnlockIcon />}
              title={`Unblock ${u.email}?`}
              description="They can sign in again."
            />
          ) : !isSelf && !u.platformAdmin ? (
            <AdminActionButton
              action={banUser}
              payload={{ userId: u.id }}
              label="Block sign-in"
              icon={<BanIcon />}
              destructive
              title={`Block ${u.email}?`}
              description="They can't sign in or refresh their session. A session that's already open ends when its access token expires (about an hour at most). Their data and memberships are kept."
              field={{ name: "reason", label: "Reason", hint: "Recorded in the audit log." }}
            />
          ) : null}
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle className="font-serif text-xl font-normal">Account</CardTitle>
          </CardHeader>
          <CardContent>
            <dl>
              <Row label="Signed up">{fmtDateTime(u.auth?.createdAt)}</Row>
              <Row label="Email confirmed">{u.auth?.emailConfirmedAt ? fmtDateTime(u.auth.emailConfirmedAt) : "Not confirmed"}</Row>
              <Row label="Last sign-in">{fmtDateTime(u.auth?.lastSignInAt)}</Row>
              <Row label="Sign-in methods">{u.auth?.providers.join(", ") || "—"}</Row>
              <Row label="Blocked until">{blocked ? fmtDateTime(u.auth?.bannedUntil) : "—"}</Row>
              <Row label="Display name">{u.profile?.display_name ?? "—"}</Row>
              <Row label="Headline">{u.profile?.headline ?? "—"}</Row>
              <Row label="Phone">{u.profile?.phone ?? "—"}</Row>
              <Row label="Time zone">{u.profile?.timezone ?? "—"}</Row>
              {u.platformAdmin ? (
                <Row label="Admin since">
                  {fmtDate(u.platformAdmin.created_at)}
                  {u.platformAdmin.note ? ` · ${u.platformAdmin.note}` : ""}
                </Row>
              ) : null}
            </dl>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="font-serif text-xl font-normal">Organizations</CardTitle>
          </CardHeader>
          <CardContent>
            {u.memberships.length ? (
              <ul className="divide-y text-sm">
                {u.memberships.map((m) => (
                  <li key={m.id} className="flex items-center justify-between gap-3 py-2">
                    <span className="min-w-0">
                      {m.organization ? (
                        <Link href={`/admin/organizations/${m.organization.id}`} className="font-medium hover:underline">
                          {m.organization.name}
                        </Link>
                      ) : (
                        "—"
                      )}
                      <span className="block text-xs text-muted-foreground">
                        {m.roles.join(", ") || "No role"} · {m.status}
                      </span>
                    </span>
                    {m.organization ? (
                      <OrgStatusBadge suspendedAt={m.organization.suspended_at} deletedAt={m.organization.deleted_at} />
                    ) : null}
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-sm text-muted-foreground">Not a member of any organization.</p>
            )}
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="font-serif text-xl font-normal">Admin history</CardTitle>
        </CardHeader>
        <CardContent className="group/list">
          {u.audit.length ? (
            <ul className="divide-y text-sm">
              {history.rows.map((a) => (
                <li key={a.id} className="flex flex-col py-2 sm:flex-row sm:justify-between">
                  <span>{a.summary}</span>
                  <span className="text-xs text-muted-foreground">
                    {a.actor_email} · {fmtDateTime(a.created_at)}
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-muted-foreground">No platform admin actions on this user yet.</p>
          )}
          <Pagination {...history} param="historyPage" />
        </CardContent>
      </Card>
    </div>
  );
}
