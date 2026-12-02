import "server-only";
import { isListingKind, KIND_CONFIG } from "@/features/opportunities/kinds";

/** What the API says about how to apply, so a website can build the form from it. */
export function applicationFormFor(kind: string) {
  if (!isListingKind(kind)) return undefined;
  const config = KIND_CONFIG[kind];
  return {
    noun: config.noun,
    resume: config.resume,
    fields: config.application.map((f) => ({
      key: f.key,
      label: f.label,
      type: f.type,
      required: Boolean(f.required),
      ...(f.hint ? { hint: f.hint } : {}),
      ...(f.placeholder ? { placeholder: f.placeholder } : {}),
      ...(f.options ? { options: f.options } : {}),
      ...(f.min !== undefined ? { min: f.min } : {}),
      ...(f.max !== undefined ? { max: f.max } : {}),
    })),
  };
}

/** A listing from the database, with its application form attached. */
export function withForm(listing: unknown) {
  const row = listing as { kind?: string } & Record<string, unknown>;
  return { ...row, application: applicationFormFor(String(row.kind)) };
}
