// What a file is, so the right preview can be shown for it.

export type FileKind =
  | "image"
  | "video"
  | "audio"
  | "pdf"
  | "markdown"
  | "csv"
  | "text"
  | "word"
  | "sheet"
  | "slides"
  | "zip"
  | "other";

const BY_EXTENSION: Record<string, FileKind> = {};
const register = (kind: FileKind, extensions: string) => {
  for (const extension of extensions.split(" ")) BY_EXTENSION[extension] = kind;
};
// Only formats every current browser can draw; HEIC and TIFF fall to "other".
register("image", "png jpg jpeg gif webp avif bmp svg ico");
register("video", "mp4 webm ogv mov m4v");
register("audio", "mp3 wav ogg oga m4a aac flac opus");
register("pdf", "pdf");
register("markdown", "md markdown mdx");
register("csv", "csv tsv");
register(
  "text",
  "txt log json jsonc xml yaml yml toml ini cfg conf js mjs cjs jsx ts tsx py java c cc cpp h hpp cs go rs rb php swift kt sql sh bash bat ps1 css scss less html htm vue svelte diff patch srt vtt gitignore dockerfile",
);
register("word", "docx docm dotx");
register("sheet", "xlsx xlsm xltx");
register("slides", "pptx pptm ppsx");
register("zip", "zip");

export const extensionOf = (name: string) => (name.includes(".") ? name.slice(name.lastIndexOf(".") + 1).toLowerCase() : "");

export function fileKind(name: string, mime?: string | null): FileKind {
  // The name first: browsers report ".ts" as a video and often nothing at all.
  const known = BY_EXTENSION[extensionOf(name) || name.toLowerCase()];
  if (known) return known;
  if (!mime) return "other";
  if (/^image\/(png|jpeg|gif|webp|avif|bmp|svg\+xml)$/.test(mime)) return "image";
  if (mime.startsWith("video/")) return "video";
  if (mime.startsWith("audio/")) return "audio";
  if (mime === "application/pdf") return "pdf";
  if (mime.startsWith("text/") || mime === "application/json") return "text";
  return "other";
}

export const isTextKind = (kind: FileKind) => kind === "text" || kind === "markdown" || kind === "csv";

const LABELS: Record<FileKind, string> = {
  image: "Image",
  video: "Video",
  audio: "Audio",
  pdf: "PDF",
  markdown: "Markdown",
  csv: "Table",
  text: "Text",
  word: "Word document",
  sheet: "Spreadsheet",
  slides: "Presentation",
  zip: "ZIP archive",
  other: "File",
};

export const kindLabel = (name: string, kind: FileKind) =>
  kind === "other" && extensionOf(name) ? `${extensionOf(name).toUpperCase()} file` : LABELS[kind];
