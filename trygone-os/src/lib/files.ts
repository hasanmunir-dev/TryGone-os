import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/types/database.types";

// Browser-side helpers for the private "org-files" bucket. Storage policies
// decide who may read, upload, replace or delete each path.

export const FILES_BUCKET = "org-files";
export const MAX_FILE_BYTES = 50 * 1024 * 1024; // matches the bucket limit

type Client = SupabaseClient<Database>;

export function formatBytes(bytes: number | null) {
  if (bytes === null) return "";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

/** Storage keys allow a limited character set; the real name is kept in the database. */
function safeName(name: string) {
  return name.normalize("NFKD").replace(/[^A-Za-z0-9._-]+/g, "-").replace(/\.{2,}/g, ".").slice(-80) || "file";
}

/** Upload into `{folder}/{random}-{name}` and return the path. */
export async function uploadOrgFile(supabase: Client, folder: string, file: File): Promise<string> {
  if (file.size > MAX_FILE_BYTES) throw new Error(`${file.name} is larger than 50 MB.`);
  const path = `${folder}/${crypto.randomUUID()}-${safeName(file.name)}`;
  const { error } = await supabase.storage.from(FILES_BUCKET).upload(path, file, { contentType: file.type || undefined });
  if (error) throw new Error(`Couldn't upload ${file.name}.`);
  return path;
}

export async function removeOrgFiles(supabase: Client, paths: string[]) {
  if (!paths.length) return;
  const { error } = await supabase.storage.from(FILES_BUCKET).remove(paths);
  if (error) console.error("[files] couldn't remove from storage", error.message);
}

function save(href: string, fileName?: string) {
  const link = document.createElement("a");
  link.href = href;
  link.rel = "noopener";
  if (fileName) link.download = fileName;
  document.body.append(link);
  link.click();
  link.remove();
}

/** Download through a short-lived signed URL, always as an attachment. */
export async function downloadOrgFile(supabase: Client, path: string, fileName: string) {
  const { data, error } = await supabase.storage.from(FILES_BUCKET).createSignedUrl(path, 60, { download: fileName });
  if (error || !data) throw new Error("Couldn't open the file.");
  save(data.signedUrl);
}

/** Save something that is already in the browser. */
export function downloadBlob(blob: Blob, fileName: string) {
  const url = URL.createObjectURL(blob);
  save(url, fileName);
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
