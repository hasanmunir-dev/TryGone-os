// Lays a block letter out over as many pages as it needs, in the browser.
//
// Blocks are placed one by one in a hidden frame; whatever no longer fits starts
// the next page. The header is on every page, the footer on the last one only.
// Paragraphs break between words, tables between rows, lists between items.

import { drawMarkup, embeddedFonts } from "./html-template";
import { visibleBlocks, type Block, type LetterDocument, type Theme } from "./letter-model";
import { PLACEHOLDER } from "./template-model";

const FONTS =
  "https://fonts.googleapis.com/css2?family=Cormorant+Garamond:wght@600&family=Plus+Jakarta+Sans:wght@400;600;700&display=swap";

const COLOURS: Record<Theme, { accent: string; mark: string; paper: string; muted: string; line: string }> = {
  trygone: { accent: "#315b45", mark: "#c47759", paper: "#fdfcf9", muted: "#52635a", line: "rgba(49, 91, 69, 0.2)" },
  plain: { accent: "#1f2937", mark: "#6b7280", paper: "#ffffff", muted: "#4b5563", line: "rgba(31, 41, 55, 0.18)" },
};

const styles = (theme: Theme, width: number, height: number) => {
  const c = COLOURS[theme];
  return `
  * { box-sizing: border-box; margin: 0; padding: 0; }
  html, body { width: ${width}px; height: ${height}px; overflow: hidden; }
  body { background: ${c.paper}; color: #1c2822; font-family: "Plus Jakarta Sans", sans-serif; font-size: 12.5px; line-height: 1.65; }
  .sheet { position: relative; display: flex; flex-direction: column; width: ${width}px; height: ${height}px;
           padding: 52px 64px 40px ${theme === "trygone" ? 82 : 64}px; background: ${c.paper}; overflow: hidden; }
  .band { position: absolute; left: 0; top: 0; bottom: 0; width: 22px; background: ${c.accent}; }
  .band i { position: absolute; left: 0; top: 52px; width: 22px; height: 46px; background: ${c.mark}; }
  header { display: flex; justify-content: space-between; align-items: flex-end; gap: 24px;
           padding-bottom: 14px; border-bottom: 1.5px solid ${c.accent}; }
  .logo { display: block; height: 42px; max-width: 220px; object-fit: contain; object-position: left center; }
  .wordmark { font-size: 20px; font-weight: 700; letter-spacing: 5px; text-transform: uppercase; color: ${c.accent}; }
  .contact { text-align: right; font-size: 10.5px; line-height: 1.5; color: ${c.muted}; white-space: pre-line; }
  .contact strong { display: block; color: ${c.accent}; letter-spacing: 1px; text-transform: uppercase; }
  .content { display: flex; flex: 1; flex-direction: column; min-height: 0; overflow: hidden; }
  .content > * { flex-shrink: 0; }
  strong { font-weight: 600; }
  p, li, td, th { white-space: pre-line; overflow-wrap: anywhere; }
  p { margin-top: 12px; }
  ul, ol { margin-top: 10px; padding-left: 20px; }
  li { margin-top: 3px; }
  li.continued { list-style: none; }
  .meta { display: flex; justify-content: space-between; gap: 24px; margin-top: 20px; font-size: 11px; color: ${c.muted}; }
  .meta strong { color: #1c2822; }
  h1 { margin-top: 26px; font-family: "Cormorant Garamond", serif; font-size: 34px; font-weight: 600;
       line-height: 1.1; letter-spacing: 3px; text-transform: uppercase; color: ${c.accent}; }
  h1::after { content: ""; display: block; width: 52px; height: 2.5px; margin-top: 10px; background: ${c.mark}; }
  h2 { margin-top: 20px; font-size: 10px; font-weight: 600; letter-spacing: 1.6px; text-transform: uppercase; color: ${c.accent}; }
  h2 + p, h2 + ul, h2 + ol { margin-top: 4px; }
  table { width: 100%; margin-top: 14px; table-layout: fixed; border-collapse: collapse; border-top: 1px solid ${c.accent}; }
  th, td { padding: 6px 8px 6px 0; border-bottom: 1px solid ${c.line}; text-align: left; vertical-align: top; }
  th, .label { font-size: 10px; font-weight: 600; letter-spacing: 1.4px; text-transform: uppercase; color: ${c.muted}; padding-top: 8px; }
  col.first { width: 220px; }
  hr { margin-top: 20px; border: 0; border-top: 1px solid ${c.line}; }
  .gap { height: 24px; }
  .signing { display: flex; justify-content: space-between; align-items: flex-end; gap: 40px; padding-top: 22px; }
  .signing.bottom { margin-top: auto; }
  .column { width: 250px; }
  .signature { display: block; height: 52px; max-width: 220px; object-fit: contain; object-position: left bottom; }
  .space { height: 52px; }
  .line { margin-top: 6px; padding-top: 6px; border-top: 1px solid ${c.accent}; font-size: 11px; color: ${c.muted}; }
  .line strong { display: block; font-size: 12px; color: #1c2822; }
  footer { display: flex; justify-content: space-between; gap: 16px; margin-top: 22px; padding-top: 10px;
           border-top: 1px solid ${c.line}; font-size: 9px; letter-spacing: 1.2px; text-transform: uppercase; color: ${c.muted}; }
`;
};

export type LetterContent = { values: Record<string, string>; images: Record<string, string> };

type Run = { text: string; bold: boolean };
type Make = (tag: string, className?: string) => HTMLElement;

/** Something that goes on one page as a whole, unless it can be split into words. */
type Unit = {
  build: () => HTMLElement;
  /** Rows and list items share a table or list on each page. */
  group?: { key: string; wrap: () => { outer: HTMLElement; inner: HTMLElement } };
  /** A heading never sits alone at the foot of a page. */
  keepWithNext?: boolean;
  /** Signatures take the line before them along. */
  keepWithPrevious?: boolean;
  /** For text: how to split it. */
  runs?: Run[];
  withRuns?: (runs: Run[], continued: boolean) => Unit;
  newPage?: boolean;
};

// Text -----------------------------------------------------------------------

function resolver(content: LetterContent) {
  const plain = (key: string) => (content.values[key] ?? "").replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, "").replace(/\r/g, "");
  // A value may use values ("{{position}} intern"). One level only, and a
  // person's name is never read as wording.
  return (key: string) =>
    key.startsWith("recipient_") ? plain(key) : plain(key).replace(PLACEHOLDER, (_, name: string) => plain(name.toLowerCase()));
}

/** "**bold**" and {{values}}. A value is only ever text. */
function runsOf(source: string, valueOf: (key: string) => string): Run[] {
  const fill = (text: string) => text.replace(PLACEHOLDER, (_, name: string) => valueOf(name.toLowerCase()));
  return source
    .split("**")
    .map((part, i) => ({ text: fill(part), bold: i % 2 === 1 }))
    .filter((r) => r.text);
}

const textOf = (runs: Run[]) => runs.map((r) => r.text).join("");

function put(make: Make, element: HTMLElement, runs: Run[]) {
  for (const run of runs) {
    if (run.bold) {
      const strong = make("strong");
      strong.textContent = run.text;
      element.append(strong);
    } else {
      element.append(run.text);
    }
  }
  return element;
}

type Part = { kind: "p" | "ul" | "ol"; text: string };

/** Blank lines separate paragraphs; "- " starts a bullet and "1. " a numbered item. */
function partsOf(text: string): Part[] {
  const parts: Part[] = [];
  let open = false;
  for (const line of text.split("\n")) {
    if (!line.trim()) {
      open = false;
      continue;
    }
    const bullet = /^\s*[-•]\s+(.*)$/.exec(line);
    const numbered = /^\s*\d{1,3}[.)]\s+(.*)$/.exec(line);
    if (bullet || numbered) {
      parts.push({ kind: bullet ? "ul" : "ol", text: (bullet ?? numbered)![1] });
      open = false;
    } else if (open) {
      parts[parts.length - 1].text += `\n${line}`;
    } else {
      parts.push({ kind: "p", text: line });
      open = true;
    }
  }
  return parts;
}

// Blocks ---------------------------------------------------------------------

function splittable(runs: Run[], element: (continued: boolean) => HTMLElement, make: Make, group?: Unit["group"]): Unit {
  const unit = (own: Run[], continued: boolean): Unit => ({
    group,
    runs: own,
    withRuns: (next, rest) => unit(next, rest),
    build: () => put(make, element(continued), own),
  });
  return unit(runs, false);
}

function unitsOf(blocks: Block[], content: LetterContent, make: Make): Unit[] {
  const valueOf = resolver(content);
  const runs = (source: string) => runsOf(source, valueOf);
  const units: Unit[] = [];
  const filled = (key: string) => Boolean(content.images[key] || valueOf(key).trim());

  const textUnits = (block: { id: string }, source: string) => {
    // A value standing alone may bring its own paragraphs and bullets.
    const parts = partsOf(source).flatMap((part): (Part & { literal: boolean })[] => {
      const alone = new RegExp(`^${PLACEHOLDER.source}$`).exec(part.text.trim());
      return alone && part.kind === "p"
        ? partsOf(valueOf(alone[1].toLowerCase())).map((p) => ({ ...p, literal: true }))
        : [{ ...part, literal: false }];
    });
    let list = 0;
    let number = 0;
    parts.forEach((part, i) => {
      const own = part.literal ? [{ text: part.text, bold: false }] : runs(part.text);
      if (!textOf(own).trim()) return;
      if (part.kind === "p") {
        number = 0;
        // "…as follows:" stays with what it introduces.
        units.push({ ...splittable(own, () => make("p"), make), keepWithNext: textOf(own).trimEnd().endsWith(":") });
        return;
      }
      if (i === 0 || parts[i - 1].kind !== part.kind) {
        list++;
        number = 0;
      }
      const value = ++number;
      const group = {
        key: `${block.id}:${list}`,
        wrap: () => {
          const outer = make(part.kind);
          return { outer, inner: outer };
        },
      };
      units.push(
        splittable(
          own,
          (continued) => {
            const item = make("li", continued ? "continued" : undefined);
            if (part.kind === "ol") item.setAttribute("value", String(value));
            return item;
          },
          make,
          group,
        ),
      );
    });
  };

  for (const block of blocks) {
    if (block.when && !filled(block.when)) continue;
    switch (block.type) {
      case "heading": {
        const own = runs(block.text);
        if (textOf(own).trim()) units.push({ keepWithNext: true, build: () => put(make, make(`h${block.level}`), own) });
        break;
      }
      case "text":
        textUnits(block, block.text);
        break;
      case "reference": {
        const sides = [runs(block.left), runs(block.right)];
        units.push({
          build: () => {
            const row = make("div", "meta");
            row.append(...sides.map((side) => put(make, make("span"), side)));
            return row;
          },
        });
        break;
      }
      case "table": {
        const columns = Math.max(...block.rows.map((r) => r.length), 1);
        const filledRows = block.rows.map((cells) => Array.from({ length: columns }, (_, i) => runs(cells[i] ?? "")));
        const head = block.header ? filledRows[0] : null;
        const body = filledRows
          .slice(block.header ? 1 : 0)
          .filter((r) => !block.hideEmpty || columns < 2 || r.slice(1).some((cell) => textOf(cell).trim()));
        const row = (cells: Run[][], tag: "td" | "th", labelled: boolean) => {
          const tr = make("tr");
          tr.append(...cells.map((cell, i) => put(make, make(tag, labelled && i === 0 ? "label" : undefined), cell)));
          return tr;
        };
        const group = {
          key: block.id,
          wrap: () => {
            const table = make("table");
            if (columns === 2) {
              const names = make("colgroup");
              names.append(make("col", "first"), make("col"));
              table.append(names);
            }
            if (head) {
              const thead = make("thead");
              thead.append(row(head, "th", false));
              table.append(thead);
            }
            const tbody = make("tbody");
            table.append(tbody);
            return { outer: table, inner: tbody };
          },
        };
        for (const cells of body) units.push({ group, build: () => row(cells, "td", !head && columns === 2) });
        break;
      }
      case "signatures": {
        const sides = block.columns.map((c) => ({ image: c.image ? content.images[c.image] : "", name: runs(c.name), caption: runs(c.caption) }));
        units.push({
          keepWithPrevious: true,
          build: () => {
            const row = make("div", "signing");
            for (const side of sides) {
              const column = make("div", "column");
              if (side.image) {
                const picture = make("img", "signature");
                picture.setAttribute("src", side.image);
                picture.setAttribute("alt", "");
                column.append(picture);
              } else {
                column.append(make("div", "space"));
              }
              const line = make("div", "line");
              if (side.name.length) line.append(put(make, make("strong"), side.name));
              put(make, line, side.caption);
              column.append(line);
              row.append(column);
            }
            return row;
          },
        });
        break;
      }
      case "divider":
        units.push({ build: () => make("hr") });
        break;
      case "space":
        units.push({ build: () => make("div", "gap") });
        break;
      case "pagebreak":
        units.push({ newPage: true, build: () => make("div") });
        break;
    }
  }
  return units;
}

// Pages ----------------------------------------------------------------------

type Page = { sheet: HTMLElement; area: HTMLElement; placed: { unit: Unit; element: HTMLElement }[] };

const overflowing = (page: Page) => page.area.scrollHeight > page.area.clientHeight + 1;

function add(page: Page, unit: Unit) {
  const element = unit.build();
  if (unit.group) {
    const last = page.area.lastElementChild as HTMLElement | null;
    if (last?.dataset.group === unit.group.key) {
      (last.querySelector("tbody") ?? last).append(element);
    } else {
      const { outer, inner } = unit.group.wrap();
      outer.dataset.group = unit.group.key;
      inner.append(element);
      page.area.append(outer);
    }
  } else {
    page.area.append(element);
  }
  page.placed.push({ unit, element });
}

function takeBack(page: Page) {
  const { unit, element } = page.placed.pop()!;
  element.remove();
  const last = page.area.lastElementChild as HTMLElement | null;
  if (unit.group && last?.dataset.group === unit.group.key && !last.querySelector("li, tbody tr")) last.remove();
  return unit;
}

/** What has to move to the next page along with a unit that didn't fit. */
function companions(page: Page, unit: Unit) {
  const carried: Unit[] = [];
  if (unit.keepWithPrevious && page.placed.length > 1) carried.unshift(takeBack(page));
  while (page.placed.length > 1 && page.placed.at(-1)!.unit.keepWithNext) carried.unshift(takeBack(page));
  return carried;
}

/** The most words of a text that still fit, with the rest. */
function split(page: Page, unit: Unit): [Unit, Unit] | null {
  if (!unit.runs || !unit.withRuns) return null;
  const words = unit.runs.flatMap((r) => r.text.split(/(?<=\s)/).map((text) => ({ text, bold: r.bold })));
  const join = (list: Run[]) =>
    list.reduce<Run[]>((all, w) => {
      const last = all.at(-1);
      if (last && last.bold === w.bold) last.text += w.text;
      else all.push({ ...w });
      return all;
    }, []);
  const fits = (count: number) => {
    add(page, unit.withRuns!(join(words.slice(0, count)), false));
    const ok = !overflowing(page);
    takeBack(page);
    return ok;
  };
  let low = 0;
  let high = words.length - 1;
  while (low < high) {
    const middle = Math.ceil((low + high) / 2);
    if (fits(middle)) low = middle;
    else high = middle - 1;
  }
  // A few words alone on either page read badly; on an empty page anything goes.
  const least = page.placed.length ? 8 : 1;
  if (low < least || words.length - low < Math.min(least, 5)) return null;
  return [unit.withRuns(join(words.slice(0, low)), false), unit.withRuns(join(words.slice(low)), true)];
}

function paginate(units: Unit[], newPage: () => Page, footer: HTMLElement) {
  const pages = [newPage()];
  const queue = [...units];
  while (queue.length) {
    const unit = queue.shift()!;
    const page = pages[pages.length - 1];
    if (unit.newPage) {
      if (page.placed.length) pages.push(newPage());
      continue;
    }
    add(page, unit);
    if (!overflowing(page)) continue;
    takeBack(page);
    const halves = split(page, unit);
    if (halves) {
      add(page, halves[0]);
      queue.unshift(halves[1]);
      pages.push(newPage());
      continue;
    }
    // Larger than a whole page and unsplittable: it has to be cut.
    if (!page.placed.length) {
      add(page, unit);
      continue;
    }
    queue.unshift(...companions(page, unit), unit);
    pages.push(newPage());
  }

  // The footer needs room on the last page.
  let last = pages[pages.length - 1];
  last.sheet.append(footer);
  if (overflowing(last)) {
    if (last.placed.length > 1) {
      const unit = takeBack(last);
      const carried = [...companions(last, unit), unit];
      last = newPage();
      pages.push(last);
      carried.forEach((unit) => add(last, unit));
      last.sheet.append(footer);
    }
  }

  // On a one-page letter the signatures sit at the foot of the page.
  const closing = last.placed.at(-1)?.element;
  if (pages.length === 1 && closing?.classList.contains("signing")) closing.classList.add("bottom");
  return pages;
}

export type Painter = (canvas: HTMLCanvasElement) => Promise<void>;

/** One painter for each page of the filled letter. */
export async function layoutLetter(
  letter: LetterDocument,
  content: LetterContent,
  size: { width: number; height: number },
): Promise<Painter[]> {
  const blocks = visibleBlocks(letter.blocks).shown;
  const everyText = JSON.stringify([letter, content.values]);
  const fonts = await embeddedFonts([FONTS], `${everyText}0123456789`);

  const frame = document.createElement("iframe");
  // No scripts: the frame is only for measuring.
  frame.setAttribute("sandbox", "allow-same-origin");
  frame.setAttribute("aria-hidden", "true");
  frame.tabIndex = -1;
  frame.style.cssText = `position:fixed;left:-10000px;top:0;border:0;visibility:hidden;width:${size.width}px;height:${size.height}px`;
  const loaded = new Promise((resolve) => frame.addEventListener("load", resolve, { once: true }));
  frame.srcdoc = "<!doctype html><html><head></head><body></body></html>";
  document.body.append(frame);
  try {
    await loaded;
    const inner = frame.contentDocument;
    if (!inner) throw new Error("This browser can't lay out the letter.");
    const make: Make = (tag, className) => {
      const element = inner.createElement(tag);
      if (className) element.className = className;
      return element;
    };
    const style = make("style");
    style.textContent = fonts + styles(letter.theme, size.width, size.height);
    inner.head.append(style);
    // Load every weight before measuring with it.
    await Promise.all([...inner.fonts].map((face) => face.load().catch(() => null)));
    await inner.fonts.ready;

    const valueOf = resolver(content);
    const line = (source: string) => runsOf(source, valueOf);

    const newPage = (): Page => {
      const sheet = make("div", "sheet");
      if (letter.theme === "trygone") {
        const band = make("div", "band");
        band.append(make("i"));
        sheet.append(band);
      }
      const header = make("header");
      const brand = make("div");
      const logo = content.images.organization_logo;
      if (logo) {
        const picture = make("img", "logo");
        picture.setAttribute("src", logo);
        picture.setAttribute("alt", "");
        brand.append(picture);
      } else {
        const name = make("div", "wordmark");
        name.textContent = valueOf("organization_name");
        brand.append(name);
      }
      const contact = make("div", "contact");
      const strong = make("strong");
      strong.textContent = valueOf("organization_name");
      const lines = letter.contact.split("\n").filter((l) => textOf(line(l)).trim());
      contact.append(strong);
      put(make, contact, line(lines.join("\n")));
      header.append(brand, contact);
      const area = make("div", "content");
      sheet.append(header, area);
      // One page is attached at a time while it is being filled.
      inner.body.replaceChildren(sheet);
      return { sheet, area, placed: [] };
    };

    const footer = make("footer");
    footer.append(...[letter.footer.left, letter.footer.right].map((side) => put(make, make("span"), line(side))));

    const pages = paginate(unitsOf(blocks, content, make), newPage, footer);

    return pages.map(({ sheet }) => {
      const page = document.implementation.createHTMLDocument("");
      const css = page.createElement("style");
      css.textContent = style.textContent;
      page.head.append(css);
      page.body.append(page.importNode(sheet, true));
      const markup = new XMLSerializer().serializeToString(page.documentElement);
      return (canvas: HTMLCanvasElement) => drawMarkup(canvas, markup, size);
    });
  } finally {
    frame.remove();
  }
}
