// Markdown has no underline, so "++text++" means it here (Ctrl+U in the
// message box). A small remark plugin: it pairs the markers inside one
// paragraph or list item, also around other formatting such as ++**bold**++.

type Node = { type: string; value?: string; children?: Node[]; data?: { hName: string } };

const MARK = "++";
const isWord = (character: string) => /[\p{L}\p{N}]/u.test(character);
const isSpace = (character: string) => character === "" || /\s/.test(character);

type Piece = { marker: true; opens: boolean; closes: boolean } | { marker: false; node: Node };

function underline(parent: Node) {
  const children = parent.children;
  if (!children) return;
  for (const child of children) underline(child);
  if (!children.some((c) => c.type === "text" && c.value!.includes(MARK))) return;

  const pieces: Piece[] = [];
  children.forEach((child, index) => {
    if (child.type !== "text") return void pieces.push({ marker: false, node: child });
    const parts = child.value!.split(MARK);
    let before = 0; // characters of this text before the current marker
    parts.forEach((part, i) => {
      if (part) pieces.push({ marker: false, node: { type: "text", value: part } });
      before += part.length;
      if (i === parts.length - 1) return;
      const text = child.value!;
      // A neighbouring element (bold, a link …) counts as punctuation.
      const previous = before > 0 ? text[before - 1] : index > 0 ? "." : "";
      const next = text[before + MARK.length] ?? (index < children.length - 1 ? "." : "");
      // "C++" neither opens nor closes: it touches a letter on the wrong side.
      pieces.push({ marker: true, opens: !isSpace(next) && !isWord(previous), closes: !isSpace(previous) && !isWord(next) });
      before += MARK.length;
    });
  });

  const result: Node[] = [];
  // Where each unclosed marker sits in `result`.
  let open: number | null = null;
  for (const piece of pieces) {
    if (!piece.marker) {
      result.push(piece.node);
    } else if (open !== null && piece.closes && result.length > open + 1) {
      const inside = result.splice(open + 1);
      result[open] = { type: "emphasis", data: { hName: "u" }, children: inside };
      open = null;
    } else {
      if (open === null && piece.opens) open = result.length;
      result.push({ type: "text", value: MARK });
    }
  }
  parent.children = result;
}

export const remarkUnderline = () => (tree: unknown) => underline(tree as Node);
