// Shared by the maintenance scripts: settings from .env.local and the list of
// tables the migrations create.
import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";

const root = path.join(import.meta.dirname, "..", "..");

export function connect() {
  const env = Object.fromEntries(
    readFileSync(path.join(root, ".env.local"), "utf8")
      .split(/\r?\n/)
      .map((l) => l.match(/^\s*([A-Z_]+)\s*=\s*(.*)$/))
      .filter(Boolean)
      .map((m) => {
        const v = m[2].trim();
        return [m[1], v.startsWith('"') ? v.slice(1, v.indexOf('"', 1)) : v.replace(/\s+#.*$/, "").trim()];
      }),
  );
  return { env, root };
}

export function appTables() {
  const dir = path.join(root, "supabase", "migrations");
  const names = new Set();
  for (const file of readdirSync(dir).filter((f) => f.endsWith(".sql"))) {
    const sql = readFileSync(path.join(dir, file), "utf8");
    for (const m of sql.matchAll(/^create table (?:if not exists )?public\.([a-z_0-9]+)/gm)) names.add(m[1]);
  }
  return [...names].sort();
}
