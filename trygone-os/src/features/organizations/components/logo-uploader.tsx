"use client";

import { useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { ImageUpIcon, Trash2Icon } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { OrgMark } from "@/components/shell/org-mark";
import { organizationChanged } from "@/lib/data/invalidate";
import { createClient } from "@/lib/supabase/client";

const BUCKET = "org-logos";
const SIZE = 256; // shown at 32 px, so sharp on any screen
const MAX_SOURCE_BYTES = 8 * 1024 * 1024;

/** Fit the picture into a small square PNG, keeping its shape and transparency. */
async function toLogo(file: File): Promise<Blob> {
  const image = await createImageBitmap(file);
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = SIZE;
  const context = canvas.getContext("2d");
  if (!context) throw new Error("This browser can't prepare the image.");
  const scale = Math.min(SIZE / image.width, SIZE / image.height);
  const width = image.width * scale;
  const height = image.height * scale;
  context.imageSmoothingQuality = "high";
  context.drawImage(image, (SIZE - width) / 2, (SIZE - height) / 2, width, height);
  image.close();
  return new Promise((resolve, reject) =>
    canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error("Couldn't read that image."))), "image/png"),
  );
}

/** Direct upload and update under RLS: both need org.manage. */
export function LogoUploader({
  organizationId,
  orgSlug,
  name,
  logoPath,
  canEdit,
}: {
  organizationId: string;
  orgSlug: string;
  name: string;
  logoPath: string | null;
  canEdit: boolean;
}) {
  const router = useRouter();
  const input = useRef<HTMLInputElement>(null);
  const [pending, startTransition] = useTransition();
  const [shown, setShown] = useState({ saved: logoPath, path: logoPath });
  // Follow the server once it has newer data.
  const path = shown.saved === logoPath ? shown.path : logoPath;

  async function save(next: string | null) {
    const supabase = createClient();
    const { data, error } = await supabase
      .from("organizations")
      .update({ logo_path: next })
      .eq("id", organizationId)
      .select("id");
    if (error || !data?.length) throw new Error("You don't have permission to change the logo.");
    // The previous file is no longer used.
    if (path) await supabase.storage.from(BUCKET).remove([path]);
    setShown({ saved: logoPath, path: next });
    await organizationChanged(orgSlug);
    router.refresh();
  }

  const run = (work: () => Promise<void>, done: string) =>
    startTransition(async () => {
      try {
        await work();
        toast.success(done);
      } catch (e) {
        toast.error(e instanceof Error ? e.message : "Couldn't save the logo.");
      }
    });

  function upload(file: File) {
    if (file.size > MAX_SOURCE_BYTES) {
      toast.error("Choose an image smaller than 8 MB.");
      return;
    }
    run(async () => {
      const logo = await toLogo(file).catch(() => {
        throw new Error("Couldn't read that image. Use a PNG, JPEG or WebP file.");
      });
      const next = `${organizationId}/logo-${crypto.randomUUID()}.png`;
      const { error } = await createClient()
        .storage.from(BUCKET)
        .upload(next, logo, { contentType: "image/png", cacheControl: "31536000" });
      if (error) {
        throw new Error(
          /bucket not found/i.test(error.message)
            ? "Logo storage isn't set up yet: apply migration 20261129000800."
            : "Couldn't upload the logo.",
        );
      }
      await save(next);
    }, "Logo updated");
  }

  return (
    <div className="flex flex-wrap items-center gap-4">
      <OrgMark name={name} logoPath={path} className="size-16 rounded-lg border text-2xl" />
      {canEdit ? (
        <div className="space-y-2">
          <div className="flex flex-wrap gap-2">
            <input
              ref={input}
              type="file"
              accept="image/png,image/jpeg,image/webp"
              className="sr-only"
              aria-label="Logo file"
              onChange={(e) => {
                const file = e.target.files?.[0];
                e.target.value = "";
                if (file) upload(file);
              }}
            />
            <Button type="button" variant="outline" disabled={pending} onClick={() => input.current?.click()}>
              <ImageUpIcon data-icon="inline-start" /> {pending ? "Saving…" : path ? "Change logo" : "Upload logo"}
            </Button>
            {path ? (
              <Button type="button" variant="ghost" disabled={pending} onClick={() => run(() => save(null), "Logo removed")}>
                <Trash2Icon data-icon="inline-start" /> Remove
              </Button>
            ) : null}
          </div>
          <p className="text-xs text-muted-foreground">PNG, JPEG or WebP. A square picture works best.</p>
        </div>
      ) : (
        <p className="text-sm text-muted-foreground">Only people who manage the organization can change the logo.</p>
      )}
    </div>
  );
}
