// Grant or revoke TryGone OS platform admin from the command line. Use it to
// create the FIRST admin; after that, admins manage each other in /admin/users.
//
//   node scripts/grant-platform-admin.mjs person@trygone.com ["note"]
//   node scripts/grant-platform-admin.mjs person@trygone.com --revoke
//   node scripts/grant-platform-admin.mjs --list
//
// Reads NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SECRET_KEY from .env.local.
// The person must already have an account (signed up). Writes the audit log.
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
import path from "node:path";

const root = path.join(import.meta.dirname, "..");
const require = createRequire(path.join(root, "package.json"));
const { createClient } = require("@supabase/supabase-js");

const env = { ...process.env };
try {
  for (const line of readFileSync(path.join(root, ".env.local"), "utf8").split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z_]+)\s*=\s*(.*)$/);
    if (!m || env[m[1]]) continue;
    const v = m[2].trim();
    env[m[1]] = v.startsWith('"') ? v.slice(1, v.indexOf('"', 1)) : v.replace(/\s+#.*$/, "").trim();
  }
} catch {}

const url = env.NEXT_PUBLIC_SUPABASE_URL;
const key = env.SUPABASE_SECRET_KEY ?? env.SUPABASE_SERVICE_ROLE_KEY;
if (!url || !key) {
  console.error("Missing NEXT_PUBLIC_SUPABASE_URL / SUPABASE_SECRET_KEY (set them or use .env.local).");
  process.exit(1);
}
const db = createClient(url, key, { auth: { persistSession: false } });
const args = process.argv.slice(2);

if (args[0] === "--list" || args.length === 0) {
  const { data, error } = await db.from("platform_admins").select("user_id, note, created_at");
  if (error) {
    console.error(error.message.includes("platform_admins") ? "Apply migration 20261113000100_platform_admin.sql first." : error.message);
    process.exit(1);
  }
  const ids = (data ?? []).map((a) => a.user_id);
  const { data: profiles } = ids.length ? await db.from("profiles").select("id, email").in("id", ids) : { data: [] };
  const email = new Map((profiles ?? []).map((p) => [p.id, p.email]));
  console.log(data?.length ? data.map((a) => `${email.get(a.user_id) ?? a.user_id}  (since ${a.created_at.slice(0, 10)}${a.note ? `, ${a.note}` : ""})`).join("\n") : "No platform admins yet.");
  process.exit(0);
}

const target = args[0].trim().toLowerCase();
const revoke = args.includes("--revoke");
const note = args.find((a, i) => i > 0 && !a.startsWith("--"));

const { data: profile } = await db.from("profiles").select("id, email").eq("email", target).maybeSingle();
if (!profile) {
  console.error(`No account uses ${target}. They need to sign up first.`);
  process.exit(1);
}

if (revoke) {
  const { count } = await db.from("platform_admins").select("user_id", { count: "exact", head: true });
  if ((count ?? 0) <= 1) {
    console.error("Refusing: there must always be at least one platform admin.");
    process.exit(1);
  }
  const { error } = await db.from("platform_admins").delete().eq("user_id", profile.id);
  if (error) throw error;
} else {
  const { error } = await db.from("platform_admins").upsert({ user_id: profile.id, note: note ?? "granted from CLI" }, { onConflict: "user_id" });
  if (error) {
    console.error(error.message.includes("platform_admins") ? "Apply migration 20261113000100_platform_admin.sql first." : error.message);
    process.exit(1);
  }
}

await db.from("platform_audit_log").insert({
  actor_email: "cli",
  action: revoke ? "platform_admin.revoke" : "platform_admin.grant",
  target_type: "platform_admin",
  target_id: profile.id,
  summary: `${revoke ? "Removed platform admin from" : "Made"} ${profile.email}${revoke ? "" : " a platform admin"} (command line)`,
  details: { note: note ?? null },
});

console.log(`${profile.email} ${revoke ? "is no longer" : "is now"} a platform admin.${revoke ? "" : " The link appears in their user menu within a minute; /admin works immediately."}`);
