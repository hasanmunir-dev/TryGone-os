"use client";

import { useImperativeHandle, useLayoutEffect, useRef, useState, type Ref } from "react";
import {
  BoldIcon,
  CodeIcon,
  EyeIcon,
  ItalicIcon,
  LinkIcon,
  ListIcon,
  ListOrderedIcon,
  PaperclipIcon,
  PencilIcon,
  SendIcon,
  SquareCodeIcon,
  StrikethroughIcon,
  TextQuoteIcon,
  UnderlineIcon,
  XIcon,
  type LucideIcon,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Attachments } from "@/components/files/attachments";
import { Dropdown } from "@/components/forms/dropdown";
import { Markdown } from "@/components/markdown/markdown";
import { MAX_FILE_BYTES } from "@/lib/files";
import { cn } from "@/lib/utils";
import { applyFormat, continueList, insideCodeBlock, isUrl, linkSelection, type Edit, type Format } from "../format";

export type ComposerDraft = { text: string; files: File[]; mentioned: string[] };
export type ComposerHandle = {
  addFiles: (files: File[]) => void;
  /** Give back a message that couldn't be sent. */
  restore: (draft: ComposerDraft) => void;
};

const MAX_FILES = 10;
const MAX_LENGTH = 20_000;

type Shortcut = { shift?: boolean; code: string; label: string };

const TOOLS: { format: Format; label: string; icon: LucideIcon; keys: Shortcut }[] = [
  { format: "bold", label: "Bold", icon: BoldIcon, keys: { code: "KeyB", label: "B" } },
  { format: "italic", label: "Italic", icon: ItalicIcon, keys: { code: "KeyI", label: "I" } },
  { format: "underline", label: "Underline", icon: UnderlineIcon, keys: { code: "KeyU", label: "U" } },
  { format: "strike", label: "Strikethrough", icon: StrikethroughIcon, keys: { shift: true, code: "KeyX", label: "X" } },
  { format: "code", label: "Code", icon: CodeIcon, keys: { code: "KeyE", label: "E" } },
  { format: "codeblock", label: "Code block", icon: SquareCodeIcon, keys: { shift: true, code: "KeyE", label: "E" } },
  { format: "link", label: "Link", icon: LinkIcon, keys: { code: "KeyK", label: "K" } },
  { format: "ordered", label: "Numbered list", icon: ListOrderedIcon, keys: { shift: true, code: "Digit7", label: "7" } },
  { format: "bullet", label: "Bulleted list", icon: ListIcon, keys: { shift: true, code: "Digit8", label: "8" } },
  { format: "quote", label: "Quote", icon: TextQuoteIcon, keys: { shift: true, code: "Digit9", label: "9" } },
];

const shortcutText = (keys: Shortcut) => `Ctrl+${keys.shift ? "Shift+" : ""}${keys.label}`;

/** Screenshots arrive from the clipboard all called "image.png". */
function namePasted(file: File, index: number) {
  if (file.name && !/^image\.\w+$/i.test(file.name)) return file;
  const now = new Date();
  const two = (n: number) => String(n).padStart(2, "0");
  const stamp = `${now.getFullYear()}-${two(now.getMonth() + 1)}-${two(now.getDate())} ${two(now.getHours())}.${two(now.getMinutes())}.${two(now.getSeconds())}`;
  const extension = file.type.split("/")[1]?.replace("jpeg", "jpg").replace(/\+.*$/, "") || "png";
  return new File([file], `Screenshot ${stamp}${index ? ` (${index + 1})` : ""}.${extension}`, { type: file.type });
}

/** Where a character of a textarea is, measured with an invisible copy of it. */
function characterPosition(area: HTMLTextAreaElement, index: number) {
  const copy = document.createElement("div");
  const style = getComputedStyle(area);
  for (const property of [
    "box-sizing", "width", "padding", "border-width", "border-style", "font", "letter-spacing", "line-height",
    "text-transform", "text-indent", "white-space", "word-spacing", "overflow-wrap", "word-break", "tab-size",
  ]) {
    copy.style.setProperty(property, style.getPropertyValue(property));
  }
  copy.style.position = "absolute";
  copy.style.visibility = "hidden";
  copy.style.top = "0";
  copy.textContent = area.value.slice(0, index);
  const marker = document.createElement("span");
  marker.textContent = area.value.slice(index) || ".";
  copy.append(marker);
  area.parentElement!.append(copy);
  const position = { left: marker.offsetLeft, top: marker.offsetTop - area.scrollTop };
  copy.remove();
  return position;
}

/**
 * The message box: Markdown with a toolbar over the selection and the usual
 * shortcuts, pasted screenshots and files, and a preview.
 */
export function Composer({
  ref,
  placeholder,
  people,
  onSend,
}: {
  ref?: Ref<ComposerHandle>;
  placeholder: string;
  /** Who can be notified. */
  people: { userId: string; name: string }[];
  onSend: (draft: ComposerDraft) => void;
}) {
  const [body, setBody] = useState("");
  const [files, setFiles] = useState<{ id: string; file: File }[]>([]);
  const [mentioned, setMentioned] = useState<string[]>([]);
  const [preview, setPreview] = useState(false);
  const [toolbar, setToolbar] = useState<{ left: number; top: number } | null>(null);
  const area = useRef<HTMLTextAreaElement>(null);
  const toolbarBox = useRef<HTMLDivElement>(null);
  const fileInput = useRef<HTMLInputElement>(null);

  function addFiles(added: File[]) {
    const small = added.filter((f) => f.size <= MAX_FILE_BYTES);
    if (small.length < added.length) toast.error("Files can be up to 50 MB each.");
    if (files.length + small.length > MAX_FILES) toast.error(`A message can carry up to ${MAX_FILES} files.`);
    setFiles((list) => [...list, ...small.map((file) => ({ id: crypto.randomUUID(), file }))].slice(0, MAX_FILES));
    area.current?.focus();
  }

  useImperativeHandle(ref, () => ({
    addFiles,
    restore: (draft) => {
      // Nothing typed since is overwritten.
      setBody((now) => now || draft.text);
      setFiles((now) => (now.length ? now : draft.files.map((file) => ({ id: crypto.randomUUID(), file }))));
      setMentioned((now) => (now.length ? now : draft.mentioned));
    },
  }));

  // As tall as its text, up to the limit set below.
  useLayoutEffect(() => {
    const box = area.current;
    if (!box) return;
    box.style.height = "auto";
    box.style.height = `${box.scrollHeight + 2}px`;
  }, [body, preview]);

  // Keep the toolbar inside the box, wherever the selection starts.
  useLayoutEffect(() => {
    const bar = toolbarBox.current;
    if (!bar || !toolbar) return;
    const room = bar.parentElement!.clientWidth - bar.offsetWidth;
    bar.style.left = `${Math.max(0, Math.min(toolbar.left - bar.offsetWidth / 2, room))}px`;
  }, [toolbar]);

  function placeToolbar() {
    const box = area.current;
    if (!box || document.activeElement !== box || box.selectionStart === box.selectionEnd) return setToolbar(null);
    const { left, top } = characterPosition(box, box.selectionStart);
    setToolbar({ left, top: Math.max(top, 0) });
  }

  /** Change the text the way typing does, so Ctrl+Z undoes it. */
  function apply(edit: Edit) {
    const box = area.current;
    if (!box) return;
    box.focus();
    box.setSelectionRange(edit.from, edit.to);
    if (edit.text || edit.from !== edit.to) {
      const done = edit.text
        ? document.execCommand("insertText", false, edit.text)
        : document.execCommand("delete");
      if (!done) {
        box.setRangeText(edit.text, edit.from, edit.to);
        setBody(box.value);
      }
    }
    box.setSelectionRange(edit.selectStart, edit.selectEnd);
    placeToolbar();
  }

  function format(kind: Format) {
    const box = area.current;
    if (box) apply(applyFormat(box.value, box.selectionStart, box.selectionEnd, kind));
  }

  function submit() {
    const text = body.trim();
    if (!text && !files.length) return;
    if (text.length > MAX_LENGTH) return void toast.error("That message is too long.");
    onSend({ text, files: files.map((f) => f.file), mentioned });
    setBody("");
    setFiles([]);
    setMentioned([]);
    setPreview(false);
    setToolbar(null);
    area.current?.focus();
  }

  function onKeyDown(e: React.KeyboardEvent<HTMLTextAreaElement>) {
    if (e.nativeEvent.isComposing) return;
    const command = e.ctrlKey || e.metaKey;
    if (command && !e.altKey) {
      const tool = TOOLS.find((t) => t.keys.code === e.code && Boolean(t.keys.shift) === e.shiftKey);
      if (tool) {
        // The app and the browser use some of these too (Ctrl+B, Ctrl+K).
        e.preventDefault();
        e.stopPropagation();
        return format(tool.format);
      }
    }
    if (e.key === "Escape" && toolbar) {
      e.stopPropagation();
      return setToolbar(null);
    }
    if (e.key !== "Enter") return;
    const box = e.currentTarget;
    if (e.shiftKey) {
      const edit = continueList(box.value, box.selectionStart, box.selectionEnd);
      if (edit) {
        e.preventDefault();
        apply(edit);
      }
      return;
    }
    // Inside a code block Enter adds a line; Ctrl+Enter always sends.
    if (!command && insideCodeBlock(box.value, box.selectionStart)) return;
    e.preventDefault();
    submit();
  }

  function onPaste(e: React.ClipboardEvent<HTMLTextAreaElement>) {
    const pasted = Array.from(e.clipboardData.files);
    const text = e.clipboardData.getData("text/plain");
    // Spreadsheets put a picture beside the text they copy: then the text is
    // meant. A copied file comes with at most its own name.
    if (pasted.length && (!text.trim() || pasted.every((f) => text.includes(f.name)))) {
      e.preventDefault();
      return addFiles(pasted.map(namePasted));
    }
    const box = e.currentTarget;
    const { selectionStart: start, selectionEnd: end } = box;
    if (start !== end && isUrl(text) && !isUrl(box.value.slice(start, end))) {
      e.preventDefault();
      apply(linkSelection(box.value, start, end, text));
    }
  }

  return (
    <form
      className="shrink-0"
      onSubmit={(e) => {
        e.preventDefault();
        submit();
      }}
    >
      <div className="rounded-xl border border-input bg-background focus-within:border-ring focus-within:ring-3 focus-within:ring-ring/30">
        {files.length ? (
          <div className="px-2 pt-1">
            <Attachments
              variant="composer"
              files={files.map(({ id, file }) => ({ id, name: file.name, size: file.size, mime: file.type, local: file }))}
              onRemove={(removed) => setFiles((list) => list.filter((f) => f.id !== removed.id))}
            />
          </div>
        ) : null}
        <div className="relative">
          {toolbar && !preview ? (
            <div
              ref={toolbarBox}
              role="toolbar"
              aria-label="Formatting"
              style={{ top: toolbar.top }}
              // Pressing a button must not take the selection away.
              onMouseDown={(e) => e.preventDefault()}
              className="absolute z-30 flex max-w-full -translate-y-[calc(100%+0.25rem)] gap-0.5 overflow-x-auto rounded-lg border bg-popover p-0.5 text-popover-foreground shadow-lg"
            >
              {TOOLS.map(({ format: kind, label, icon: Icon, keys }) => (
                <Button
                  key={kind}
                  type="button"
                  variant="ghost"
                  size="icon-xs"
                  aria-label={label}
                  title={`${label} (${shortcutText(keys)})`}
                  onClick={() => format(kind)}
                >
                  <Icon />
                </Button>
              ))}
            </div>
          ) : null}
          {preview ? (
            <div className="max-h-60 min-h-10 overflow-y-auto px-3 py-2 text-sm">
              {body.trim() ? <Markdown>{body}</Markdown> : <p className="text-muted-foreground">Nothing to preview.</p>}
            </div>
          ) : null}
          {/* Kept while previewing, so undo history survives. */}
          <textarea
            ref={area}
            rows={1}
            aria-label="Message"
            placeholder={placeholder}
            maxLength={MAX_LENGTH}
            value={body}
            onChange={(e) => {
              setBody(e.target.value);
              setToolbar(null);
            }}
            onKeyDown={onKeyDown}
            onPaste={onPaste}
            onSelect={placeToolbar}
            onScroll={() => setToolbar(null)}
            onBlur={() => setToolbar(null)}
            className={cn(
              "block max-h-60 min-h-10 w-full resize-none bg-transparent px-3 py-2 text-sm outline-none placeholder:text-muted-foreground focus-visible:outline-none",
              preview && "hidden",
            )}
          />
        </div>
        <div className="flex flex-wrap items-center gap-1 px-1.5 pb-1.5">
          <input
            ref={fileInput}
            type="file"
            multiple
            className="sr-only"
            tabIndex={-1}
            aria-label="Attach files"
            onChange={(e) => {
              addFiles(Array.from(e.target.files ?? []));
              e.target.value = "";
            }}
          />
          <Button type="button" variant="ghost" size="icon-sm" aria-label="Attach files" title="Attach files" onClick={() => fileInput.current?.click()}>
            <PaperclipIcon />
          </Button>
          <Button
            type="button"
            variant={preview ? "secondary" : "ghost"}
            size="icon-sm"
            aria-pressed={preview}
            aria-label={preview ? "Keep writing" : "Preview"}
            title={preview ? "Keep writing" : "Preview"}
            onClick={() => setPreview((v) => !v)}
          >
            {preview ? <PencilIcon /> : <EyeIcon />}
          </Button>
          {people.length ? (
            <Dropdown
              aria-label="Notify someone"
              size="sm"
              className="w-36"
              value=""
              placeholder="Notify…"
              onChange={(id) => setMentioned((ids) => [...new Set([...ids, id])])}
              options={people.map((p) => ({ value: p.userId, label: p.name }))}
            />
          ) : null}
          {mentioned.map((id) => (
            <Button
              key={id}
              type="button"
              variant="secondary"
              size="xs"
              title="Remove"
              onClick={() => setMentioned((ids) => ids.filter((x) => x !== id))}
            >
              @{people.find((p) => p.userId === id)?.name} <XIcon />
            </Button>
          ))}
          <Button type="submit" size="sm" className="ml-auto" disabled={!body.trim() && !files.length}>
            <SendIcon data-icon="inline-start" /> Send
          </Button>
        </div>
      </div>
      <p className="mt-1 px-1 text-[0.65rem] text-muted-foreground pointer-coarse:hidden">
        Enter sends · Shift+Enter new line · select text to format it · paste or drop files
      </p>
    </form>
  );
}
