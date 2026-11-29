// Compare the live database with supabase/migrations: missing or different
// policies, functions and triggers. Read-only.
//
//   node scripts/check-schema.mjs        (reads .env.local)
//
// Needs migration 20261129000300. A policy reported as "different" can also be
// a Postgres version writing the same rule another way: compare before fixing.
import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { PGlite } from "@electric-sql/pglite";
import { pgcrypto } from "@electric-sql/pglite/contrib/pgcrypto";
import { pg_trgm } from "@electric-sql/pglite/contrib/pg_trgm";
import { createClient } from "@supabase/supabase-js";

const root = path.join(import.meta.dirname, "..");
const env = Object.fromEntries(
  readFileSync(path.join(root, ".env.local"), "utf8")
    .split(/\r?\n/)
    .map((l) => l.match(/^\s*([A-Z_]+)\s*=\s*(.*)$/))
    .filter(Boolean)
    .map((m) => [m[1], m[2].trim().replace(/\s+#.*$/, "").replace(/^"|"$/g, "")]),
);

const local = new PGlite({ extensions: { pgcrypto, pg_trgm } });
await local.exec(readFileSync(path.join(root, "supabase/tests/supabase-stub.sql"), "utf8"));
const migrations = path.join(root, "supabase/migrations");
for (const file of readdirSync(migrations).filter((f) => f.endsWith(".sql")).sort()) {
  await local.exec(readFileSync(path.join(migrations, file), "utf8"));
}
const expected = (await local.query("select * from public.schema_fingerprint()")).rows;

const db = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.SUPABASE_SECRET_KEY, { auth: { persistSession: false } });
const actual = [];
for (let from = 0; ; from += 1000) {
  const { data, error } = await db.rpc("schema_fingerprint").range(from, from + 999);
  if (error) {
    throw new Error(`Could not read the live schema: ${error.message}. Apply 20261129000300 first.`);
  }
  actual.push(...data);
  if (data.length < 1000) break;
}

const key = (r) => `${r.kind} ${r.name}`;
const live = new Map(actual.map((r) => [key(r), r.hash]));
const wanted = new Map(expected.map((r) => [key(r), r.hash]));
const report = [
  ["Missing in the live database", [...wanted.keys()].filter((k) => !live.has(k))],
  ["Different from the migration files", [...wanted.keys()].filter((k) => live.has(k) && live.get(k) !== wanted.get(k))],
  ["Only in the live database", [...live.keys()].filter((k) => !wanted.has(k))],
];
let problems = 0;
for (const [title, items] of report) {
  if (!items.length) continue;
  problems += items.length;
  console.log(`\n${title} (${items.length}):`);
  for (const item of items.sort()) console.log(`  ${item}`);
}
console.log(problems ? `\n${problems} difference(s).` : "The live database matches the migration files.");
process.exitCode = problems ? 1 : 0;
await local.close();
