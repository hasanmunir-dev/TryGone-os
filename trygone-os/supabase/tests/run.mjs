// RLS/RBAC test runner (PGlite, no Docker). See supabase/README.md.
// Usage: node supabase/tests/run.mjs supabase/migrations supabase/tests/<suite>.test.sql
import { PGlite } from "@electric-sql/pglite";
import { pgcrypto } from "@electric-sql/pglite/contrib/pgcrypto";
import { pg_trgm } from "@electric-sql/pglite/contrib/pg_trgm";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";

const [dir, ...tests] = process.argv.slice(2);
const db = new PGlite({ extensions: { pgcrypto, pg_trgm } });
await db.exec(readFileSync(new URL("./supabase-stub.sql", import.meta.url), "utf8"));

for (const f of readdirSync(dir).filter((f) => f.endsWith(".sql")).sort()) {
  try {
    await db.exec(readFileSync(join(dir, f), "utf8"));
    console.log("ok   ", f);
  } catch (e) {
    console.error("FAIL ", f, "\n  ", e.message, e.position ? `(pos ${e.position})` : "", e.where ?? "");
    if (e.position) {
      const src = readFileSync(join(dir, f), "utf8");
      const line = src.slice(0, Number(e.position)).split("\n").length;
      console.error("   at line", line, ":", src.split("\n")[line - 1]);
    }
    process.exit(1);
  }
}

for (const t of tests) {
  const src = readFileSync(t, "utf8");
  // Tests are separated by lines starting with "-- TEST:"; each runs in its own transaction.
  const blocks = src.split(/^-- TEST: /m).filter((b) => b.trim());
  let pass = 0, fail = 0;
  for (const b of blocks) {
    const name = b.split("\n")[0].trim();
    const expectError = /^-- EXPECT ERROR: (.*)$/m.exec(b)?.[1];
    try {
      await db.exec("begin;\n" + b.split("\n").slice(1).join("\n") + "\nrollback;");
      if (expectError) { fail++; console.error("FAIL  (no error)", name); await db.exec("rollback;").catch(() => {}); }
      else { pass++; console.log("pass ", name); }
    } catch (e) {
      await db.exec("rollback;").catch(() => {});
      if (expectError && e.message.toLowerCase().includes(expectError.toLowerCase())) { pass++; console.log("pass ", name, "→", e.message); }
      else { fail++; console.error("FAIL ", name, "→", e.message, e.where ?? ""); }
    }
  }
  console.log(`\n${t}: ${pass} passed, ${fail} failed`);
  if (fail) process.exitCode = 1;
}
