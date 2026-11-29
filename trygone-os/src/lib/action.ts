import "server-only";
import { unstable_rethrow } from "next/navigation";
import { z } from "zod";
import { PermissionError } from "@/lib/auth/dal";
import type { ActionResult } from "@/lib/action-result";

/** An error whose message is safe to show to the user. */
export class ActionError extends Error {}

type DbError = { code?: string; message: string };

/** Turn a Supabase error into a message the user can act on. */
export function dbError(error: DbError, duplicate = "That already exists."): ActionError {
  if (error.code === "23505" && !/already/i.test(error.message)) return new ActionError(duplicate);
  if (/row-level security|permission denied/i.test(error.message)) {
    console.warn("[action] refused by the database", error.code, error.message);
    return new ActionError("You don't have permission to do that.");
  }
  // Messages raised by our database functions are written for people.
  if (["42501", "22023", "23505", "P0002", "P0429"].includes(error.code ?? "")) return new ActionError(error.message);
  console.error("[action] database error", error.code, error.message);
  return new ActionError("Something went wrong. Try again.");
}

/** Run a Server Action body and report failures as data instead of throwing. */
export async function runAction<T = undefined>(fn: () => Promise<ActionResult<T>>): Promise<ActionResult<T>> {
  try {
    return await fn();
  } catch (e) {
    unstable_rethrow(e); // redirect() and notFound()
    if (e instanceof ActionError) return { ok: false, error: e.message };
    if (e instanceof PermissionError) return { ok: false, error: "You don't have permission to do that." };
    if (e instanceof z.ZodError) return { ok: false, error: e.issues[0]?.message ?? "Check the form and try again." };
    console.error("[action]", e);
    return { ok: false, error: "Something went wrong. Try again." };
  }
}
