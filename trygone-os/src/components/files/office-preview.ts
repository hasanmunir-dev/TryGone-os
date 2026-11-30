// Reads Word, Excel and PowerPoint files (and ZIP listings) in the browser, so
// a preview never sends anyone's file to an outside viewer. It shows the text
// and tables, not the original layout.

export type PreviewBlock =
  | { type: "heading" | "paragraph" | "item"; text: string }
  | { type: "table"; rows: string[][] };
export type PreviewSection = { title?: string; blocks: PreviewBlock[] };
export type OfficePreview = { sections: PreviewSection[]; truncated: boolean };

const MAX_PART_BYTES = 20 * 1024 * 1024; // one file inside the archive, unpacked
const MAX_BLOCKS = 2000;
const MAX_ROWS = 500;
const MAX_COLUMNS = 40;
const MAX_SHEETS = 10;
const MAX_ENTRIES = 5000;

// ---------------------------------------------------------------------------
// ZIP
// ---------------------------------------------------------------------------
type Entry = { name: string; size: number; method: number; compressed: number; offset: number };

export function zipEntries(buffer: ArrayBuffer): Entry[] {
  const view = new DataView(buffer);
  // The directory's address is at the very end, after an optional comment.
  let end = -1;
  for (let i = buffer.byteLength - 22; i >= Math.max(0, buffer.byteLength - 22 - 65535); i--) {
    if (view.getUint32(i, true) === 0x06054b50) {
      end = i;
      break;
    }
  }
  if (end < 0) throw new Error("This file can't be read.");
  const count = Math.min(view.getUint16(end + 10, true), MAX_ENTRIES);
  let at = view.getUint32(end + 16, true);
  const names = new TextDecoder();
  const entries: Entry[] = [];
  for (let i = 0; i < count; i++) {
    if (at + 46 > buffer.byteLength || view.getUint32(at, true) !== 0x02014b50) throw new Error("This file can't be read.");
    const nameLength = view.getUint16(at + 28, true);
    entries.push({
      method: view.getUint16(at + 10, true),
      compressed: view.getUint32(at + 20, true),
      size: view.getUint32(at + 24, true),
      offset: view.getUint32(at + 42, true),
      name: names.decode(new Uint8Array(buffer, at + 46, nameLength)),
    });
    at += 46 + nameLength + view.getUint16(at + 30, true) + view.getUint16(at + 32, true);
  }
  return entries;
}

async function unpack(buffer: ArrayBuffer, entry: Entry): Promise<string> {
  const view = new DataView(buffer);
  const start = entry.offset + 30 + view.getUint16(entry.offset + 26, true) + view.getUint16(entry.offset + 28, true);
  const bytes = new Uint8Array(buffer, start, entry.compressed);
  if (entry.method === 0) return new TextDecoder().decode(bytes);
  if (entry.method !== 8) throw new Error("This file can't be read.");
  const reader = new Blob([bytes.slice()]).stream().pipeThrough(new DecompressionStream("deflate-raw")).getReader();
  const decoder = new TextDecoder();
  let text = "";
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    // The sizes written in the archive aren't trusted.
    if (total > MAX_PART_BYTES) {
      await reader.cancel();
      throw new Error("This file is too large to preview.");
    }
    text += decoder.decode(value, { stream: true });
  }
  return text + decoder.decode();
}

// ---------------------------------------------------------------------------
// XML
// ---------------------------------------------------------------------------
const parse = (xml: string) => new DOMParser().parseFromString(xml, "application/xml");
const all = (node: Element | Document, name: string) => Array.from(node.getElementsByTagNameNS("*", name));
const children = (node: Element, name: string) => Array.from(node.children).filter((c) => c.localName === name);
const attribute = (node: Element, name: string) =>
  Array.from(node.attributes).find((a) => a.localName === name || a.name === name)?.value;

// ---------------------------------------------------------------------------
// Word
// ---------------------------------------------------------------------------
function paragraphText(paragraph: Element) {
  let text = "";
  for (const node of all(paragraph, "*")) {
    if (node.localName === "t") text += node.textContent ?? "";
    else if (node.localName === "tab" && node.parentElement?.localName === "r") text += "\t";
    else if (node.localName === "br") text += "\n";
  }
  return text;
}

function readWord(xml: string): OfficePreview {
  const body = all(parse(xml), "body")[0];
  const blocks: PreviewBlock[] = [];
  let truncated = false;
  const walk = (node: Element) => {
    for (const child of Array.from(node.children)) {
      if (blocks.length >= MAX_BLOCKS) {
        truncated = true;
        return;
      }
      if (child.localName === "p") {
        const text = paragraphText(child);
        if (!text.trim()) continue;
        const style = all(child, "pStyle")[0];
        const heading = /^(heading|title)/i.test(style ? (attribute(style, "val") ?? "") : "");
        blocks.push({ type: heading ? "heading" : all(child, "numPr").length ? "item" : "paragraph", text });
      } else if (child.localName === "tbl") {
        const rows = children(child, "tr")
          .slice(0, MAX_ROWS)
          .map((row) => children(row, "tc").map((cell) => all(cell, "p").map(paragraphText).join("\n")));
        blocks.push({ type: "table", rows });
      } else if (child.localName === "sdt" || child.localName === "sdtContent") {
        walk(child);
      }
    }
  };
  if (body) walk(body);
  return { sections: [{ blocks }], truncated };
}

// ---------------------------------------------------------------------------
// Excel
// ---------------------------------------------------------------------------
/** "C7" → 2 */
function columnIndex(reference: string) {
  let index = 0;
  for (const letter of reference.replace(/\d+/g, "")) index = index * 26 + (letter.charCodeAt(0) - 64);
  return index - 1;
}

/** Which cell styles show their number as a date. */
function dateStyles(xml: string | undefined) {
  if (!xml) return new Set<number>();
  const document = parse(xml);
  const custom = new Set(
    all(document, "numFmt")
      // Quoted text and [colours] may contain letters that aren't date parts.
      .filter((f) => /[ymdh]/i.test((attribute(f, "formatCode") ?? "").replace(/"[^"]*"|\[[^\]]*\]/g, "")))
      .map((f) => Number(attribute(f, "numFmtId"))),
  );
  const styles = all(document, "cellXfs")[0];
  const found = new Set<number>();
  if (styles) {
    children(styles, "xf").forEach((xf, i) => {
      const id = Number(attribute(xf, "numFmtId"));
      if ((id >= 14 && id <= 22) || (id >= 45 && id <= 47) || custom.has(id)) found.add(i);
    });
  }
  return found;
}

/** Excel counts days from 30 December 1899. */
function excelDate(value: number) {
  const iso = new Date(Math.round((value - 25569) * 86_400_000)).toISOString();
  if (value < 1) return iso.slice(11, 16);
  return value % 1 ? `${iso.slice(0, 10)} ${iso.slice(11, 16)}` : iso.slice(0, 10);
}

/** Relationship id → path inside the archive. */
function relations(xml: string | undefined, folder: string) {
  const map = new Map<string, string>();
  if (!xml) return map;
  for (const relation of all(parse(xml), "Relationship")) {
    const target = attribute(relation, "Target") ?? "";
    map.set(attribute(relation, "Id") ?? "", target.startsWith("/") ? target.slice(1) : `${folder}/${target}`);
  }
  return map;
}

async function readSheet(read: (name: string) => Promise<string | undefined>): Promise<OfficePreview> {
  const workbook = await read("xl/workbook.xml");
  if (!workbook) throw new Error("This file can't be read.");
  const targets = relations(await read("xl/_rels/workbook.xml.rels"), "xl");
  const sharedXml = await read("xl/sharedStrings.xml");
  const shared = sharedXml
    ? all(parse(sharedXml), "si").map((item) =>
        all(item, "t")
          // Japanese reading hints sit beside the real text.
          .filter((t) => t.parentElement?.localName !== "rPh")
          .map((t) => t.textContent ?? "")
          .join(""),
      )
    : [];
  const dates = dateStyles(await read("xl/styles.xml"));

  const sheets = all(parse(workbook), "sheet");
  let truncated = sheets.length > MAX_SHEETS;
  const sections: PreviewSection[] = [];
  for (const sheet of sheets.slice(0, MAX_SHEETS)) {
    const target = targets.get(attribute(sheet, "id") ?? "");
    const xml = target ? await read(target) : undefined;
    if (!xml) continue;
    const found = all(parse(xml), "row");
    if (found.length > MAX_ROWS) truncated = true;
    const rows = found.slice(0, MAX_ROWS).map((row) => {
      const cells: string[] = [];
      children(row, "c").forEach((cell, position) => {
        const reference = attribute(cell, "r");
        const column = reference ? columnIndex(reference) : position;
        if (column >= MAX_COLUMNS) {
          truncated = true;
          return;
        }
        const type = attribute(cell, "t");
        const raw = children(cell, "v")[0]?.textContent ?? "";
        let value = raw;
        if (type === "s") value = shared[Number(raw)] ?? "";
        else if (type === "inlineStr") value = all(cell, "t").map((t) => t.textContent ?? "").join("");
        else if (type === "b") value = raw === "1" ? "TRUE" : "FALSE";
        else if (!type && raw && dates.has(Number(attribute(cell, "s") ?? 0))) value = excelDate(Number(raw));
        cells[column] = value;
      });
      return Array.from(cells, (c) => c ?? "");
    });
    sections.push({ title: attribute(sheet, "name"), blocks: rows.length ? [{ type: "table", rows }] : [] });
  }
  return { sections, truncated };
}

// ---------------------------------------------------------------------------
// PowerPoint
// ---------------------------------------------------------------------------
async function readSlides(read: (name: string) => Promise<string | undefined>): Promise<OfficePreview> {
  const presentation = await read("ppt/presentation.xml");
  if (!presentation) throw new Error("This file can't be read.");
  const targets = relations(await read("ppt/_rels/presentation.xml.rels"), "ppt");
  // The order the slides are shown in, which isn't the order of their file names.
  const ids = all(parse(presentation), "sldId")
    .map((s) => Array.from(s.attributes).find((a) => a.localName === "id" && a.namespaceURI)?.value)
    .filter((id) => id !== undefined);
  const sections: PreviewSection[] = [];
  for (const [index, id] of ids.slice(0, 200).entries()) {
    const target = targets.get(id);
    const xml = target ? await read(target) : undefined;
    if (!xml) continue;
    const blocks = all(parse(xml), "p")
      .map((p) => all(p, "t").map((t) => t.textContent ?? "").join(""))
      .filter((text) => text.trim())
      .map((text): PreviewBlock => ({ type: "paragraph", text }));
    sections.push({ title: `Slide ${index + 1}`, blocks });
  }
  return { sections, truncated: ids.length > 200 };
}

export async function readOffice(kind: "word" | "sheet" | "slides", blob: Blob): Promise<OfficePreview> {
  const buffer = await blob.arrayBuffer();
  const entries = new Map(zipEntries(buffer).map((e) => [e.name, e]));
  const read = async (name: string) => {
    const entry = entries.get(name);
    return entry ? unpack(buffer, entry) : undefined;
  };
  if (kind === "sheet") return readSheet(read);
  if (kind === "slides") return readSlides(read);
  const document = await read("word/document.xml");
  if (!document) throw new Error("This file can't be read.");
  return readWord(document);
}
