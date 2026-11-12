import "server-only";
import { z } from "zod";

const emailSchema = z.email();

/** Lower-case and trim; returns null for anything that isn't a plausible address. */
export function normalizeEmail(input: string | null | undefined): string | null {
  const value = (input ?? "").trim().toLowerCase();
  return emailSchema.safeParse(value).success ? value : null;
}

/** "Name <addr@x>" → "addr@x" (for logging the actual sending address). */
export function addressOf(from: string): string {
  const match = from.match(/<([^>]+)>/);
  return (match ? match[1] : from).trim().toLowerCase();
}
