// Do the database safeguards hold on a real Supabase project? Each attempt
// below must be refused. Uses throwaway users and one organization, then
// deletes them.   E2E_ALLOW_WRITES=1 pnpm test:safeguards
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
import { randomBytes } from "node:crypto";
import path from "node:path";

// These tests WRITE to the Supabase project in .env.local (and clean up).
// Use a separate test project. To run anyway: set E2E_ALLOW_WRITES=1.
if (process.env.E2E_ALLOW_WRITES !== "1") {
  console.error("Refusing to run: this writes to the Supabase project in .env.local.\nSet E2E_ALLOW_WRITES=1 to continue.");
  process.exit(1);
}

const dir = path.join(import.meta.dirname, "..", "..");
const require = createRequire(path.join(dir, "package.json"));
const { createClient } = require("@supabase/supabase-js");
const env = Object.fromEntries(
  readFileSync(path.join(dir, ".env.local"), "utf8")
    .split(/\r?\n/)
    .map((l) => l.match(/^\s*([A-Z_]+)\s*=\s*(.*)$/))
    .filter(Boolean)
    .map((m) => [m[1], m[2].trim().replace(/\s+#.*$/, "").replace(/^"|"$/g, "")]),
);
const options = { auth: { persistSession: false, autoRefreshToken: false } };
const admin = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.SUPABASE_SECRET_KEY, options);
const run = randomBytes(3).toString("hex");
const password = `T3st-${randomBytes(9).toString("base64url")}`;
const users = [];
let orgId;
let failed = 0;
const check = (name, ok, detail = "") => {
  if (!ok) failed++;
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? `  — ${detail}` : ""}`);
};

async function person(who) {
  const email = `delivered+tge2e-${run}-${who}@resend.dev`;
  const { data, error } = await admin.auth.admin.createUser({ email, password, email_confirm: true });
  if (error) throw new Error(error.message);
  users.push(data.user.id);
  const client = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY, options);
  await client.auth.signInWithPassword({ email, password });
  return { id: data.user.id, email, client };
}

async function join(user, roleKey) {
  const m = await admin.from("organization_memberships").insert({ organization_id: orgId, user_id: user.id }).select("id").single();
  const r = await admin.from("roles").select("id").eq("organization_id", orgId).eq("key", roleKey).single();
  await admin.from("membership_roles").insert({ membership_id: m.data.id, role_id: r.data.id, organization_id: orgId });
  return m.data.id;
}

try {
  const owner = await person("owner");
  const boss = await person("boss");
  const staff = await person("staff");
  const customer = await person("customer");
  let refused = await staff.client.rpc("create_organization", { p_name: "Not allowed", p_slug: `tge2e-${run}-x` });
  check("only super admins create organizations", Boolean(refused.error), refused.error?.message);
  await admin.from("platform_admins").insert({ user_id: owner.id, note: `e2e ${run}` });
  const org = await owner.client.rpc("create_organization", { p_name: `Guards ${run}`, p_slug: `tge2e-${run}` });
  await admin.from("platform_admins").delete().eq("user_id", owner.id);
  if (org.error) throw new Error(org.error.message);
  orgId = org.data.id;
  const bossMembership = await join(boss, "admin");
  await join(staff, "employee");
  await join(customer, "client");
  const role = async (key) => (await admin.from("roles").select("id").eq("organization_id", orgId).eq("key", key).single()).data.id;
  const ownerRole = await role("owner");
  const adminRole = await role("admin");

  let r = await boss.client.from("membership_roles").insert({ membership_id: bossMembership, role_id: ownerRole, organization_id: orgId });
  check("an administrator cannot make themselves Owner", Boolean(r.error), r.error?.message);
  r = await boss.client.from("role_permissions").delete().eq("role_id", adminRole).eq("permission_key", "finance.view").select("permission_key");
  check("the Administrator role cannot be weakened", Boolean(r.error), r.error?.message);
  r = await owner.client.from("organizations").update({ suspended_at: new Date().toISOString() }).eq("id", orgId).select("id");
  check("members cannot suspend an organization", Boolean(r.error), r.error?.message);
  r = await owner.client.from("roles").update({ grants_all: true }).eq("id", adminRole).select("id");
  check("role flags cannot be changed", Boolean(r.error), r.error?.message);
  const ownerMembership = (await admin.from("organization_memberships").select("id").eq("organization_id", orgId).eq("user_id", owner.id).single()).data.id;
  r = await owner.client.from("membership_roles").delete().eq("membership_id", ownerMembership).eq("role_id", ownerRole).select("role_id");
  check("the last Owner cannot be removed", Boolean(r.error), r.error?.message);

  const types = await staff.client.from("leave_types").select("id").eq("code", "annual").eq("organization_id", orgId).single();
  const monday = new Date(Date.now() + 14 * 86400000);
  monday.setUTCDate(monday.getUTCDate() - ((monday.getUTCDay() + 6) % 7));
  const day = monday.toISOString().slice(0, 10);
  r = await staff.client
    .from("leave_requests")
    .insert({ organization_id: orgId, user_id: staff.id, leave_type_id: types.data.id, starts_on: day, ends_on: day, days: 99, status: "approved" })
    .select("status, days")
    .single();
  check("leave cannot be self-approved or its days forged", r.data?.status === "pending" && Number(r.data?.days) === 1, JSON.stringify(r.data ?? r.error?.message));

  r = await staff.client
    .from("attendance")
    .insert({ organization_id: orgId, user_id: staff.id, check_in_at: "2020-01-01T00:00:00Z" })
    .select("check_in_at")
    .single();
  check("check-in time comes from the server", Boolean(r.data) && !r.data.check_in_at.startsWith("2020"), r.data?.check_in_at ?? r.error?.message);

  await owner.client.from("projects").insert({ organization_id: orgId, key: "GRD", name: "Guards", visibility: "private" });
  const project = (await admin.from("projects").select("id").eq("organization_id", orgId).single()).data.id;
  await owner.client.from("project_members").insert({ project_id: project, organization_id: orgId, user_id: customer.id, role: "member" });
  await owner.client.from("project_members").insert({ project_id: project, organization_id: orgId, user_id: staff.id, role: "member" });
  r = await owner.client.from("project_members").update({ role: "lead" }).eq("project_id", project).eq("user_id", customer.id).select("role");
  check("a client cannot lead a project", Boolean(r.error), r.error?.message);
  r = await owner.client.rpc("get_or_create_direct_conversation", { p_organization_id: orgId, p_other_user_id: customer.id });
  check("clients get no direct messages", Boolean(r.error), r.error?.message);

  const status = (await admin.from("task_statuses").select("id").eq("project_id", project).eq("is_default", true).single()).data.id;
  const task = await owner.client
    .from("tasks")
    .insert({ project_id: project, organization_id: orgId, status_id: status, number: 0, title: "work" })
    .select("id")
    .single();
  await owner.client.from("task_assignees").insert({ task_id: task.data.id, project_id: project, organization_id: orgId, user_id: staff.id });
  const leak = {
    assignees: (await customer.client.from("task_assignees").select("user_id")).data?.length,
    activity: (await customer.client.from("task_activity").select("id")).data?.length,
    profiles: (await customer.client.from("profiles").select("id")).data?.length,
    people: (await customer.client.rpc("project_people", { p_project_id: project })).data?.length,
    memberships: (await customer.client.from("organization_memberships").select("id")).data?.length,
  };
  check(
    "a client reads no staff (assignees, activity, profiles, people)",
    leak.assignees === 0 && leak.activity === 0 && leak.profiles === 1 && leak.people === 1 && leak.memberships === 1,
    JSON.stringify(leak),
  );
  r = await customer.client.from("tasks").select("title");
  check("a client still sees the work", r.data?.length === 1, r.error?.message);

  await owner.client.from("task_comments").insert({
    task_id: task.data.id, project_id: project, organization_id: orgId, author_id: owner.id, body: "internal", is_internal: true,
  });
  r = await customer.client.from("task_comments").select("id");
  check("a client cannot read internal comments", r.data?.length === 0, r.error?.message);
  r = await customer.client.from("conversations").select("is_internal");
  check("a client cannot see the team thread", r.data?.length === 1 && r.data[0].is_internal === false, JSON.stringify(r.data ?? r.error?.message));
  r = await customer.client.from("app_errors").select("id");
  check("users cannot read the error log", Boolean(r.error), r.error?.message);

  r = await customer.client.from("notifications").update({ title: "forged" }).eq("user_id", customer.id);
  const note = await staff.client.from("notifications").update({ title: "forged" }).eq("user_id", staff.id).select("id");
  check("notification text cannot be rewritten", Boolean(note.error) || note.data.length === 0, note.error?.message ?? "no rows");
  r = await staff.client.from("platform_admins").insert({ user_id: staff.id });
  check("nobody can make themselves super admin", Boolean(r.error), r.error?.message);
} catch (e) {
  check("script error", false, e.message);
} finally {
  if (orgId) console.log("cleanup organization:", (await admin.from("organizations").delete().eq("id", orgId)).error?.message ?? "ok");
  await admin.from("email_outbox").delete().like("to_email", `delivered+tge2e-${run}%`);
  for (const id of users) {
    const { error } = await admin.auth.admin.deleteUser(id);
    if (error) console.log("cleanup user:", error.message);
  }
  console.log(failed ? `\n${failed} safeguard(s) failed` : "\nall safeguards held");
  if (failed) process.exitCode = 1;
}
