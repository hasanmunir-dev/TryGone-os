// End-to-end verification of Phase 1 against the real Supabase project and a
// running app (local dev or a deployment). Creates throwaway users on
// resend.dev test addresses, exercises auth, RBAC/RLS, the app's routes,
// realtime and email, then deletes everything it created.
//
// usage: node scripts/verify-e2e.mjs . <appUrl>   (reads .env.local; writes to that Supabase project, then cleans up)
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
import { randomBytes } from "node:crypto";
import path from "node:path";

const [projectDirArg = ".", appUrl = "http://localhost:3000"] = process.argv.slice(2);
const projectDir = path.resolve(projectDirArg);
const require = createRequire(path.join(projectDir, "package.json"));
const { createClient } = require("@supabase/supabase-js");

const env = Object.fromEntries(
  readFileSync(path.join(projectDir, ".env.local"), "utf8")
    .split(/\r?\n/)
    .map((l) => l.match(/^\s*([A-Z_]+)\s*=\s*(.*)$/))
    .filter(Boolean)
    .map((m) => {
      let v = m[2].trim();
      if (v.startsWith('"')) v = v.slice(1, v.indexOf('"', 1));
      else v = v.replace(/\s+#.*$/, "").trim();
      return [m[1], v];
    }),
);
const SUPABASE_URL = env.NEXT_PUBLIC_SUPABASE_URL;
const PUBLISHABLE = env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
const SECRET = env.SUPABASE_SECRET_KEY;
const INTERNAL = process.env.INTERNAL_API_SECRET_OVERRIDE ?? env.INTERNAL_API_SECRET;
const ref = new URL(SUPABASE_URL).hostname.split(".")[0];

const admin = createClient(SUPABASE_URL, SECRET, { auth: { persistSession: false, autoRefreshToken: false } });
const anonClient = () => createClient(SUPABASE_URL, PUBLISHABLE, { auth: { persistSession: false, autoRefreshToken: false } });

let passed = 0, failed = 0;
const results = [];
function check(name, ok, detail = "") {
  if (ok) passed++; else failed++;
  results.push(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? `  — ${detail}` : ""}`);
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? `  — ${detail}` : ""}`);
}

const run = randomBytes(3).toString("hex");
const password = `T3st-${randomBytes(9).toString("base64url")}`;
const ownerEmail = `delivered+tgos-owner-${run}@resend.dev`;
const outsiderEmail = `delivered+tgos-outsider-${run}@resend.dev`;
const created = { users: [], orgs: [] };

async function makeUser(email, fullName) {
  const { data, error } = await admin.auth.admin.createUser({ email, password, email_confirm: true, user_metadata: { full_name: fullName } });
  if (error) throw new Error(`createUser ${email}: ${error.message}`);
  created.users.push(data.user.id);
  const client = anonClient();
  const { data: s, error: e2 } = await client.auth.signInWithPassword({ email, password });
  if (e2) throw new Error(`signIn ${email}: ${e2.message}`);
  return { id: data.user.id, client, session: s.session };
}

// @supabase/ssr cookie format: "base64-" + base64url(JSON), chunked at 3180 chars.
function sessionCookie(session) {
  const name = `sb-${ref}-auth-token`;
  const value = "base64-" + Buffer.from(JSON.stringify(session)).toString("base64url");
  if (value.length <= 3180) return `${name}=${value}`;
  const parts = [];
  for (let i = 0, n = 0; i < value.length; i += 3180, n++) parts.push(`${name}.${n}=${value.slice(i, i + 3180)}`);
  return parts.join("; ");
}

async function get(pathname, cookie) {
  const res = await fetch(appUrl + pathname, { redirect: "manual", headers: cookie ? { cookie } : {} });
  const text = res.status === 200 ? await res.text() : "";
  return { status: res.status, location: res.headers.get("location") ?? "", text };
}

try {
  console.log(`App: ${appUrl}  Supabase: ${ref}  run: ${run}\n`);

  // ── Authentication ─────────────────────────────────────────────────────
  const owner = await makeUser(ownerEmail, "Tess Owner");
  const outsider = await makeUser(outsiderEmail, "Omar Outsider");
  check("auth: confirmed users can sign in with password", Boolean(owner.session && outsider.session));

  const badLogin = await anonClient().auth.signInWithPassword({ email: ownerEmail, password: "wrong-password-1" });
  check("auth: wrong password is rejected", Boolean(badLogin.error));

  const profile = await owner.client.from("profiles").select("email, full_name").eq("id", owner.id).single();
  check("auth: signup trigger created the profile row", profile.data?.email === ownerEmail && profile.data?.full_name === "Tess Owner", JSON.stringify(profile.data));

  const ownerCookie = sessionCookie(owner.session);
  const outsiderCookie = sessionCookie(outsider.session);

  let r = await get("/o/anything");
  check("proxy: signed-out visit to a workspace redirects to /login with next", r.status === 307 && r.location.includes("/login?next=%2Fo%2Fanything"), `${r.status} ${r.location}`);
  r = await get("/onboarding");
  check("proxy: signed-out /onboarding redirects to /login", r.status === 307 && r.location.includes("/login"), `${r.status}`);
  r = await get("/login", ownerCookie);
  check("proxy: signed-in visit to /login redirects to /", r.status === 307 && new URL(r.location, appUrl).pathname === "/", `${r.status} ${r.location}`);
  r = await get("/login");
  check("auth UI: /login renders", r.status === 200 && r.text.includes("Sign in"));
  r = await get("/signup");
  check("auth UI: /signup renders", r.status === 200 && r.text.includes("Create your account"));
  r = await get("/auth/confirm?token_hash=bogus&type=email&next=/onboarding");
  check("auth: invalid confirmation link goes to /auth/error", r.status === 307 && r.location.includes("/auth/error"), `${r.status} ${r.location}`);
  r = await get("/auth/confirm?token_hash=x&type=email&next=//evil.example");
  check("auth: open-redirect `next` is neutralised", !r.location.includes("evil.example"), r.location);

  // ── Organization foundation ────────────────────────────────────────────
  r = await get("/", ownerCookie);
  check("routing: new user without an org is sent to onboarding", r.status === 200 ? r.text.includes("/onboarding") : r.location.includes("/onboarding"), `${r.status} ${r.location}`);

  const slug = `tgos-test-${run}`;
  const { data: org, error: orgErr } = await owner.client.rpc("create_organization", { p_name: `TGOS Test ${run}`, p_slug: slug });
  check("org: create_organization RPC (user JWT) succeeds", !orgErr && org?.slug === slug, orgErr?.message);
  if (org) created.orgs.push(org.id);

  const { data: mine } = await owner.client.rpc("my_organizations");
  const mineOrg = mine?.find((o) => o.slug === slug);
  check("rbac: creator is Owner with every permission (34)", mineOrg?.is_owner === true && mineOrg.permissions.length === 34, `${mineOrg?.permissions.length} perms, roles ${mineOrg?.role_keys}`);

  const { data: roles } = await owner.client.from("roles").select("key").eq("organization_id", org.id);
  check("rbac: 11 default roles seeded", roles?.length === 11, `${roles?.length}`);

  const { error: dupErr } = await owner.client.rpc("create_organization", { p_name: "Dup", p_slug: slug });
  check("org: duplicate slug is rejected (23505)", dupErr?.code === "23505", dupErr?.code);

  r = await get(`/o/${slug}`, ownerCookie);
  check("shell: owner sees the workspace dashboard", r.status === 200 && r.text.includes(`TGOS Test ${run}`), `${r.status}`);
  r = await get(`/o/${slug}/settings/email`, ownerCookie);
  check("shell: owner can open email logs", r.status === 200 && r.text.includes("Email logs") && !r.text.includes("have access"), `${r.status}`);
  r = await get(`/o/${slug}/settings/roles`, ownerCookie);
  check("shell: roles matrix renders", r.status === 200 && r.text.includes("finance.view"), `${r.status}`);

  // ── Authorization: outsider ────────────────────────────────────────────
  const { data: outsiderOrgs } = await outsider.client.rpc("my_organizations");
  check("rls: outsider has no organizations", (outsiderOrgs ?? []).length === 0);
  const peek = await outsider.client.from("organizations").select("id").eq("id", org.id);
  check("rls: outsider cannot read the org", (peek.data ?? []).length === 0);
  const hijack = await outsider.client.from("organizations").update({ name: "pwned" }).eq("id", org.id).select("id");
  check("rls: outsider cannot update the org", (hijack.data ?? []).length === 0);
  const selfJoin = await outsider.client.from("organization_memberships").insert({ organization_id: org.id, user_id: outsider.id });
  check("rls: outsider cannot insert themselves as a member", Boolean(selfJoin.error), selfJoin.error?.code);
  r = await get(`/o/${slug}`, outsiderCookie);
  check("shell: outsider gets 404 for a foreign workspace", r.status === 404 || (r.status === 200 && r.text.includes("find that")), `${r.status}`);

  // ── Authorization: member with Employee role ───────────────────────────
  const { data: membership, error: mErr } = await admin
    .from("organization_memberships").insert({ organization_id: org.id, user_id: outsider.id }).select("id").single();
  const employeeRole = (await admin.from("roles").select("id").eq("organization_id", org.id).eq("key", "employee").single()).data;
  const ownerRole = (await admin.from("roles").select("id").eq("organization_id", org.id).eq("key", "owner").single()).data;
  await admin.from("membership_roles").insert({ membership_id: membership.id, role_id: employeeRole.id, organization_id: org.id });
  check("setup: outsider added as Employee (stand-in for Phase 2 invitations)", !mErr);

  const { data: empOrgs } = await outsider.client.rpc("my_organizations");
  const empOrg = empOrgs?.find((o) => o.slug === slug);
  check("rbac: employee permissions = channels.create + expenses.submit", JSON.stringify([...(empOrg?.permissions ?? [])].sort()) === JSON.stringify(["channels.create", "expenses.submit"]), JSON.stringify(empOrg?.permissions));
  const empEdit = await outsider.client.from("organizations").update({ name: "pwned" }).eq("id", org.id).select("id");
  check("rls: employee cannot edit org settings (no org.manage)", (empEdit.data ?? []).length === 0);
  const escalate = await outsider.client.from("membership_roles").insert({ membership_id: membership.id, role_id: ownerRole.id, organization_id: org.id });
  check("guard: employee cannot grant themselves Owner", Boolean(escalate.error), escalate.error?.message);
  const logsAsEmp = await outsider.client.from("email_logs").select("id").eq("organization_id", org.id);
  check("rls: employee cannot read email logs", (logsAsEmp.data ?? []).length === 0);
  const empCookie = sessionCookie((await outsider.client.auth.getSession()).data.session);
  r = await get(`/o/${slug}`, empCookie);
  check("shell: employee can open the dashboard", r.status === 200 && r.text.includes(`TGOS Test ${run}`), `${r.status}`);
  r = await get(`/o/${slug}/settings/email`, empCookie);
  check("shell: employee sees 'no access' on email logs", r.status === 200 && r.text.includes("have access"), `${r.status}`);

  // Owner-side guard: removing the last owner is refused.
  const ownerMembership = (await admin.from("organization_memberships").select("id").eq("organization_id", org.id).eq("user_id", owner.id).single()).data;
  const lastOwner = await owner.client.from("membership_roles").delete().eq("membership_id", ownerMembership.id).eq("role_id", ownerRole.id).select("role_id");
  check("guard: the last owner cannot remove their Owner role", Boolean(lastOwner.error), lastOwner.error?.message);

  // Direct client CRUD (own profile, own notification prefs).
  const prof = await owner.client.from("profiles").update({ headline: "QA" }).eq("id", owner.id).select("headline");
  check("direct CRUD: user updates own profile", prof.data?.[0]?.headline === "QA", prof.error?.message);
  const other = await owner.client.from("profiles").update({ headline: "x" }).eq("id", outsider.id).select("id");
  check("direct CRUD: user cannot update someone else's profile", (other.data ?? []).length === 0);
  const emailChange = await owner.client.from("profiles").update({ email: "hijack@example.com" }).eq("id", owner.id);
  check("guard: profile email can't be changed directly", Boolean(emailChange.error), emailChange.error?.message);
  const pref = await owner.client.from("notification_preferences").upsert({ user_id: owner.id, category: "tasks", in_app: true, email: false }, { onConflict: "user_id,category" }).select("email");
  check("direct CRUD: notification preference upsert", pref.data?.[0]?.email === false, pref.error?.message);
  const anonRead = await anonClient().from("organizations").select("id").limit(1);
  check("rls: anon cannot read organizations", (anonRead.data ?? []).length === 0);

  // ── Realtime: notification broadcast on user:{id} ──────────────────────
  {
    const client = owner.client;
    await client.realtime.setAuth(owner.session.access_token);
    const statuses = [];
    const received = new Promise((resolve) => {
      const timer = setTimeout(() => resolve(null), 12000);
      const channel = client.channel(`user:${owner.id}`, { config: { private: true } });
      channel.on("broadcast", { event: "*" }, (msg) => { clearTimeout(timer); resolve(msg); client.removeChannel(channel); })
        .subscribe(async (status, err) => {
          statuses.push(status + (err ? `:${err.message}` : ""));
          if (status === "SUBSCRIBED") {
            await admin.from("notifications").insert({ user_id: owner.id, organization_id: org.id, category: "system", type: "qa.ping", title: "Realtime check" });
          }
        });
    });
    const msg = await received;
    check("realtime: notification broadcast reaches user:{id}", msg?.payload?.record?.title === "Realtime check", msg ? `event ${msg.event}` : `timed out; channel statuses: ${statuses.join(", ")}`);

    const intruder = outsider.client;
    await intruder.realtime.setAuth((await intruder.auth.getSession()).data.session.access_token);
    const snoop = await new Promise((resolve) => {
      const timer = setTimeout(() => resolve("timeout"), 8000);
      intruder.channel(`user:${owner.id}`, { config: { private: true } }).subscribe((status) => {
        if (status === "CHANNEL_ERROR" || status === "TIMED_OUT") { clearTimeout(timer); resolve("denied"); }
        if (status === "SUBSCRIBED") { clearTimeout(timer); resolve("joined"); }
      });
    });
    check("realtime: another user cannot join user:{owner}", snoop === "denied", snoop);
    await intruder.removeAllChannels();
    await owner.client.removeAllChannels();
  }

  // ── Email: outbox → dispatcher → Resend → email_logs ───────────────────
  let res = await fetch(`${appUrl}/api/internal/email/dispatch`, { method: "POST", headers: { authorization: "Bearer wrong" } });
  check("email: dispatcher rejects a wrong secret (401)", res.status === 401, `${res.status}`);
  res = await fetch(`${appUrl}/api/webhooks/resend`, { method: "POST", body: "{}", headers: { "svix-id": "x", "svix-timestamp": "1", "svix-signature": "v1,bad" } });
  check("email: webhook rejects a bad signature (400)", res.status === 400, `${res.status}`);

  const { data: outboxId, error: enqErr } = await admin.rpc("enqueue_email", {
    p_template: "SYSTEM_NOTICE", p_to_email: ownerEmail, p_category: "system", p_is_essential: true,
    p_organization_id: org.id, p_to_user_id: owner.id, p_idempotency_key: `qa:${run}`,
    p_variables: { subject: `TryGone OS delivery check ${run}`, heading: "Delivery check", message: "Automated Phase 1 verification." },
  });
  check("email: enqueue_email wrote an outbox row", Boolean(outboxId) && !enqErr, enqErr?.message);

  res = await fetch(`${appUrl}/api/internal/email/dispatch`, { method: "POST", headers: { authorization: `Bearer ${INTERNAL}`, "content-type": "application/json" }, body: "{}" });
  const body = await res.json().catch(() => ({}));
  check("email: dispatcher accepted the call", res.status === 200, `${res.status} ${JSON.stringify(body)}`);

  const outbox = (await admin.from("email_outbox").select("status, last_error, attempts").eq("id", outboxId).single()).data;
  check("email: outbox row marked sent", outbox?.status === "sent", JSON.stringify(outbox));
  const log = (await admin.from("email_logs").select("status, provider_message_id, failure_reason, from_email").eq("outbox_id", outboxId).maybeSingle()).data;
  check("email: Resend accepted it (email_logs has a provider id)", log?.status === "accepted" && Boolean(log.provider_message_id), JSON.stringify(log));

  const ownerLogs = await owner.client.from("email_logs").select("id").eq("organization_id", org.id);
  check("rls: owner (email.view_logs) can read the org's email logs", (ownerLogs.data ?? []).length >= 1, `${ownerLogs.data?.length}`);
  r = await get(`/o/${slug}/settings/email`, ownerCookie);
  check("shell: email log row is visible on the page", r.status === 200 && r.text.includes(`delivery check ${run}`), `${r.status}`);

  // ── Platform admin (migration 20261113000100) ───────────────────────────
  const probe = await admin.from("platform_admins").select("user_id").limit(1);
  if (probe.error) {
    console.log("SKIP  platform admin checks: apply supabase/migrations/20261113000100_platform_admin.sql first");
  } else {
    r = await get("/admin", ownerCookie);
    check("platform: non-admin gets 404 for /admin", r.status === 404 || (r.status === 200 && !r.text.includes("Platform overview")), `${r.status}`);
    const leak = await owner.client.from("platform_admins").select("user_id");
    check("platform: clients cannot read platform_admins", Boolean(leak.error) || (leak.data ?? []).length === 0, leak.error?.message);
    const forge = await owner.client.from("platform_admins").insert({ user_id: owner.id });
    check("platform: clients cannot make themselves admin", Boolean(forge.error), forge.error?.message);
    const selfSuspend = await owner.client.from("organizations").update({ suspended_at: new Date().toISOString() }).eq("id", org.id);
    check("platform: an org owner cannot suspend/unsuspend their org", Boolean(selfSuspend.error), selfSuspend.error?.message);

    await admin.from("platform_admins").insert({ user_id: owner.id, note: `qa ${run}` });
    r = await get("/admin", ownerCookie);
    check("platform: admin can open /admin", r.status === 200 && r.text.includes("Platform overview"), `${r.status}`);
    r = await get(`/admin/organizations/${org.id}`, ownerCookie);
    check("platform: admin sees the organization detail", r.status === 200 && r.text.includes(`TGOS Test ${run}`), `${r.status}`);
    r = await get(`/admin/users/${outsider.id}`, ownerCookie);
    check("platform: admin sees a user's detail", r.status === 200 && r.text.includes(outsiderEmail), `${r.status}`);
    r = await get(`/admin/users/${outsider.id}`, empCookie);
    check("platform: a regular member still gets 404 on admin pages", r.status === 404 || (r.status === 200 && !r.text.includes(outsiderEmail)), `${r.status}`);

    // Suspension is enforced in the database for members.
    await admin.from("organizations").update({ suspended_at: new Date().toISOString(), suspended_reason: `qa ${run}` }).eq("id", org.id);
    const seen = await outsider.client.from("organizations").select("id").eq("id", org.id);
    check("suspend: member can no longer read the org", (seen.data ?? []).length === 0);
    const rolesSeen = await outsider.client.from("roles").select("id").eq("organization_id", org.id);
    check("suspend: member can no longer read org data", (rolesSeen.data ?? []).length === 0);
    const ownerOrgs = await owner.client.rpc("my_organizations");
    check("suspend: org leaves the owner's switcher", !(ownerOrgs.data ?? []).some((o) => o.organization_id === org.id));
    await admin.from("organizations").update({ suspended_at: null, suspended_reason: null }).eq("id", org.id);
    const back = await outsider.client.from("organizations").select("id").eq("id", org.id);
    check("suspend: reactivation restores access", (back.data ?? []).length === 1);
  }
} catch (e) {
  check("script error", false, e.stack ?? String(e));
} finally {
  // ── Cleanup ──────────────────────────────────────────────────────────────
  for (const id of created.orgs) {
    await admin.from("email_logs").delete().eq("organization_id", id);
    const { error } = await admin.from("organizations").delete().eq("id", id);
    if (error) console.log(`cleanup: org ${id}: ${error.message}`);
  }
  await admin.from("email_outbox").delete().like("idempotency_key", `qa:${run}%`);
  for (const id of created.users) {
    const { error } = await admin.auth.admin.deleteUser(id);
    if (error) console.log(`cleanup: user ${id}: ${error.message}`);
  }
  console.log(`\n${passed} passed, ${failed} failed`);
  process.exit(failed ? 1 : 0);
}
