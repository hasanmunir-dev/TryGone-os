import "server-only";
import { fetchPage, likeTerm } from "@/lib/list-params";
import { createAdminClient } from "@/lib/supabase/admin";
import { requirePlatformAdmin } from "@/lib/platform/admin";
import type { Database } from "@/types/database.types";

// Read models for the platform admin area. Every function authorizes the
// caller first (fresh platform_admins check), then reads with the service
// role. Never cached: admins should always see current state.

function countBy<T>(rows: T[], key: (r: T) => string) {
  const out: Record<string, number> = {};
  for (const r of rows) out[key(r)] = (out[key(r)] ?? 0) + 1;
  return out;
}

export async function getPlatformOverview() {
  await requirePlatformAdmin();
  const db = createAdminClient();
  const since24h = new Date(Date.now() - 24 * 3600 * 1000).toISOString();
  const since7d = new Date(Date.now() - 7 * 24 * 3600 * 1000).toISOString();
  const head = { count: "exact" as const, head: true };

  const [orgs, suspended, archived, users, newUsers, memberships, admins, emails, queued, failed, audit] = await Promise.all([
    db.from("organizations").select("id", head),
    db.from("organizations").select("id", head).not("suspended_at", "is", null),
    db.from("organizations").select("id", head).not("deleted_at", "is", null),
    db.from("profiles").select("id", head),
    db.from("profiles").select("id", head).gte("created_at", since7d),
    db.from("organization_memberships").select("id", head).eq("status", "active"),
    db.from("platform_admins").select("user_id", head),
    db.from("email_logs").select("status").gte("created_at", since24h).limit(10000),
    db.from("email_outbox").select("id", head).in("status", ["queued", "processing"]),
    db.from("email_outbox").select("id", head).eq("status", "failed"),
    db.from("platform_audit_log").select("id, actor_email, action, summary, created_at").order("created_at", { ascending: false }).limit(8),
  ]);

  return {
    organizations: { total: orgs.count ?? 0, suspended: suspended.count ?? 0, archived: archived.count ?? 0 },
    users: { total: users.count ?? 0, newThisWeek: newUsers.count ?? 0 },
    activeMemberships: memberships.count ?? 0,
    platformAdmins: admins.count ?? 0,
    email24h: countBy(emails.data ?? [], (e) => e.status),
    outbox: { pending: queued.count ?? 0, failed: failed.count ?? 0 },
    recentAudit: audit.data ?? [],
  };
}

export type OrgStatusFilter = "all" | "active" | "suspended" | "archived";

export async function listOrganizations({ q, status, page }: { q?: string; status?: OrgStatusFilter; page?: number }) {
  await requirePlatformAdmin();
  const db = createAdminClient();
  const term = likeTerm(q ?? "");

  const result = await fetchPage((from, to) => {
    let query = db
      .from("organizations")
      .select("id, name, slug, created_at, suspended_at, deleted_at", { count: "exact" })
      .order("created_at", { ascending: false })
      .order("id");
    if (term) query = query.or(`name.ilike.%${term}%,slug.ilike.%${term}%`);
    if (status === "active") query = query.is("suspended_at", null).is("deleted_at", null);
    if (status === "suspended") query = query.not("suspended_at", "is", null);
    if (status === "archived") query = query.not("deleted_at", "is", null);
    return query.range(from, to);
  }, page ?? 1);
  const ids = result.rows.map((o) => o.id);
  const members = ids.length
    ? (await db.from("organization_memberships").select("organization_id").in("organization_id", ids).eq("status", "active")).data ?? []
    : [];
  const memberCounts = countBy(members, (m) => m.organization_id);

  return { ...result, rows: result.rows.map((o) => ({ ...o, members: memberCounts[o.id] ?? 0 })) };
}

export async function getOrganizationDetail(id: string) {
  await requirePlatformAdmin();
  const db = createAdminClient();

  const [org, settings, memberships, roles, invitations, audit] = await Promise.all([
    db.from("organizations").select("*").eq("id", id).maybeSingle(),
    db.from("organization_settings").select("timezone").eq("organization_id", id).maybeSingle(),
    db
      .from("organization_memberships")
      .select("id, user_id, status, title, joined_at, membership_roles(role:roles(key, name, grants_all))")
      .eq("organization_id", id)
      .order("joined_at"),
    db.from("roles").select("id, key, name, grants_all").eq("organization_id", id).order("position"),
    db.from("organization_invitations").select("id", { count: "exact", head: true }).eq("organization_id", id).eq("status", "pending"),
    db
      .from("platform_audit_log")
      .select("id, actor_email, action, summary, created_at")
      .eq("target_type", "organization")
      .eq("target_id", id)
      .order("created_at", { ascending: false })
      .limit(500),
  ]);
  if (!org.data) return null;

  const userIds = (memberships.data ?? []).map((m) => m.user_id);
  const profiles = userIds.length
    ? (await db.from("profiles").select("id, email, full_name").in("id", userIds)).data ?? []
    : [];
  const byId = new Map(profiles.map((p) => [p.id, p]));

  return {
    org: { ...org.data, timezone: settings.data?.timezone ?? "UTC" },
    members: (memberships.data ?? []).map((m) => {
      const r = (m.membership_roles ?? []).map((mr) => mr.role).filter((x) => x !== null);
      return {
        membershipId: m.id,
        userId: m.user_id,
        status: m.status,
        title: m.title,
        joinedAt: m.joined_at,
        email: byId.get(m.user_id)?.email ?? "(deleted user)",
        name: byId.get(m.user_id)?.full_name ?? null,
        roles: r.map((x) => ({ key: x.key, name: x.name })),
        isOwner: r.some((x) => x.grants_all),
      };
    }),
    roles: roles.data ?? [],
    pendingInvitations: invitations.count ?? 0,
    audit: audit.data ?? [],
  };
}

export async function listUsers({ q, page }: { q?: string; page?: number }) {
  await requirePlatformAdmin();
  const db = createAdminClient();
  const term = likeTerm(q ?? "");

  const result = await fetchPage((from, to) => {
    let query = db
      .from("profiles")
      .select("id, email, full_name, created_at", { count: "exact" })
      .order("created_at", { ascending: false })
      .order("id");
    if (term) query = query.or(`email.ilike.%${term}%,full_name.ilike.%${term}%`);
    return query.range(from, to);
  }, page ?? 1);

  const ids = result.rows.map((u) => u.id);
  const [memberships, admins] = ids.length
    ? await Promise.all([
        db.from("organization_memberships").select("user_id").in("user_id", ids).eq("status", "active"),
        db.from("platform_admins").select("user_id").in("user_id", ids),
      ])
    : [{ data: [] }, { data: [] }];
  const orgCounts = countBy(memberships.data ?? [], (m) => m.user_id);
  const adminSet = new Set((admins.data ?? []).map((a) => a.user_id));

  return {
    ...result,
    rows: result.rows.map((u) => ({ ...u, organizations: orgCounts[u.id] ?? 0, isPlatformAdmin: adminSet.has(u.id) })),
  };
}

export async function getUserDetail(id: string) {
  await requirePlatformAdmin();
  const db = createAdminClient();

  const [auth, profile, memberships, admin, audit] = await Promise.all([
    db.auth.admin.getUserById(id),
    db.from("profiles").select("email, full_name, display_name, headline, phone, timezone, created_at").eq("id", id).maybeSingle(),
    db
      .from("organization_memberships")
      .select("id, status, joined_at, organization:organizations(id, name, slug, suspended_at, deleted_at), membership_roles(role:roles(name, grants_all))")
      .eq("user_id", id)
      .order("joined_at"),
    db.from("platform_admins").select("note, created_at, granted_by").eq("user_id", id).maybeSingle(),
    db
      .from("platform_audit_log")
      .select("id, actor_email, action, summary, created_at")
      .in("target_type", ["user", "platform_admin"])
      .eq("target_id", id)
      .order("created_at", { ascending: false })
      .limit(500),
  ]);
  const user = auth.data?.user;
  if (!user && !profile.data) return null;

  return {
    id,
    email: user?.email ?? profile.data?.email ?? "",
    profile: profile.data,
    auth: user
      ? {
          createdAt: user.created_at,
          lastSignInAt: user.last_sign_in_at ?? null,
          emailConfirmedAt: user.email_confirmed_at ?? null,
          bannedUntil: (user as { banned_until?: string | null }).banned_until ?? null,
          providers: (user.app_metadata?.providers as string[] | undefined) ?? [],
        }
      : null,
    memberships: (memberships.data ?? []).map((m) => ({
      id: m.id,
      status: m.status,
      joinedAt: m.joined_at,
      organization: m.organization,
      roles: (m.membership_roles ?? []).map((mr) => mr.role?.name).filter(Boolean) as string[],
    })),
    platformAdmin: admin.data,
    audit: audit.data ?? [],
  };
}

export async function getEmailOperations(filters: {
  failedPage: number;
  page: number;
  search?: string;
  status?: Database["public"]["Enums"]["email_status"];
}) {
  await requirePlatformAdmin();
  const db = createAdminClient();
  const statuses = ["queued", "processing", "sent", "failed", "suppressed", "cancelled"] as const;
  const head = { count: "exact" as const, head: true };
  const term = likeTerm(filters.search ?? "");

  const [counts, failed, logs, suppressions] = await Promise.all([
    Promise.all(statuses.map((s) => db.from("email_outbox").select("id", head).eq("status", s))),
    fetchPage(
      (from, to) =>
        db
          .from("email_outbox")
          .select("id, template, to_email, attempts, last_error, created_at", { count: "exact" })
          .eq("status", "failed")
          .order("created_at", { ascending: false })
          .order("id")
          .range(from, to),
      filters.failedPage,
      10,
    ),
    fetchPage((from, to) => {
      let query = db
        .from("email_logs")
        .select("id, template, to_email, subject, status, failure_reason, created_at, organization:organizations(name, slug)", {
          count: "exact",
        })
        .order("created_at", { ascending: false })
        .order("id");
      if (filters.status) query = query.eq("status", filters.status);
      if (term) query = query.or(`to_email.ilike.%${term}%,subject.ilike.%${term}%,template.ilike.%${term}%`);
      return query.range(from, to);
    }, filters.page),
    db.from("email_suppressions").select("email", head),
  ]);

  return {
    outbox: Object.fromEntries(statuses.map((s, i) => [s, counts[i].count ?? 0])) as Record<(typeof statuses)[number], number>,
    failed,
    logs,
    suppressed: suppressions.count ?? 0,
  };
}

export async function listAuditLog({ targetType, search, page }: { targetType?: string; search?: string; page: number }) {
  await requirePlatformAdmin();
  const db = createAdminClient();
  const term = likeTerm(search ?? "");
  return fetchPage((from, to) => {
    let query = db
      .from("platform_audit_log")
      .select("id, actor_email, action, target_type, target_id, summary, details, created_at", { count: "exact" })
      .order("created_at", { ascending: false })
      .order("id");
    if (targetType) query = query.eq("target_type", targetType);
    if (term) query = query.or(`summary.ilike.%${term}%,actor_email.ilike.%${term}%,action.ilike.%${term}%`);
    return query.range(from, to);
  }, page);
}

export async function listErrors({ search, page }: { search?: string; page: number }) {
  await requirePlatformAdmin();
  const db = createAdminClient();
  const term = likeTerm(search ?? "");
  return fetchPage((from, to) => {
    let query = db
      .from("app_errors")
      .select("id, message, digest, method, path, stack, created_at", { count: "exact" })
      .order("created_at", { ascending: false })
      .order("id");
    if (term) query = query.or(`message.ilike.%${term}%,path.ilike.%${term}%,digest.ilike.%${term}%`);
    return query.range(from, to);
  }, page);
}

export async function listAccessRequests({ status, search, page }: { status: string; search?: string; page: number }) {
  await requirePlatformAdmin();
  const db = createAdminClient();
  const term = likeTerm(search ?? "");
  return fetchPage(
    (from, to) => {
      let query = db
        .from("access_requests")
        .select(
          "id, organization_name, contact_name, email, phone, website, team_size, message, status, decision_note, decided_at, organization_id, created_at",
          { count: "exact" },
        )
        .eq("status", status)
        .order("created_at", { ascending: false })
        .order("id");
      if (term) query = query.or(`organization_name.ilike.%${term}%,contact_name.ilike.%${term}%,email.ilike.%${term}%`);
      return query.range(from, to);
    },
    page,
    10,
  );
}

export async function countPendingRequests() {
  await requirePlatformAdmin();
  const { count } = await createAdminClient()
    .from("access_requests")
    .select("id", { count: "exact", head: true })
    .eq("status", "pending");
  return count ?? 0;
}
