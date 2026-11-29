// Run every database test suite (local, in-memory Postgres; touches nothing live).
import { spawnSync } from "node:child_process";
import { readdirSync } from "node:fs";
import path from "node:path";

const root = path.join(import.meta.dirname, "..");
const tests = path.join(root, "supabase", "tests");
let failed = 0;

for (const file of readdirSync(tests).filter((f) => f.endsWith(".test.sql")).sort()) {
  // Each suite has its own fixtures, so each runs in its own process.
  const result = spawnSync(
    process.execPath,
    [path.join(tests, "run.mjs"), path.join(root, "supabase", "migrations"), path.join(tests, file)],
    { encoding: "utf8" },
  );
  const output = `${result.stdout}${result.stderr}`;
  const summary = output.split("\n").filter((l) => /passed, \d+ failed/.test(l)).at(-1);
  console.log(summary ? summary.replace(/^.*[\\/]/, "") : `${file}: did not finish`);
  if (result.status !== 0) {
    failed++;
    console.log(output.split("\n").filter((l) => l.startsWith("FAIL") || l.includes("at line")).join("\n"));
  }
}
process.exitCode = failed ? 1 : 0;
