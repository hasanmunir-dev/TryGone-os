import { z } from "zod";

// Same rule as the organizations.slug CHECK constraint (migration 0200).
export const SLUG_PATTERN = /^[a-z0-9](?:[a-z0-9-]{0,46}[a-z0-9])?$/;

const RESERVED = new Set([
  "api", "app", "admin", "auth", "login", "signup", "account", "onboarding", "invitations",
  "settings", "new", "o", "www", "help", "support", "status", "trygone",
]);

export const slugSchema = z
  .string()
  .trim()
  .min(2, "Use at least 2 characters")
  .max(48, "Use at most 48 characters")
  .regex(SLUG_PATTERN, "Use lowercase letters, numbers and hyphens (not at the start or end)")
  .refine((s) => !RESERVED.has(s), "That address is reserved");

export function slugify(name: string): string {
  return name
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 48)
    .replace(/-+$/g, "");
}
