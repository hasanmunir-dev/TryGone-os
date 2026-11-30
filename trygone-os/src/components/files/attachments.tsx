"use client";

import { useState } from "react";
import {
  DownloadIcon,
  FileArchiveIcon,
  FileIcon,
  FileSpreadsheetIcon,
  FileTextIcon,
  FileVideoIcon,
  MusicIcon,
  PresentationIcon,
  XIcon,
  type LucideIcon,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { formatBytes } from "@/lib/files";
import { cn } from "@/lib/utils";
import { useFileBlob, type PreviewFile } from "./file-data";
import { extensionOf, fileKind, isTextKind, kindLabel, type FileKind } from "./file-kind";
import { downloadFile, FileViewer, useMediaSource } from "./file-viewer";
import { useQuery } from "@tanstack/react-query";

export type { PreviewFile } from "./file-data";

/** Bigger text files are opened on request instead of being read into the page. */
const MAX_INLINE_TEXT_BYTES = 512 * 1024;

const ICONS: Record<FileKind, LucideIcon> = {
  image: FileIcon,
  video: FileVideoIcon,
  audio: MusicIcon,
  pdf: FileTextIcon,
  markdown: FileTextIcon,
  csv: FileSpreadsheetIcon,
  text: FileTextIcon,
  word: FileTextIcon,
  sheet: FileSpreadsheetIcon,
  slides: PresentationIcon,
  zip: FileArchiveIcon,
  other: FileIcon,
};

const describe = (file: PreviewFile, kind: FileKind) =>
  `${kindLabel(file.name, kind)}${file.size !== null ? ` · ${formatBytes(file.size)}` : ""}`;

/**
 * Files shown with their contents: pictures, players and the start of text
 * files in place; everything opens large in a window.
 *   chat     inside a message
 *   grid     the cards of a task
 *   composer small tiles above the message box
 */
export function Attachments({
  files,
  variant,
  onRemove,
  canRemove,
}: {
  files: PreviewFile[];
  variant: "chat" | "grid" | "composer";
  onRemove?: (file: PreviewFile, index: number) => void;
  canRemove?: (file: PreviewFile) => boolean;
}) {
  const [open, setOpen] = useState<number | null>(null);
  if (!files.length) return null;

  const items = files.map((file, index) => ({
    file,
    index,
    kind: fileKind(file.name, file.mime),
    open: () => setOpen(index),
    remove: onRemove && (canRemove?.(file) ?? true) ? () => onRemove(file, index) : undefined,
  }));
  const images = items.filter((i) => i.kind === "image");
  const rest = items.filter((i) => i.kind !== "image");

  return (
    <>
      {variant === "composer" ? (
        <ul className="flex gap-2 overflow-x-auto pt-1.5 pr-1.5">
          {items.map((item) => (
            <li key={item.file.id} className="relative shrink-0">
              <button
                type="button"
                onClick={item.open}
                title={item.file.name}
                aria-label={`Preview ${item.file.name}`}
                className="flex size-16 flex-col items-center justify-center overflow-hidden rounded-lg border bg-muted/50 text-muted-foreground hover:border-ring"
              >
                {item.kind === "image" ? (
                  <Picture file={item.file} className="size-full object-cover" />
                ) : (
                  <>
                    <TypeMark kind={item.kind} />
                    <span className="w-full truncate px-1 text-[0.6rem]">{item.file.name}</span>
                  </>
                )}
              </button>
              {item.remove ? (
                <button
                  type="button"
                  onClick={item.remove}
                  aria-label={`Remove ${item.file.name}`}
                  className="absolute -top-1.5 -right-1.5 rounded-full border bg-card p-0.5 shadow hover:bg-muted"
                >
                  <XIcon className="size-3" />
                </button>
              ) : null}
            </li>
          ))}
        </ul>
      ) : variant === "grid" ? (
        <ul className="grid grid-cols-2 gap-3 md:grid-cols-3">
          {items.map((item) => (
            <li key={item.file.id} className="group relative flex min-w-0 flex-col overflow-hidden rounded-lg border bg-card">
              <button
                type="button"
                onClick={item.open}
                aria-label={`Open ${item.file.name}`}
                className="flex h-32 items-center justify-center overflow-hidden border-b bg-muted/40 text-left hover:bg-muted"
              >
                {item.kind === "image" ? (
                  <Picture file={item.file} className="size-full object-cover" />
                ) : isTextKind(item.kind) && (item.file.size ?? 0) <= MAX_INLINE_TEXT_BYTES ? (
                  <Snippet file={item.file} className="size-full p-2 text-[0.6rem]" />
                ) : (
                  <span className="flex flex-col items-center gap-1 text-muted-foreground">
                    <TypeMark kind={item.kind} className="size-8" />
                    <span className="text-[0.65rem] font-semibold uppercase">{extensionOf(item.file.name)}</span>
                  </span>
                )}
              </button>
              <div className="flex items-center gap-1 py-1 pr-1 pl-2">
                <div className="min-w-0 flex-1">
                  <p className="truncate text-xs font-medium" title={item.file.name}>
                    {item.file.name}
                  </p>
                  <p className="truncate text-[0.65rem] text-muted-foreground">{describe(item.file, item.kind)}</p>
                </div>
                <DownloadButton file={item.file} />
                {item.remove ? (
                  <Button type="button" variant="ghost" size="icon-xs" aria-label={`Delete ${item.file.name}`} onClick={item.remove}>
                    <XIcon />
                  </Button>
                ) : null}
              </div>
            </li>
          ))}
        </ul>
      ) : (
        <div className="flex max-w-full flex-col gap-1.5">
          {images.length === 1 ? (
            <button type="button" onClick={images[0].open} aria-label={`Open ${images[0].file.name}`} className="block max-w-full">
              <Picture file={images[0].file} className="max-h-80 w-auto max-w-full min-w-24 rounded-lg" waitingClassName="h-48 w-64" />
            </button>
          ) : images.length > 1 ? (
            <div className="grid w-72 max-w-full grid-cols-2 gap-1">
              {images.map((item) => (
                <button
                  key={item.file.id}
                  type="button"
                  onClick={item.open}
                  aria-label={`Open ${item.file.name}`}
                  className="aspect-square overflow-hidden rounded-md"
                >
                  <Picture file={item.file} className="size-full object-cover" waitingClassName="size-full" />
                </button>
              ))}
            </div>
          ) : null}
          {rest.map((item) =>
            item.kind === "video" ? (
              <Player key={item.file.id} file={item.file} kind="video" onOpen={item.open} />
            ) : item.kind === "audio" ? (
              <Player key={item.file.id} file={item.file} kind="audio" onOpen={item.open} />
            ) : (
              <div key={item.file.id} className="w-80 max-w-full overflow-hidden rounded-lg border bg-card text-card-foreground">
                {isTextKind(item.kind) && (item.file.size ?? 0) <= MAX_INLINE_TEXT_BYTES ? (
                  <button type="button" onClick={item.open} aria-label={`Open ${item.file.name}`} className="block w-full border-b bg-muted/40 text-left">
                    <Snippet file={item.file} className="max-h-40 p-2 text-[0.7rem]" />
                  </button>
                ) : null}
                <div className="flex items-center gap-2 py-1.5 pr-1.5 pl-2.5">
                  <button type="button" onClick={item.open} className="flex min-w-0 flex-1 items-center gap-2 text-left">
                    <TypeMark kind={item.kind} className="size-6 text-muted-foreground" />
                    <span className="min-w-0">
                      <span className="block truncate text-xs font-medium">{item.file.name}</span>
                      <span className="block truncate text-[0.65rem] text-muted-foreground">{describe(item.file, item.kind)}</span>
                    </span>
                  </button>
                  <DownloadButton file={item.file} />
                </div>
              </div>
            ),
          )}
        </div>
      )}
      <FileViewer files={files} index={open !== null && open < files.length ? open : null} onIndex={setOpen} />
    </>
  );
}

function TypeMark({ kind, className }: { kind: FileKind; className?: string }) {
  const Icon = ICONS[kind];
  return <Icon aria-hidden className={cn("size-5 shrink-0", className)} />;
}

function DownloadButton({ file }: { file: PreviewFile }) {
  return (
    <Button type="button" variant="ghost" size="icon-xs" aria-label={`Download ${file.name}`} onClick={() => downloadFile(file)}>
      <DownloadIcon />
    </Button>
  );
}

function Picture({ file, className, waitingClassName }: { file: PreviewFile; className: string; waitingClassName?: string }) {
  const { ref, src, failed } = useMediaSource(file);
  const [state, setState] = useState<"loading" | "shown" | "broken">("loading");
  if (failed || state === "broken") {
    return (
      <span className="flex min-h-16 min-w-24 flex-col items-center justify-center gap-1 rounded-md border bg-muted p-2 text-xs text-muted-foreground">
        <FileIcon className="size-5" />
        <span className="max-w-40 truncate">{file.name}</span>
      </span>
    );
  }
  return (
    // eslint-disable-next-line @next/next/no-img-element -- private, signed file
    <img
      ref={ref}
      src={src}
      alt={file.name}
      loading="lazy"
      decoding="async"
      onLoad={() => setState("shown")}
      onError={() => setState("broken")}
      // Holds the space until the picture arrives, so the list doesn't jump much.
      className={cn(className, state === "loading" && cn("animate-pulse bg-muted", waitingClassName))}
    />
  );
}

function Player({ file, kind, onOpen }: { file: PreviewFile; kind: "video" | "audio"; onOpen: () => void }) {
  const { ref, src } = useMediaSource(file);
  return (
    <div className="w-80 max-w-full overflow-hidden rounded-lg border bg-card text-card-foreground">
      {kind === "video" ? (
        <video ref={ref} src={src} controls preload="metadata" className="max-h-64 w-full bg-black" />
      ) : (
        <audio ref={ref} src={src} controls preload="metadata" className="w-full p-1.5" />
      )}
      <div className="flex items-center gap-1 py-1 pr-1.5 pl-2.5">
        <button type="button" onClick={onOpen} className="min-w-0 flex-1 truncate text-left text-xs font-medium">
          {file.name}
        </button>
        <DownloadButton file={file} />
      </div>
    </div>
  );
}

/** The first lines of a text file. */
function Snippet({ file, className }: { file: PreviewFile; className: string }) {
  const blob = useFileBlob(file);
  const text = useQuery({
    queryKey: ["file-snippet", file.path ?? file.id],
    enabled: Boolean(blob.data),
    staleTime: Infinity,
    queryFn: async () => (await blob.data!.slice(0, 4000).text()).split("\n").slice(0, 12).join("\n"),
  });
  return (
    <pre className={cn("overflow-hidden font-mono leading-snug break-all whitespace-pre-wrap text-muted-foreground", className)}>
      {blob.isError ? "Couldn't open the file." : (text.data ?? "Loading…") || "(empty file)"}
    </pre>
  );
}
