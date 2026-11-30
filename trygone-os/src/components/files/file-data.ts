"use client";

import { useCallback } from "react";
import { useQuery } from "@tanstack/react-query";
import { createClient } from "@/lib/supabase/client";
import { FILES_BUCKET } from "@/lib/files";

/** A file to show: stored in "org-files" (`path`), or still on this device (`local`). */
export type PreviewFile = {
  id: string;
  name: string;
  size: number | null;
  mime?: string | null;
  path?: string;
  local?: File;
};

/** Files uploaded from this tab: shown from memory, so nothing flickers or downloads twice. */
const uploadedHere = new Map<string, File>();
export const rememberUpload = (path: string, file: File) => void uploadedHere.set(path, file);
export const localCopy = (file: PreviewFile) => file.local ?? (file.path ? uploadedHere.get(file.path) : undefined);

// A screen full of pictures asks for its links in one request, not one each.
const LINK_SECONDS = 60 * 60;
type Waiting = { resolve: (url: string) => void; reject: (error: Error) => void };
let queue = new Map<string, Waiting[]>();

async function flush() {
  const batch = queue;
  queue = new Map();
  const paths = [...batch.keys()];
  for (let from = 0; from < paths.length; from += 100) {
    const part = paths.slice(from, from + 100);
    const { data, error } = await createClient().storage.from(FILES_BUCKET).createSignedUrls(part, LINK_SECONDS);
    part.forEach((path, i) => {
      const url = data?.[i]?.signedUrl;
      for (const waiting of batch.get(path) ?? []) {
        if (url && !error) waiting.resolve(url);
        else waiting.reject(new Error("Couldn't open the file."));
      }
    });
  }
}

function signedUrl(path: string) {
  return new Promise<string>((resolve, reject) => {
    if (!queue.size) setTimeout(() => void flush(), 0);
    queue.set(path, [...(queue.get(path) ?? []), { resolve, reject }]);
  });
}

/** A temporary link to a stored file. Policies decide who gets one. */
export function useSignedUrl(path: string | undefined) {
  return useQuery({
    queryKey: ["file-url", path],
    enabled: Boolean(path),
    // Renewed a little before the link runs out.
    staleTime: (LINK_SECONDS - 600) * 1000,
    gcTime: (LINK_SECONDS - 300) * 1000,
    refetchInterval: (LINK_SECONDS - 600) * 1000,
    retry: 1,
    queryFn: () => signedUrl(path!),
  });
}

export async function fileContents(file: PreviewFile): Promise<Blob> {
  const local = localCopy(file);
  if (local) return local;
  const { data, error } = await createClient().storage.from(FILES_BUCKET).download(file.path!);
  if (error || !data) throw new Error("Couldn't open the file.");
  return data;
}

/** The file's bytes, for previews that read them. */
export function useFileBlob(file: PreviewFile, enabled = true) {
  return useQuery({
    queryKey: ["file-blob", file.path ?? file.id],
    enabled,
    staleTime: Infinity,
    gcTime: 5 * 60_000,
    retry: 1,
    queryFn: () => fileContents(file),
  });
}

/**
 * A ref that points an <img>, <video>, <iframe> or <a> at a blob and releases
 * it again when the element goes away.
 */
export function useBlobRef(blob: Blob | undefined, attribute: "src" | "href" = "src") {
  return useCallback(
    (node: Element | null) => {
      if (!node || !blob) return;
      const url = URL.createObjectURL(blob);
      node.setAttribute(attribute, url);
      return () => URL.revokeObjectURL(url);
    },
    [blob, attribute],
  );
}
