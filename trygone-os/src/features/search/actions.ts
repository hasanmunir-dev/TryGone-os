"use server";

import { z } from "zod";
import { requirePermission } from "@/lib/auth/dal";
import { runAction } from "@/lib/action";
import type { ActionResult } from "@/lib/action-result";
import { createClient } from "@/lib/supabase/server";

// Search runs with the signed-in user's client, so results are exactly what
// that person may open: clients find their projects, tasks and messages only.

export type SearchHit = { kind: "Project" | "Task" | "Person" | "Message"; title: string; detail: string; href: string };

const PER_KIND = 6;
/** Treat % and _ as ordinary characters. */
const contains = (q: string) => `%${q.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;

export async function search(input: { orgSlug: string; query: string }): Promise<ActionResult<SearchHit[]>> {
  return runAction(async () => {
    const { orgSlug, query } = z.object({ orgSlug: z.string(), query: z.string().trim().min(2).max(100) }).parse(input);
    const org = await requirePermission(orgSlug, null);
    const supabase = await createClient();
    const base = `/o/${org.slug}`;
    const like = contains(query);
    const taskKey = /^([a-z][a-z0-9]{1,9})-(\d{1,9})$/i.exec(query);

    const tasks = () =>
      supabase
        .from("tasks")
        .select("number, title, projects!inner(key, name)")
        .eq("organization_id", org.id)
        .is("deleted_at", null)
        .limit(PER_KIND);

    const [projects, projectKeys, byTitle, byKey, messages, people] = await Promise.all([
      supabase.from("projects").select("key, name").eq("organization_id", org.id).is("deleted_at", null).ilike("name", like).limit(PER_KIND),
      supabase.from("projects").select("key, name").eq("organization_id", org.id).is("deleted_at", null).ilike("key", like).limit(PER_KIND),
      tasks().ilike("title", like).order("updated_at", { ascending: false }),
      taskKey
        ? tasks().eq("projects.key", taskKey[1].toUpperCase()).eq("number", Number(taskKey[2]))
        : Promise.resolve({ data: [] as never[] }),
      supabase
        .from("messages")
        .select("id, body, conversation_id, conversations!inner(is_project_thread, is_internal, projects(key, name))")
        .eq("organization_id", org.id)
        .is("deleted_at", null)
        .textSearch("search", query, { type: "websearch", config: "simple" })
        .order("created_at", { ascending: false })
        .limit(PER_KIND),
      org.isExternal
        ? Promise.resolve({ data: [] as { user_id: string }[] })
        : supabase.from("organization_memberships").select("user_id").eq("organization_id", org.id).eq("status", "active"),
    ]);

    const hits: SearchHit[] = [];
    const seen = new Set<string>();
    const add = (hit: SearchHit) => {
      if (seen.has(hit.href + hit.title)) return;
      seen.add(hit.href + hit.title);
      hits.push(hit);
    };

    for (const p of [...(projects.data ?? []), ...(projectKeys.data ?? [])]) {
      add({ kind: "Project", title: p.name, detail: p.key, href: `${base}/projects/${p.key}` });
    }
    for (const t of [...(byKey.data ?? []), ...(byTitle.data ?? [])]) {
      add({
        kind: "Task",
        title: t.title,
        detail: `${t.projects.key}-${t.number} · ${t.projects.name}`,
        href: `${base}/projects/${t.projects.key}/tasks/${t.number}`,
      });
    }

    const ids = (people.data ?? []).map((m) => m.user_id);
    if (ids.length) {
      const [byName, byEmail] = await Promise.all([
        supabase.from("profiles").select("id, full_name, email").in("id", ids).ilike("full_name", like).limit(PER_KIND),
        supabase.from("profiles").select("id, full_name, email").in("id", ids).ilike("email", like).limit(PER_KIND),
      ]);
      for (const p of [...(byName.data ?? []), ...(byEmail.data ?? [])]) {
        add({ kind: "Person", title: p.full_name ?? p.email, detail: p.email, href: `${base}/people` });
      }
    }

    for (const m of messages.data ?? []) {
      const c = m.conversations;
      const project = c.is_project_thread ? c.projects : null;
      add({
        kind: "Message",
        title: m.body.slice(0, 120),
        detail: project ? `${project.name}${c.is_internal ? " · team" : ""}` : "Conversation",
        href: project
          ? `${base}/projects/${project.key}/discussion?tab=${c.is_internal ? "team" : "client"}`
          : `${base}/messages/${m.conversation_id}`,
      });
    }

    return { ok: true, data: hits };
  });
}
