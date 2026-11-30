"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { PaperclipIcon } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Attachments } from "@/components/files/attachments";
import { rememberUpload } from "@/components/files/file-data";
import { createClient } from "@/lib/supabase/client";
import { removeOrgFiles, uploadOrgFile } from "@/lib/files";

type TaskFile = {
  id: string;
  storage_path: string;
  file_name: string;
  mime_type: string | null;
  size_bytes: number | null;
  uploaded_by: string | null;
};

/**
 * Task files go straight from the browser to storage; policies allow anyone
 * who can see the task to add one, and its uploader or a project lead to
 * remove it.
 */
export function TaskAttachments({
  organizationId,
  projectId,
  taskId,
  userId,
  canManage,
  files,
  canUpload,
}: {
  /** False for clients: they download task files but don't add them. */
  canUpload: boolean;
  organizationId: string;
  projectId: string;
  taskId: string;
  userId: string;
  canManage: boolean;
  files: TaskFile[];
}) {
  const router = useRouter();
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);

  async function upload(list: FileList) {
    setBusy(true);
    const supabase = createClient();
    for (const file of Array.from(list)) {
      try {
        const path = await uploadOrgFile(supabase, `${organizationId}/tasks/${taskId}`, file);
        rememberUpload(path, file);
        const { error } = await supabase.from("task_attachments").insert({
          task_id: taskId,
          project_id: projectId,
          organization_id: organizationId,
          uploaded_by: userId,
          storage_path: path,
          file_name: file.name,
          mime_type: file.type || null,
          size_bytes: file.size,
        });
        if (error) {
          await removeOrgFiles(supabase, [path]);
          throw new Error(`Couldn't attach ${file.name}.`);
        }
      } catch (e) {
        toast.error(e instanceof Error ? e.message : "Upload failed.");
      }
    }
    setBusy(false);
    router.refresh();
  }

  async function remove(file: TaskFile) {
    if (!window.confirm(`Delete ${file.file_name}?`)) return;
    const supabase = createClient();
    const { data, error } = await supabase.from("task_attachments").delete().eq("id", file.id).select("id");
    if (error || !data.length) {
      toast.error("You can't delete this file.");
      return;
    }
    await removeOrgFiles(supabase, [file.storage_path]);
    router.refresh();
  }

  return (
    <section className="space-y-2">
      <h3 className="font-serif text-xl">Files</h3>
      <Attachments
        variant="grid"
        files={files.map((f) => ({ id: f.id, path: f.storage_path, name: f.file_name, mime: f.mime_type, size: f.size_bytes }))}
        canRemove={(shown) => canManage || (canUpload && files.some((f) => f.id === shown.id && f.uploaded_by === userId))}
        onRemove={(shown) => {
          const file = files.find((f) => f.id === shown.id);
          if (file) void remove(file);
        }}
      />
      {canUpload ? (
        <>
          <input
            ref={input}
            type="file"
            multiple
            className="sr-only"
            aria-label="Attach files"
            onChange={(e) => {
              if (e.target.files?.length) void upload(e.target.files);
              e.target.value = "";
            }}
          />
          <Button type="button" variant="outline" size="sm" disabled={busy} onClick={() => input.current?.click()}>
            <PaperclipIcon /> {busy ? "Uploading…" : "Attach files"}
          </Button>
          <span className="ml-2 text-xs text-muted-foreground">Up to 50 MB each.</span>
        </>
      ) : !files.length ? (
        <p className="text-sm text-muted-foreground">No files.</p>
      ) : null}
    </section>
  );
}
