"use client";

import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { pngToPdf, saveBlob } from "../download";

/**
 * Download an issued certificate as the PNG it is, or as a PDF made from it.
 * A letter is stored as a PDF and downloads as one.
 */
export function DownloadButtons({
  code,
  fileName,
  size = "xs",
  letter,
}: {
  letter?: boolean;
  code: string;
  /** Without the extension. */
  fileName: string;
  size?: "xs" | "sm" | "default";
}) {
  const [busy, setBusy] = useState<"png" | "pdf" | null>(null);

  async function download(kind: "png" | "pdf") {
    setBusy(kind);
    try {
      const response = await fetch(`/api/certificates/${encodeURIComponent(code)}/file`);
      if (!response.ok) throw new Error();
      const file = await response.blob();
      saveBlob(kind === "pdf" && !letter ? await pngToPdf(file) : file, `${fileName}.${kind}`);
    } catch {
      toast.error("Couldn't download it. Try again.");
    } finally {
      setBusy(null);
    }
  }

  return (
    <>
      {letter ? null : (
        <Button type="button" variant="outline" size={size} disabled={busy !== null} onClick={() => download("png")}>
          {busy === "png" ? "Preparing…" : "PNG"}
        </Button>
      )}
      <Button type="button" variant="outline" size={size} disabled={busy !== null} onClick={() => download("pdf")}>
        {busy === "pdf" ? "Preparing…" : "PDF"}
      </Button>
    </>
  );
}
