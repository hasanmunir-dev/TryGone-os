"use client";

import { useState } from "react";
import { DownloadIcon, EyeIcon, ExternalLinkIcon, HardDriveIcon, Loader2Icon } from "lucide-react";
import { toast } from "sonner";
import { buttonVariants, Button } from "@/components/ui/button";
import { FileViewer } from "@/components/files/file-viewer";
import type { PreviewFile } from "@/components/files/file-data";
import { cn } from "@/lib/utils";

/**
 * What a member can do with an applicant's CV: read it here, open it in its
 * own tab, download it, or go to the copy in Google Drive. The first three go
 * through the OS, which checks the member's permission. The Drive copy is
 * private: its link opens only for the Google account that owns the Drive.
 */
export function ResumeActions({
  applicationId,
  name,
  driveUrl,
}: {
  applicationId: string;
  name: string;
  driveUrl: string;
}) {
  const [file, setFile] = useState<PreviewFile | null>(null);
  const [open, setOpen] = useState<number | null>(null);
  const [loading, setLoading] = useState(false);
  const base = `/api/opportunities/applications/${applicationId}/resume`;
  const isPdf = /\.pdf$/i.test(name);

  async function view() {
    if (file) return setOpen(0);
    setLoading(true);
    try {
      const response = await fetch(base, { credentials: "same-origin" });
      if (!response.ok) throw new Error((await response.json().catch(() => null))?.error ?? "Couldn't open the CV.");
      const blob = await response.blob();
      const local = new File([blob], name, { type: blob.type });
      setFile({ id: applicationId, name, size: blob.size, mime: blob.type, local });
      setOpen(0);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Couldn't open the CV.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="flex flex-wrap gap-2">
      <Button type="button" size="sm" onClick={view} disabled={loading}>
        {loading ? <Loader2Icon className="animate-spin" data-icon="inline-start" /> : <EyeIcon data-icon="inline-start" />} View here
      </Button>
      {isPdf ? (
        <a href={`${base}?view=1`} target="_blank" rel="noopener noreferrer" className={buttonVariants({ variant: "outline", size: "sm" })}>
          <ExternalLinkIcon data-icon="inline-start" /> Open in new tab
        </a>
      ) : null}
      <a href={base} className={buttonVariants({ variant: "outline", size: "sm" })}>
        <DownloadIcon data-icon="inline-start" /> Download
      </a>
      <a
        href={driveUrl}
        target="_blank"
        rel="noopener noreferrer"
        className={cn(buttonVariants({ variant: "outline", size: "sm" }))}
        title="Opens for the Google account that owns the Drive"
      >
        <HardDriveIcon data-icon="inline-start" /> Google Drive
      </a>
      {file ? <FileViewer files={[file]} index={open} onIndex={setOpen} /> : null}
    </div>
  );
}
