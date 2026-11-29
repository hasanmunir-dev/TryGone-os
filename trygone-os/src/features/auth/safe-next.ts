/**
 * Only allow same-origin, app-relative redirect targets. Rejects absolute
 * URLs, protocol-relative `//evil.com`, and backslash tricks.
 */
export function safeNext(value: FormDataEntryValue | string | null | undefined, fallback = "/app"): string {
  const next = typeof value === "string" ? value.trim() : "";
  if (!next.startsWith("/") || next.startsWith("//") || next.includes("\\") || /[\r\n]/.test(next)) {
    return fallback;
  }
  return next;
}
