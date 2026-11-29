"use client";

import { DownloadIcon, PaperclipIcon, XIcon } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { createClient } from "@/lib/supabase/client";
import { downloadOrgFile, formatBytes } from "@/lib/files";

export type AttachedFile = { id: string; storage_path: string; file_name: string; size_bytes: number | null };

export function FileChip({ file, onRemove }: { file: AttachedFile; onRemove?: () => void }) {
  return (
    <span className="inline-flex max-w-full items-center gap-1 rounded-md border bg-card py-0.5 pr-1 pl-2 text-xs">
      <PaperclipIcon className="size-3 shrink-0 text-muted-foreground" />
      <span className="truncate">{file.file_name}</span>
      <span className="shrink-0 text-muted-foreground">{formatBytes(file.size_bytes)}</span>
      <Button
        type="button"
        variant="ghost"
        size="icon-xs"
        aria-label={`Download ${file.file_name}`}
        onClick={() =>
          downloadOrgFile(createClient(), file.storage_path, file.file_name).catch((e: Error) => toast.error(e.message))
        }
      >
        <DownloadIcon />
      </Button>
      {onRemove ? (
        <Button type="button" variant="ghost" size="icon-xs" aria-label={`Remove ${file.file_name}`} onClick={onRemove}>
          <XIcon />
        </Button>
      ) : null}
    </span>
  );
}
