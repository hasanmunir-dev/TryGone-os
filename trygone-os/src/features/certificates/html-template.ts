// Turns an organization's HTML template into a picture, in the browser.
//
// The page is drawn through an SVG image, which the browser renders with its
// own layout engine but as a sealed document: nothing in it can run, and it
// can load nothing from the network. So images must be inside the file, and
// Google Fonts (the one outside source) are fetched here and put inside too.

import {
  isAutomatic,
  MAX_TEMPLATE_BYTES,
  PLACEHOLDER,
  placeholders,
} from "./template-model";

const FONT_CSS_HOST = "fonts.googleapis.com";
const FONT_FILE_HOST = "fonts.gstatic.com";
const REMOVED = "script, noscript, iframe, frame, object, embed, applet, base, meta, link, template, portal";
const XLINK = "http://www.w3.org/1999/xlink";
// Characters XML refuses.
const INVALID_XML = /[\u0000-\u0008\u000b\u000c\u000e-\u001f￾￿]/g;
const XML_NAME = /^[A-Za-z_][A-Za-z0-9_.-]*$/;

const parse = (html: string) => new DOMParser().parseFromString(html, "text/html");

function isHostedFont(url: string, host: string) {
  try {
    const parsed = new URL(url, "https://invalid.invalid/");
    return parsed.protocol === "https:" && parsed.hostname === host;
  } catch {
    return false;
  }
}

const IMPORT = /@import\s+(?:url\(\s*)?["']?([^"')\s]+)["']?\s*\)?[^;]*;/gi;

/** Google Fonts stylesheets the template asks for, by link or @import. */
function fontSheets(document: Document) {
  const links = [...document.querySelectorAll('link[rel~="stylesheet"][href]')].map((l) => l.getAttribute("href")!);
  const imports = [...document.querySelectorAll("style")].flatMap((s) =>
    [...(s.textContent ?? "").matchAll(IMPORT)].map((m) => m[1]),
  );
  return { all: [...links, ...imports], fonts: [...new Set([...links, ...imports])].filter((u) => isHostedFont(u, FONT_CSS_HOST)) };
}

function isImageSlot(element: Element, attribute: string, value: string) {
  const tag = element.localName;
  if ((tag === "img" && attribute === "src") || (tag === "image" && attribute.endsWith("href"))) return true;
  return attribute === "style" && /url\(\s*["']?\s*\{\{/i.test(value);
}

export type TemplateAnalysis = {
  found: { key: string; isImage: boolean }[];
  /** The template can't be used until these are fixed. */
  problems: string[];
  /** Parts that will look different from what the author expects. */
  warnings: string[];
};

export function analyzeTemplate(html: string): TemplateAnalysis {
  const problems: string[] = [];
  const warnings: string[] = [];
  if (new Blob([html]).size > MAX_TEMPLATE_BYTES) problems.push("The file is larger than 3 MB. Make its images smaller.");

  const document = parse(html);
  const images = new Set<string>(["organization_logo"]);
  const text = new Set<string>();
  let outside = false;
  for (const element of document.querySelectorAll("*")) {
    if (element.matches(REMOVED) || element.localName === "style") continue;
    for (const { name, value } of element.attributes) {
      const keys = placeholders(value);
      if (isImageSlot(element, name, value)) {
        keys.forEach((k) => images.add(k));
        if (!keys.length && name !== "style" && value && !/^(data:|#)/i.test(value)) outside = true;
      } else {
        keys.forEach((k) => text.add(k));
      }
      if (name === "style" && /url\(\s*["']?https?:/i.test(value)) outside = true;
    }
  }
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    if (!node.parentElement?.closest("script, style, template, noscript")) {
      placeholders(node.nodeValue ?? "").forEach((k) => text.add(k));
    }
  }

  const styles = [...document.querySelectorAll("style")].map((s) => s.textContent ?? "").join("\n");
  if (placeholders(styles).length) warnings.push("Variables inside <style> are not filled in.");
  if (/url\(\s*["']?https?:/i.test(styles.replace(IMPORT, ""))) outside = true;
  if (outside) warnings.push("Images loaded from the internet won't appear. Embed them in the file (data: URLs).");
  if (fontSheets(document).all.some((u) => !isHostedFont(u, FONT_CSS_HOST))) {
    warnings.push("Only Google Fonts stylesheets are loaded. Put other styles inside the file.");
  }
  if (document.querySelector("script")) {
    warnings.push("Scripts don't run, including the Tailwind CDN. Styles must be written in the file.");
  }

  if (!text.has("recipient_name")) problems.push("Add {{recipient_name}} where it should appear.");
  if (!text.has("certificate_id") && !text.has("document_id")) {
    problems.push("Add {{certificate_id}} (or {{document_id}}) where it should appear.");
  }
  const keys = [...new Set([...text, ...images])].filter((k) => k !== "organization_logo" || html.includes(k));
  return {
    found: keys.map((key) => ({ key, isImage: images.has(key) })),
    problems,
    warnings,
  };
}

// Fonts ------------------------------------------------------------------

const downloads = new Map<string, Promise<string>>();

/** Fetch once; a failure is forgotten so it can be tried again. */
function cached(url: string, read: (response: Response) => Promise<string>) {
  let result = downloads.get(url);
  if (!result) {
    result = fetch(url).then((response) => {
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      return read(response);
    });
    result.catch(() => downloads.delete(url));
    downloads.set(url, result);
  }
  return result;
}

const asDataUrl = (blob: Blob) =>
  new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as string);
    reader.onerror = () => reject(new Error("Couldn't read the file."));
    reader.readAsDataURL(blob);
  });

/** Does a @font-face unicode-range cover any of these characters? */
function covers(block: string, characters: number[]) {
  const range = /unicode-range:\s*([^;}]+)/i.exec(block)?.[1];
  if (!range) return true;
  return range.split(",").some((part) => {
    const [from, to] = part.trim().replace(/^U\+/i, "").split("-");
    const low = parseInt(from.replace(/\?/g, "0"), 16);
    const high = parseInt(to ?? from.replace(/\?/g, "F"), 16);
    return characters.some((c) => c >= low && c <= high);
  });
}

/** The fonts as @font-face rules with the font files inside them. */
export async function embeddedFonts(sheets: string[], text: string) {
  const characters = [...new Set(`${text}${text.toUpperCase()}`)].map((c) => c.codePointAt(0)!);
  try {
    const css = await Promise.all(sheets.map((url) => cached(url, (r) => r.text())));
    const faces = css.flatMap((sheet) => sheet.match(/@font-face\s*{[^}]*}/g) ?? []).filter((f) => covers(f, characters));
    const inlined = await Promise.all(
      faces.map(async (face) => {
        const url = /url\(\s*["']?([^"')]+)["']?\s*\)/.exec(face)?.[1];
        if (!url || !isHostedFont(url, FONT_FILE_HOST)) return "";
        const data = await cached(url, async (r) => asDataUrl(await r.blob()));
        return face.replace(url, () => data);
      }),
    );
    return inlined.join("\n");
  } catch {
    throw new Error("The template's fonts didn't load. Check your connection and try again.");
  }
}

// Drawing ----------------------------------------------------------------

export type TemplateContent = {
  /** Text for each variable. */
  values: Record<string, string>;
  /** A data: URL for each image variable. */
  images: Record<string, string | undefined>;
};

/** The template filled in, as self-contained XHTML. */
async function fill(html: string, content: TemplateContent, width: number, height: number) {
  const document = parse(html);
  const sheets = fontSheets(document).fonts;
  document.querySelectorAll(REMOVED).forEach((e) => e.remove());

  const comments: Node[] = [];
  const nodes: Text[] = [];
  const walker = document.createTreeWalker(document.documentElement, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_COMMENT);
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    if (node.nodeType === Node.COMMENT_NODE) comments.push(node);
    else nodes.push(node as Text);
  }
  comments.forEach((c) => c.parentNode?.removeChild(c));

  // Optional parts: data-if keeps them only when the value is filled in,
  // data-unless only when it is empty.
  const filled = (key: string | null) => {
    const name = (key ?? "").trim().toLowerCase();
    return Boolean(content.images[name] || content.values[name]?.trim());
  };
  document.querySelectorAll("[data-if]").forEach((e) => filled(e.getAttribute("data-if")) || e.remove());
  document.querySelectorAll("[data-unless]").forEach((e) => filled(e.getAttribute("data-unless")) && e.remove());

  const plain = (key: string) => (content.values[key] ?? "").replace(INVALID_XML, "");
  // Editable wording may itself use values: "the position of {{position}}".
  // One level only, and a person's name is never read as wording.
  const valueOf = (key: string) =>
    key === "recipient_name" ? plain(key) : plain(key).replace(PLACEHOLDER, (_, name: string) => plain(name.toLowerCase()));

  // Inside data-emphasis, the values used by the wording are set in bold.
  const emphasize = (node: Text, text: string) => {
    const parts: (Node | string)[] = [];
    // split() with a capture group alternates plain text and variable names.
    const split = (value: string) => value.split(new RegExp(PLACEHOLDER.source));
    split(text).forEach((piece, i) => {
      if (i % 2 === 0) return parts.push(piece);
      split(plain(piece.toLowerCase())).forEach((inner, j) => {
        if (j % 2 === 0) return parts.push(inner);
        const strong = document.createElement("strong");
        strong.textContent = plain(inner.toLowerCase());
        parts.push(strong);
      });
    });
    node.replaceWith(...parts);
  };

  for (const node of nodes) {
    const original = (node.nodeValue ?? "").replace(INVALID_XML, "");
    if (node.parentElement?.localName === "style") {
      node.nodeValue = original.replace(IMPORT, "");
      continue;
    }
    const parent = node.parentElement;
    let multiline = false;
    // Set as text, so a value can never add markup.
    const filledIn = original.replace(PLACEHOLDER, (_, name: string) => {
      const value = valueOf(name.toLowerCase());
      multiline ||= value.includes("\n");
      return value;
    });
    if (parent?.closest("[data-emphasis]")) emphasize(node, original);
    else node.nodeValue = filledIn;
    if (multiline) parent?.style.setProperty("white-space", "pre-line");
  }

  for (const element of document.querySelectorAll("*")) {
    // Prefixed element names (from word processors) aren't valid XML.
    if (element.localName.includes(":")) {
      element.replaceWith(...element.childNodes);
      continue;
    }
    for (const attribute of [...element.attributes]) {
      const { name } = attribute;
      const isXlink = attribute.namespaceURI === XLINK || name === "xlink:href";
      if (/^on/i.test(name) || name === "srcset" || (!isXlink && name !== "xml:lang" && !XML_NAME.test(name) && name !== "xmlns")) {
        element.removeAttributeNode(attribute);
        continue;
      }
      let empty = false;
      attribute.value = attribute.value.replace(INVALID_XML, "").replace(PLACEHOLDER, (_, raw: string) => {
        const key = raw.toLowerCase();
        const image = content.images[key];
        if (image !== undefined || isImageSlot(element, name, attribute.value)) {
          empty ||= !image;
          return image ?? "";
        }
        return valueOf(key);
      });
      if (/^\s*javascript:/i.test(attribute.value)) element.removeAttributeNode(attribute);
      // An image nobody supplied leaves its space empty, with no broken icon.
      else if (empty && name !== "style") (element as HTMLElement).style.setProperty("visibility", "hidden");
    }
  }

  const fonts = sheets.length
    ? await embeddedFonts(sheets, `${document.body.textContent ?? ""}0123456789`)
    : "";
  const first = document.createElement("style");
  first.textContent = fonts;
  document.head.prepend(first);
  const last = document.createElement("style");
  last.textContent =
    `html,body{margin:0!important;padding:0!important;width:${width}px!important;height:${height}px!important;` +
    "min-height:0!important;overflow:hidden!important}*{animation:none!important;transition:none!important}";
  document.head.append(last);

  return new XMLSerializer().serializeToString(document.documentElement);
}

/** Does the filled template run past the bottom of its page, and so get cut off? */
export async function overflowsPage(html: string, content: TemplateContent, page: { width: number; height: number }) {
  const body = await fill(html, content, page.width, page.height);
  const frame = document.createElement("iframe");
  // No scripts: only the layout is measured.
  frame.setAttribute("sandbox", "allow-same-origin");
  frame.setAttribute("aria-hidden", "true");
  frame.tabIndex = -1;
  frame.style.cssText = `position:fixed;left:-10000px;top:0;border:0;visibility:hidden;width:${page.width}px;height:${page.height}px`;
  const loaded = new Promise((resolve) => frame.addEventListener("load", resolve, { once: true }));
  frame.srcdoc = `<!doctype html>${body}`;
  document.body.append(frame);
  try {
    await loaded;
    const inner = frame.contentDocument;
    if (!inner) return false;
    await inner.fonts.ready;
    return Math.max(inner.body.scrollHeight, inner.documentElement.scrollHeight) > page.height + 2;
  } finally {
    frame.remove();
  }
}

/** Draw the filled template onto the whole canvas. */
export async function drawTemplate(
  canvas: HTMLCanvasElement,
  html: string,
  content: TemplateContent,
  page: { width: number; height: number },
) {
  await drawMarkup(canvas, await fill(html, content, page.width, page.height), page);
}

/** Draw one finished page of XHTML onto the whole canvas. */
export async function drawMarkup(canvas: HTMLCanvasElement, body: string, page: { width: number; height: number }) {
  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" width="${canvas.width}" height="${canvas.height}" ` +
    `viewBox="0 0 ${page.width} ${page.height}"><foreignObject x="0" y="0" width="${page.width}" height="${page.height}">` +
    `${body}</foreignObject></svg>`;
  const image = new Image();
  // A data: URL keeps the canvas readable; a blob: URL would not in every browser.
  image.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
  try {
    await image.decode();
  } catch {
    throw new Error("This template couldn't be drawn. Check that its HTML is well formed.");
  }
  // Fonts and images inside the picture can settle a moment after it decodes.
  await new Promise((resolve) => setTimeout(resolve, 60));
  const context = canvas.getContext("2d");
  if (!context) throw new Error("This browser can't draw the certificate.");
  context.setTransform(1, 0, 0, 1, 0, 0);
  context.fillStyle = "#ffffff";
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.drawImage(image, 0, 0, canvas.width, canvas.height);
}

/** Variables the app fills by itself never come from the generator's fields. */
export const configurableKeys = (analysis: TemplateAnalysis) => analysis.found.filter((f) => !isAutomatic(f.key));
