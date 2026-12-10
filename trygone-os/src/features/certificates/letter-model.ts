// A letter built from blocks: headings, text, tables, signatures and so on, each
// of which can be changed, moved or left out. Shared by the browser and the
// server.
//
// An organization's own block letter is kept in the template's html column, as a
// small file carrying the blocks as JSON.

import { z } from "zod";
import { isAutomatic, labelFor, MAX_TEMPLATE_BYTES, placeholders, type TemplateVariable } from "./template-model";

const short = z.string().max(300);
const key = z.string().regex(/^[a-z][a-z0-9_]{0,39}$/);

const base = {
  id: z.string().min(1).max(60),
  shown: z.boolean(),
  /** Shown only when this value is filled in. */
  when: key.optional(),
};

const block = z.discriminatedUnion("type", [
  /** Level 1 is the letter's title, level 2 starts a section. */
  z.object({ ...base, type: z.literal("heading"), level: z.union([z.literal(1), z.literal(2)]), text: short }),
  z.object({ ...base, type: z.literal("text"), text: z.string().max(10000) }),
  z.object({
    ...base,
    type: z.literal("table"),
    /** The first row names the columns, and is repeated on each page. */
    header: z.boolean(),
    /** Leave out rows whose values are all empty. */
    hideEmpty: z.boolean(),
    rows: z.array(z.array(z.string().max(1000)).min(1).max(6)).max(60),
  }),
  z.object({ ...base, type: z.literal("reference"), left: short, right: short }),
  z.object({
    ...base,
    type: z.literal("signatures"),
    columns: z.array(z.object({ image: z.union([z.literal(""), key]), name: short, caption: short })).min(1).max(3),
  }),
  z.object({ ...base, type: z.literal("divider") }),
  z.object({ ...base, type: z.literal("space") }),
  z.object({ ...base, type: z.literal("pagebreak") }),
]);

const field = z.object({
  label: z.string().max(60).optional(),
  default: z.string().max(1500).optional(),
  required: z.boolean().optional(),
  long: z.boolean().optional(),
});

const letter = z.object({
  version: z.literal(1),
  theme: z.enum(["trygone", "plain"]),
  /** Beside the logo, on every page. One line each. */
  contact: z.string().max(600),
  /** At the foot of the last page. */
  footer: z.object({ left: short, right: short }),
  fields: z.record(key, field),
  blocks: z.array(block).max(120),
});

export type LetterDocument = z.infer<typeof letter>;
export type Block = LetterDocument["blocks"][number];
export type BlockType = Block["type"];
export type FieldSettings = z.infer<typeof field>;
export type Theme = LetterDocument["theme"];

export const BLOCK_NAMES: Record<BlockType, string> = {
  heading: "Heading",
  text: "Text",
  table: "Table",
  reference: "Date and reference",
  signatures: "Signatures",
  divider: "Line",
  space: "Space",
  pagebreak: "New page",
};

export function newBlock(type: BlockType, id: string): Block {
  const common = { id, shown: true };
  switch (type) {
    case "heading":
      return { ...common, type, level: 2, text: "New section" };
    case "text":
      return { ...common, type, text: "" };
    case "table":
      return {
        ...common,
        type,
        header: false,
        hideEmpty: false,
        rows: [
          ["", ""],
          ["", ""],
        ],
      };
    case "reference":
      return { ...common, type, left: "Date: **{{date}}**", right: "Reference: **{{document_id}}**" };
    case "signatures":
      return { ...common, type, columns: [{ image: "signature", name: "{{signatory_name}}", caption: "{{signatory_title}}" }] };
    default:
      return { ...common, type };
  }
}

/**
 * The blocks that appear. A hidden heading also hides what is under it, up to the
 * next heading of its level or higher, a signature block or a new page.
 */
export function visibleBlocks(blocks: Block[]) {
  const hidden = new Set<string>();
  let under = 0; // the level of the hidden heading above, if any
  for (const b of blocks) {
    if (under && (b.type === "signatures" || b.type === "pagebreak" || (b.type === "heading" && b.level <= under))) {
      under = 0;
    }
    if (!b.shown && b.type === "heading") under ||= b.level;
    if (!b.shown || under) hidden.add(b.id);
  }
  return { shown: blocks.filter((b) => !hidden.has(b.id)), hidden };
}

/** Every piece of text in a block. */
function textsOf(b: Block): string[] {
  switch (b.type) {
    case "heading":
    case "text":
      return [b.text];
    case "table":
      return b.rows.flat();
    case "reference":
      return [b.left, b.right];
    case "signatures":
      return b.columns.flatMap((c) => [c.name, c.caption]);
    default:
      return [];
  }
}

/** The values the letter asks for. Parts that are left out ask for nothing. */
export function letterVariables(doc: LetterDocument): TemplateVariable[] {
  const found = new Set<string>();
  const images = new Set<string>();
  const collect = (text: string) => placeholders(text).forEach((k) => found.add(k));
  [doc.contact, doc.footer.left, doc.footer.right].forEach(collect);
  for (const b of visibleBlocks(doc.blocks).shown) {
    if (b.when) found.add(b.when);
    textsOf(b).forEach(collect);
    if (b.type === "signatures") b.columns.forEach((c) => c.image && images.add(c.image));
  }
  // A default may itself use values.
  for (const k of [...found]) collect(doc.fields[k]?.default ?? "");

  const listed = Object.keys(doc.fields);
  const order = (k: string) => (listed.includes(k) ? listed.indexOf(k) : listed.length);
  const text = [...found]
    .filter((k) => !isAutomatic(k) && !images.has(k))
    .sort((a, b) => order(a) - order(b))
    .map((k): TemplateVariable => {
      const f = doc.fields[k] ?? {};
      return {
        key: k,
        label: f.label || labelFor(k),
        type: f.long ? "long_text" : "text",
        default: f.default ?? "",
        required: f.required ?? false,
      };
    });
  const pictures = [...images].map(
    (k): TemplateVariable => ({ key: k, label: doc.fields[k]?.label || labelFor(k), type: "image", default: "", required: false }),
  );
  return [...text, ...pictures];
}

// The stored file -----------------------------------------------------------

const SCRIPT = /<script type="application\/json" id="trygone-letter">([\s\S]*?)<\/script>/;

export function readLetter(html: string): LetterDocument | null {
  const json = SCRIPT.exec(html)?.[1];
  if (!json) return null;
  try {
    const parsed = letter.safeParse(JSON.parse(json));
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

/** Returns an error instead when the letter can't be saved. */
export function writeLetter(doc: LetterDocument): { html: string } | { error: string } {
  const parsed = letter.safeParse(doc);
  if (!parsed.success) return { error: "Part of the letter is too long. Shorten it, or split it into more blocks." };
  // "<" is escaped so no text can end the script early. The database requires
  // the two names in the comment.
  const json = JSON.stringify(parsed.data).replace(/</g, "\\u003c");
  const html = `<!doctype html>
<!-- A letter built in TryGone OS: {{recipient_name}} {{document_id}} -->
<script type="application/json" id="trygone-letter">${json}</script>
`;
  return new Blob([html]).size > MAX_TEMPLATE_BYTES ? { error: "The letter is too long to save." } : { html };
}
