"use client";

import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { ChevronLeftIcon, ChevronRightIcon, DownloadIcon, ExternalLinkIcon, FileIcon, XIcon } from "lucide-react";
import { toast } from "sonner";
import { Button, buttonVariants } from "@/components/ui/button";
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { Markdown } from "@/components/markdown/markdown";
import { createClient } from "@/lib/supabase/client";
import { downloadBlob, downloadOrgFile, formatBytes } from "@/lib/files";
import { cn } from "@/lib/utils";
import { localCopy, useBlobRef, useFileBlob, useSignedUrl, type PreviewFile } from "./file-data";
import { fileKind, isTextKind, kindLabel, type FileKind } from "./file-kind";
import { readOffice, zipEntries, type OfficePreview } from "./office-preview";

const MAX_TEXT = 500_000; // characters shown
const MAX_PARSE_BYTES = 25 * 1024 * 1024;

export function downloadFile(file: PreviewFile) {
  const local = localCopy(file);
  const done = local
    ? Promise.resolve(downloadBlob(local, file.name))
    : downloadOrgFile(createClient(), file.path!, file.name);
  done.catch((e: Error) => toast.error(e.message));
}

/** One file shown large, with the others of its group a key press away. */
export function FileViewer({
  files,
  index,
  onIndex,
}: {
  files: PreviewFile[];
  /** null: closed. */
  index: number | null;
  onIndex: (index: number | null) => void;
}) {
  const file = index === null ? undefined : files[index];
  const step = (by: number) => {
    if (index !== null) onIndex((index + by + files.length) % files.length);
  };

  return (
    <Dialog open={Boolean(file)} onOpenChange={(open) => !open && onIndex(null)}>
      <DialogContent
        showCloseButton={false}
        className="flex h-[calc(100dvh-2rem)] flex-col gap-0 overflow-hidden p-0 sm:h-[90dvh] sm:max-w-5xl"
        onKeyDown={(e) => {
          // Players use the arrow keys themselves.
          if (e.target instanceof HTMLMediaElement || files.length < 2) return;
          if (e.key === "ArrowLeft") step(-1);
          if (e.key === "ArrowRight") step(1);
        }}
      >
        {file ? (
          <>
            <div className="flex shrink-0 items-center gap-2 border-b px-3 py-2">
              <div className="min-w-0 flex-1">
                <DialogTitle className="truncate text-sm">{file.name}</DialogTitle>
                <DialogDescription className="truncate text-xs">
                  {kindLabel(file.name, fileKind(file.name, file.mime))}
                  {file.size !== null ? ` · ${formatBytes(file.size)}` : ""}
                  {files.length > 1 ? ` · ${index! + 1} of ${files.length}` : ""}
                </DialogDescription>
              </div>
              <OpenInTab file={file} />
              <Button variant="outline" size="sm" onClick={() => downloadFile(file)}>
                <DownloadIcon data-icon="inline-start" /> <span className="max-sm:sr-only">Download</span>
              </Button>
              <DialogClose render={<Button variant="ghost" size="icon-sm" aria-label="Close" />}>
                <XIcon />
              </DialogClose>
            </div>
            <div className="relative min-h-0 flex-1 bg-muted/40">
              <Preview key={file.id} file={file} />
              {files.length > 1 ? (
                <>
                  <Arrow label="Previous file" className="left-2" onClick={() => step(-1)}>
                    <ChevronLeftIcon />
                  </Arrow>
                  <Arrow label="Next file" className="right-2" onClick={() => step(1)}>
                    <ChevronRightIcon />
                  </Arrow>
                </>
              ) : null}
            </div>
          </>
        ) : null}
      </DialogContent>
    </Dialog>
  );
}

function Arrow({ label, className, onClick, children }: { label: string; className: string; onClick: () => void; children: React.ReactNode }) {
  return (
    <Button
      variant="outline"
      size="icon"
      aria-label={label}
      onClick={onClick}
      className={cn("absolute top-1/2 -translate-y-1/2 rounded-full bg-card/90 shadow", className)}
    >
      {children}
    </Button>
  );
}

/** Only for files the browser shows by itself; others would just download. */
function OpenInTab({ file }: { file: PreviewFile }) {
  const kind = fileKind(file.name, file.mime);
  const shows = kind === "pdf" || kind === "image" || kind === "video" || kind === "audio";
  const url = useSignedUrl(shows && !localCopy(file) ? file.path : undefined).data;
  if (!url) return null;
  return (
    <a href={url} target="_blank" rel="noopener noreferrer" className={buttonVariants({ variant: "ghost", size: "sm" })}>
      <ExternalLinkIcon data-icon="inline-start" /> <span className="max-sm:sr-only">Open in new tab</span>
    </a>
  );
}

function Notice({ children, file }: { children: React.ReactNode; file?: PreviewFile }) {
  return (
    <div className="flex h-full flex-col items-center justify-center gap-3 p-6 text-center">
      {file ? <FileIcon className="size-10 text-muted-foreground" /> : null}
      <p className="text-sm text-muted-foreground">{children}</p>
      {file ? (
        <Button onClick={() => downloadFile(file)}>
          <DownloadIcon data-icon="inline-start" /> Download
        </Button>
      ) : null}
    </div>
  );
}

function Preview({ file }: { file: PreviewFile }) {
  const kind = fileKind(file.name, file.mime);
  if (kind === "image") return <ImagePreview file={file} />;
  if (kind === "video" || kind === "audio") return <MediaPreview file={file} kind={kind} />;
  if (kind === "other") return <Notice file={file}>This type of file can&apos;t be shown here.</Notice>;
  if (kind !== "pdf" && !isTextKind(kind) && (file.size ?? 0) > MAX_PARSE_BYTES) {
    return <Notice file={file}>This file is too large to show here.</Notice>;
  }
  return <ContentPreview file={file} kind={kind} />;
}

/** The address of a picture or a player: this device's copy, or a signed link. */
export function useMediaSource(file: PreviewFile) {
  const local = localCopy(file);
  const signed = useSignedUrl(local ? undefined : file.path);
  const ref = useBlobRef(local);
  return { ref: local ? ref : undefined, src: local ? undefined : signed.data, failed: !local && signed.isError };
}

function ImagePreview({ file }: { file: PreviewFile }) {
  const { ref, src, failed } = useMediaSource(file);
  const [actualSize, setActualSize] = useState(false);
  const [broken, setBroken] = useState(false);
  if (failed || broken) return <Notice file={file}>The picture couldn&apos;t be shown.</Notice>;
  return (
    <div className="flex h-full overflow-auto p-3">
      <button
        type="button"
        aria-label={actualSize ? "Fit to window" : "Show at actual size"}
        onClick={() => setActualSize((v) => !v)}
        className={cn("m-auto", actualSize ? "cursor-zoom-out" : "flex size-full cursor-zoom-in items-center justify-center")}
      >
        {/* eslint-disable-next-line @next/next/no-img-element -- private, signed file */}
        <img
          ref={ref}
          src={src}
          alt={file.name}
          onError={() => setBroken(true)}
          className={actualSize ? "max-w-none" : "max-h-full max-w-full object-contain"}
        />
      </button>
    </div>
  );
}

function MediaPreview({ file, kind }: { file: PreviewFile; kind: "video" | "audio" }) {
  const { ref, src, failed } = useMediaSource(file);
  const [broken, setBroken] = useState(false);
  if (failed || broken) return <Notice file={file}>This browser can&apos;t play the file.</Notice>;
  const Player = kind;
  return (
    <div className="flex h-full items-center justify-center p-4">
      <Player
        ref={ref}
        src={src}
        controls
        onError={() => setBroken(true)}
        className={kind === "video" ? "max-h-full max-w-full rounded-lg bg-black" : "w-full max-w-lg"}
      />
    </div>
  );
}

function ContentPreview({ file, kind }: { file: PreviewFile; kind: FileKind }) {
  const { data, isError } = useFileBlob(file);
  if (isError) return <Notice file={file}>The file couldn&apos;t be opened.</Notice>;
  if (!data) return <Notice>Loading…</Notice>;
  if (kind === "pdf") return <PdfPreview file={file} blob={data} />;
  if (isTextKind(kind)) return <TextPreview file={file} kind={kind} blob={data} />;
  if (kind === "zip") return <ZipPreview file={file} blob={data} />;
  return <DocumentPreview file={file} kind={kind as "word" | "sheet" | "slides"} blob={data} />;
}

function PdfPreview({ file, blob }: { file: PreviewFile; blob: Blob }) {
  // Always handed to the browser as a PDF, whatever the upload claimed to be.
  const [pdf] = useState(() => new Blob([blob], { type: "application/pdf" }));
  const ref = useBlobRef(pdf);
  return <iframe ref={ref} title={file.name} className="size-full border-0 bg-white" />;
}

function useParsed<T>(file: PreviewFile, name: string, parse: () => Promise<T>) {
  return useQuery({
    queryKey: ["file-preview", name, file.path ?? file.id],
    staleTime: Infinity,
    gcTime: 60_000,
    retry: false,
    queryFn: parse,
  });
}

function TextPreview({ file, kind, blob }: { file: PreviewFile; kind: FileKind; blob: Blob }) {
  // Four bytes per character at the most.
  const { data } = useParsed(file, "text", async () => (await blob.slice(0, MAX_TEXT * 4).text()).slice(0, MAX_TEXT + 1));
  const [raw, setRaw] = useState(false);
  if (data === undefined) return <Notice>Loading…</Notice>;
  const cut = data.length > MAX_TEXT || blob.size > MAX_TEXT * 4;
  const text = data.slice(0, MAX_TEXT);
  return (
    <div className="flex h-full flex-col">
      {kind === "markdown" || kind === "csv" ? (
        <div className="flex shrink-0 justify-end px-3 pt-2">
          <Button variant="outline" size="xs" onClick={() => setRaw((v) => !v)}>
            {raw ? "Show formatted" : "Show source"}
          </Button>
        </div>
      ) : null}
      <div className="min-h-0 flex-1 overflow-auto p-3">
        {!raw && kind === "markdown" ? (
          <div className="mx-auto max-w-3xl rounded-lg border bg-card p-4 text-sm">
            <Markdown>{text}</Markdown>
          </div>
        ) : !raw && kind === "csv" ? (
          <Grid rows={parseDelimited(text, file.name.toLowerCase().endsWith(".tsv") ? "\t" : ",")} />
        ) : (
          <pre className="min-w-fit rounded-lg border bg-card p-4 font-mono text-xs leading-relaxed">{text || "(empty file)"}</pre>
        )}
        {cut ? <p className="mt-2 text-center text-xs text-muted-foreground">Only the start is shown. Download to see it all.</p> : null}
      </div>
    </div>
  );
}

/** Comma or tab separated text, with quoted cells. At most 500 rows. */
function parseDelimited(text: string, separator: string) {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  for (let i = 0; i < text.length && rows.length < 500; i++) {
    const c = text[i];
    if (quoted) {
      if (c !== '"') cell += c;
      else if (text[i + 1] === '"') cell += text[++i];
      else quoted = false;
    } else if (c === '"' && !cell) quoted = true;
    else if (c === separator) {
      row.push(cell);
      cell = "";
    } else if (c === "\n") {
      rows.push([...row, cell.replace(/\r$/, "")]);
      row = [];
      cell = "";
    } else cell += c;
  }
  if ((cell || row.length) && rows.length < 500) rows.push([...row, cell]);
  return rows;
}

function Grid({ rows }: { rows: string[][] }) {
  const width = rows.reduce((n, r) => Math.max(n, r.length), 0);
  if (!width) return <p className="text-sm text-muted-foreground">Nothing in here.</p>;
  return (
    <table className="min-w-full border-collapse bg-card text-xs">
      <tbody>
        {rows.map((row, i) => (
          <tr key={i} className={i === 0 ? "bg-muted font-medium" : undefined}>
            {Array.from({ length: width }, (_, j) => (
              <td key={j} className="max-w-80 border px-2 py-1 align-top break-words whitespace-pre-wrap">
                {row[j]}
              </td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function DocumentPreview({ file, kind, blob }: { file: PreviewFile; kind: "word" | "sheet" | "slides"; blob: Blob }) {
  const { data, isError } = useParsed<OfficePreview>(file, kind, () => readOffice(kind, blob));
  const [sheet, setSheet] = useState(0);
  if (isError) return <Notice file={file}>This file couldn&apos;t be read.</Notice>;
  if (!data) return <Notice>Loading…</Notice>;
  // Spreadsheets show one sheet at a time; documents and slides scroll.
  const sections = kind === "sheet" ? data.sections.slice(sheet, sheet + 1) : data.sections;
  return (
    <div className="flex h-full flex-col">
      <p className="shrink-0 border-b px-3 py-1.5 text-center text-xs text-muted-foreground">
        Text preview. Download the file to see its original layout and pictures.
      </p>
      {kind === "sheet" && data.sections.length > 1 ? (
        <div className="flex shrink-0 gap-1 overflow-x-auto border-b px-3 py-1.5">
          {data.sections.map((s, i) => (
            <Button key={i} size="xs" variant={i === sheet ? "default" : "ghost"} onClick={() => setSheet(i)}>
              {s.title}
            </Button>
          ))}
        </div>
      ) : null}
      <div className="min-h-0 flex-1 overflow-auto p-3 sm:p-5">
        {sections.map((section, i) => (
          <section
            key={`${sheet}-${i}`}
            className={cn(kind !== "sheet" && "mx-auto mb-4 max-w-3xl space-y-2 rounded-lg border bg-card p-5 text-sm")}
          >
            {section.title && kind === "slides" ? <h3 className="text-xs font-semibold text-muted-foreground">{section.title}</h3> : null}
            {section.blocks.map((block, j) =>
              block.type === "table" ? (
                <div key={j} className="overflow-x-auto">
                  <Grid rows={block.rows} />
                </div>
              ) : block.type === "heading" ? (
                <h4 key={j} className="pt-2 text-base font-semibold">
                  {block.text}
                </h4>
              ) : (
                <p key={j} className={cn("break-words whitespace-pre-wrap", block.type === "item" && "pl-4 before:-ml-3 before:mr-1.5 before:content-['•']")}>
                  {block.text}
                </p>
              ),
            )}
            {!section.blocks.length ? <p className="text-sm text-muted-foreground">No text here.</p> : null}
          </section>
        ))}
        {data.truncated ? <p className="text-center text-xs text-muted-foreground">Only the start is shown.</p> : null}
      </div>
    </div>
  );
}

function ZipPreview({ file, blob }: { file: PreviewFile; blob: Blob }) {
  const { data, isError } = useParsed(file, "zip", async () => zipEntries(await blob.arrayBuffer()));
  if (isError) return <Notice file={file}>This archive couldn&apos;t be read.</Notice>;
  if (!data) return <Notice>Loading…</Notice>;
  return (
    <div className="h-full overflow-auto p-3">
      <ul className="mx-auto max-w-3xl divide-y rounded-lg border bg-card text-sm">
        {data
          .filter((e) => !e.name.endsWith("/"))
          .slice(0, 1000)
          .map((e) => (
            <li key={e.name} className="flex justify-between gap-4 px-3 py-1.5">
              <span className="min-w-0 truncate">{e.name}</span>
              <span className="shrink-0 text-xs text-muted-foreground">{formatBytes(e.size)}</span>
            </li>
          ))}
      </ul>
    </div>
  );
}
