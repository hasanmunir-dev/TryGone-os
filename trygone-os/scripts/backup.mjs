// Export every table, the user accounts and the stored files to a local folder.
// Read-only on the live project. The output holds personal data: keep it private.
//
//   node scripts/backup.mjs [outDir]      (reads .env.local)
//
// Default outDir: ../backups/<timestamp> (git-ignored). Passwords and sign-in
// secrets cannot be exported through the API; use Supabase's own backups to
// restore accounts exactly.
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { createClient } from "@supabase/supabase-js";
import { appTables, connect } from "./lib/project.mjs";

const { env, root } = connect();
const db = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.SUPABASE_SECRET_KEY, { auth: { persistSession: false } });

const backups = path.join(root, "..", "backups");
const outDir = path.resolve(process.argv[2] ?? path.join(backups, new Date().toISOString().replace(/[:.]/g, "-")));
mkdirSync(outDir, { recursive: true });
// Never let a backup be committed.
if (!existsSync(path.join(backups, ".gitignore")) && existsSync(backups)) writeFileSync(path.join(backups, ".gitignore"), "*\n");

const summary = {};
const failures = [];

for (const table of appTables()) {
  const rows = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await db.from(table).select("*").range(from, from + 999);
    if (error) {
      failures.push(`${table}: ${error.message}`);
      break;
    }
    rows.push(...data);
    if (data.length < 1000) break;
  }
  summary[table] = rows.length;
  if (rows.length) writeFileSync(path.join(outDir, `${table}.json`), JSON.stringify(rows, null, 2));
}

const users = [];
for (let page = 1; ; page++) {
  const { data, error } = await db.auth.admin.listUsers({ page, perPage: 200 });
  if (error) {
    failures.push(`users: ${error.message}`);
    break;
  }
  users.push(...data.users);
  if (data.users.length < 200) break;
}
summary["auth.users"] = users.length;
writeFileSync(path.join(outDir, "auth.users.json"), JSON.stringify(users, null, 2));

async function download(bucket, folder = "") {
  const { data, error } = await db.storage.from(bucket).list(folder, { limit: 1000 });
  if (error) return failures.push(`${bucket}/${folder}: ${error.message}`);
  for (const item of data) {
    const key = folder ? `${folder}/${item.name}` : item.name;
    if (item.id === null) {
      await download(bucket, key);
      continue;
    }
    const file = await db.storage.from(bucket).download(key);
    if (file.error) {
      failures.push(`${bucket}/${key}: ${file.error.message}`);
      continue;
    }
    const target = path.join(outDir, "files", bucket, key);
    mkdirSync(path.dirname(target), { recursive: true });
    writeFileSync(target, Buffer.from(await file.data.arrayBuffer()));
    summary[`files:${bucket}`] = (summary[`files:${bucket}`] ?? 0) + 1;
  }
}
const buckets = await db.storage.listBuckets();
for (const bucket of buckets.data ?? []) await download(bucket.id);

writeFileSync(path.join(outDir, "summary.json"), JSON.stringify({ takenAt: new Date().toISOString(), summary, failures }, null, 2));
for (const [name, count] of Object.entries(summary)) if (count) console.log(`${String(count).padStart(6)}  ${name}`);
console.log(`\nBackup written to ${outDir}`);
if (failures.length) {
  console.error(`\n${failures.length} item(s) failed:\n${failures.join("\n")}`);
  process.exitCode = 1;
}
