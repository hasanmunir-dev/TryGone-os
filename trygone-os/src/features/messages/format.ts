// Markdown editing for the message box: what a toolbar button or a shortcut
// changes. Pure functions: each returns one replacement and the new selection.

export type Format =
  | "bold"
  | "italic"
  | "underline"
  | "strike"
  | "code"
  | "codeblock"
  | "link"
  | "quote"
  | "bullet"
  | "ordered";

export type Edit = {
  /** Replace value[from, to) with `text` … */
  from: number;
  to: number;
  text: string;
  /** … then select this range of the new value. */
  selectStart: number;
  selectEnd: number;
};

const MARKERS = { bold: "**", italic: "_", underline: "++", strike: "~~", code: "`" } as const;
const isWord = (character: string | undefined) => Boolean(character && /[\p{L}\p{N}]/u.test(character));

export function applyFormat(value: string, start: number, end: number, format: Format): Edit {
  switch (format) {
    case "quote":
    case "bullet":
    case "ordered":
      return toggleLines(value, start, end, format);
    case "codeblock":
      return toggleCodeBlock(value, start, end);
    case "link":
      return addLink(value, start, end);
    case "code":
      // Backticks around several lines wouldn't make a code block.
      return value.slice(start, end).includes("\n") ? toggleCodeBlock(value, start, end) : toggleWrap(value, start, end, format);
    default:
      return toggleWrap(value, start, end, format);
  }
}

function toggleWrap(value: string, start: number, end: number, format: keyof typeof MARKERS): Edit {
  let marker: string = MARKERS[format];
  if (start === end) {
    // Pressed twice, or inside an empty pair: take it away again.
    if (value.slice(start - marker.length, start) === marker && value.slice(end, end + marker.length) === marker) {
      return { from: start - marker.length, to: end + marker.length, text: "", selectStart: start - marker.length, selectEnd: start - marker.length };
    }
    return { from: start, to: end, text: marker + marker, selectStart: start + marker.length, selectEnd: start + marker.length };
  }
  // Markers must touch the words, so surrounding spaces stay outside.
  let s = start;
  let e = end;
  while (s < e && /\s/.test(value[s])) s++;
  while (e > s && /\s/.test(value[e - 1])) e--;
  if (s === e) return { from: start, to: start, text: "", selectStart: start, selectEnd: end };
  const selected = value.slice(s, e);

  for (const m of format === "italic" ? ["_", "*"] : [marker]) {
    const n = m.length;
    // A lone "*" that is half of a "**" is bold, not italic.
    const partOfBold = (text: string) => m === "*" && text.startsWith("**") && !text.startsWith("***");
    const before = value.slice(0, s);
    const after = value.slice(e);
    if (before.endsWith(m) && after.startsWith(m) && !(partOfBold(after) || (m === "*" && /(^|[^*])\*\*$/.test(before)))) {
      return { from: s - n, to: e + n, text: selected, selectStart: s - n, selectEnd: e - n };
    }
    if (selected.length > 2 * n && selected.startsWith(m) && selected.endsWith(m) && !partOfBold(selected)) {
      const inner = selected.slice(n, -n);
      return { from: s, to: e, text: inner, selectStart: s, selectEnd: s + inner.length };
    }
  }

  // "_" doesn't work in the middle of a word; "*" does.
  if (format === "italic" && (isWord(value[s - 1]) || isWord(value[e]))) marker = "*";

  if (selected.includes("\n")) {
    // Each line on its own, keeping list and quote markers in front.
    const parts = selected.split("\n").map((line) => /^(\s*(?:[-*+] |\d+\. |> )?)(.*?)(\s*)$/.exec(line)!);
    const filled = parts.filter((p) => p[2]);
    const wrapped = (t: string) => t.length > 2 * marker.length && t.startsWith(marker) && t.endsWith(marker);
    const remove = filled.every((p) => wrapped(p[2]));
    const text = parts
      .map(([line, prefix, words, tail]) =>
        !words ? line : prefix + (remove ? words.slice(marker.length, -marker.length) : marker + words + marker) + tail,
      )
      .join("\n");
    return { from: s, to: e, text, selectStart: s, selectEnd: s + text.length };
  }

  return { from: s, to: e, text: marker + selected + marker, selectStart: s + marker.length, selectEnd: e + marker.length };
}

const LINE_PREFIX = { quote: /^> ?/, bullet: /^[-*+] /, ordered: /^\d+\. / } as const;

function toggleLines(value: string, start: number, end: number, format: keyof typeof LINE_PREFIX): Edit {
  const from = value.lastIndexOf("\n", start - 1) + 1;
  // A selection that ends right after a line break doesn't include the next line.
  const last = end > start && value[end - 1] === "\n" ? end - 1 : end;
  const next = value.indexOf("\n", last);
  const to = next < 0 ? value.length : next;
  const lines = value.slice(from, to).split("\n");
  const pattern = LINE_PREFIX[format];
  const filled = lines.filter((l) => l.trim());
  const remove = filled.length > 0 && filled.every((l) => pattern.test(l));
  let number = 0;
  const text = lines
    .map((line) => {
      if (remove) return line.replace(pattern, "");
      if (!line.trim() && lines.length > 1) return format === "quote" ? ">" : line;
      if (format === "quote") return `> ${line}`;
      // One kind of list replaces the other.
      const words = line.replace(LINE_PREFIX.bullet, "").replace(LINE_PREFIX.ordered, "");
      return format === "bullet" ? `- ${words}` : `${++number}. ${words}`;
    })
    .join("\n");
  const single = start === end;
  const caret = from + text.length;
  return { from, to, text, selectStart: single ? caret : from, selectEnd: caret };
}

function toggleCodeBlock(value: string, start: number, end: number): Edit {
  const selected = value.slice(start, end);
  const fenced = /^```[^\n]*\n([\s\S]*?)\n?```$/.exec(selected);
  if (fenced) return { from: start, to: end, text: fenced[1], selectStart: start, selectEnd: start + fenced[1].length };
  const open = `${start === 0 || value[start - 1] === "\n" ? "" : "\n"}\`\`\`\n`;
  const close = `\n\`\`\`${end === value.length || value[end] === "\n" ? "" : "\n"}`;
  return {
    from: start,
    to: end,
    text: open + selected + close,
    selectStart: start + open.length,
    selectEnd: start + open.length + selected.length,
  };
}

export const isUrl = (text: string) => /^(https?:\/\/|mailto:)\S+$/i.test(text.trim());

function addLink(value: string, start: number, end: number): Edit {
  const selected = value.slice(start, end);
  if (isUrl(selected)) {
    const text = `[text](${selected.trim()})`;
    return { from: start, to: end, text, selectStart: start + 1, selectEnd: start + 5 };
  }
  const label = selected || "text";
  const text = `[${label}](url)`;
  // With words chosen, the address is next; otherwise the words.
  const at = selected ? start + label.length + 3 : start + 1;
  return { from: start, to: end, text, selectStart: at, selectEnd: at + (selected ? 3 : 4) };
}

/** A pasted address over chosen words makes them a link. */
export function linkSelection(value: string, start: number, end: number, url: string): Edit {
  const text = `[${value.slice(start, end)}](${url.trim().replace(/\)/g, "%29")})`;
  return { from: start, to: end, text, selectStart: start + text.length, selectEnd: start + text.length };
}

/** Is the caret between ``` fences, where Enter should add a line? */
export function insideCodeBlock(value: string, position: number) {
  return (value.slice(0, position).match(/^ {0,3}```/gm)?.length ?? 0) % 2 === 1;
}

/**
 * A new line inside a list or quote starts the next item; on an empty item it
 * ends the list. null: nothing special, add a plain line.
 */
export function continueList(value: string, start: number, end: number): Edit | null {
  if (insideCodeBlock(value, start)) return null;
  const from = value.lastIndexOf("\n", start - 1) + 1;
  const match = /^(\s*)([-*+] \[[ xX]\] |[-*+] |(\d+)\. |> )(.*)$/.exec(value.slice(from, start));
  if (!match) return null;
  const [, indent, marker, number, words] = match;
  if (!words.trim() && start === end) return { from, to: start, text: "", selectStart: from, selectEnd: from };
  const next = number ? `${Number(number) + 1}. ` : marker.replace(/\[[xX]\]/, "[ ]");
  const text = `\n${indent}${next}`;
  return { from: start, to: end, text, selectStart: start + text.length, selectEnd: start + text.length };
}
