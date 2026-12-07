// What a certificate or letter template is. Shared by the browser and the server.

import { z } from "zod";

// Sizes are CSS pixels (96 per inch); exports are 300 per inch.
export const PAGE_SIZES = {
  "a4-landscape": { label: "A4 landscape", width: 1123, height: 794, exportWidth: 3508, exportHeight: 2480 },
  "a4-portrait": { label: "A4 portrait", width: 794, height: 1123, exportWidth: 2480, exportHeight: 3508 },
  "letter-landscape": { label: "US Letter landscape", width: 1056, height: 816, exportWidth: 3300, exportHeight: 2550 },
  "letter-portrait": { label: "US Letter portrait", width: 816, height: 1056, exportWidth: 2550, exportHeight: 3300 },
} as const;

export type PageSize = keyof typeof PAGE_SIZES;

export const isPageSize = (value: string): value is PageSize => Object.hasOwn(PAGE_SIZES, value);
export const pageSizeOr = (value: string | null | undefined): PageSize =>
  value && isPageSize(value) ? value : "a4-landscape";

/** A picture-heavy design is issued smaller rather than exceed the upload limit. */
export const EXPORT_SCALES = [1, 0.75, 0.5] as const;
export const MAX_PNG_BYTES = 4 * 1024 * 1024; // Vercel accepts up to 4.5 MB

export function exportDimensions(size: PageSize, scale: number) {
  const page = PAGE_SIZES[size];
  return { width: Math.round(page.exportWidth * scale), height: Math.round(page.exportHeight * scale) };
}

export function isExportSize(size: PageSize, width: number, height: number) {
  return EXPORT_SCALES.some((scale) => {
    const d = exportDimensions(size, scale);
    return d.width === width && d.height === height;
  });
}

export const MAX_TEMPLATE_BYTES = 3 * 1024 * 1024; // matches the database
export const MAX_VARIABLES = 40;
export const MAX_LENGTH = { text: 200, long_text: 1500 } as const;

/** Filled in by the app: organizations don't configure these. */
export const AUTOMATIC_VARIABLES = ["recipient_name", "certificate_id", "document_id", "member_id", "organization_logo"] as const;

export const isAutomatic = (key: string) => (AUTOMATIC_VARIABLES as readonly string[]).includes(key);

const variable = z.object({
  key: z.string().regex(/^[a-z][a-z0-9_]{0,39}$/),
  label: z.string().trim().min(1, "Every variable needs a label.").max(60),
  type: z.enum(["text", "long_text", "image"]),
  default: z.string().max(MAX_LENGTH.long_text),
  required: z.boolean(),
  /** "wording": the fixed text of a document, folded away until someone wants to change it. */
  group: z.enum(["wording"]).optional(),
});

export const variableList = z.array(variable).max(MAX_VARIABLES, `Use at most ${MAX_VARIABLES} variables.`);
export type TemplateVariable = z.infer<typeof variable>;
export type VariableType = TemplateVariable["type"];

export function parseVariables(value: unknown): TemplateVariable[] {
  const parsed = variableList.safeParse(value);
  return parsed.success ? parsed.data : [];
}

/** {{ name }}: letters, digits and underscores. Case doesn't matter. */
export const PLACEHOLDER = /\{\{\s*([A-Za-z][A-Za-z0-9_]{0,39})\s*\}\}/g;

export function placeholders(text: string) {
  return [...new Set([...text.matchAll(PLACEHOLDER)].map((m) => m[1].toLowerCase()))];
}

export function labelFor(key: string) {
  const words = key.replace(/_/g, " ").trim();
  return words.charAt(0).toUpperCase() + words.slice(1);
}

export function suggestVariable(key: string, isImage: boolean): TemplateVariable {
  const type = isImage ? "image" : /message|description|statement|note|body|text/.test(key) ? "long_text" : "text";
  return {
    key,
    label: labelFor(key),
    type,
    default: "",
    required: key === "date" || key === "program_name",
  };
}
