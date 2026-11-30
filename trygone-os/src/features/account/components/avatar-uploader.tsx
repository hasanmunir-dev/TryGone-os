"use client";

import { useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { CameraIcon, Trash2Icon } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { UserAvatar } from "@/components/shell/user-avatar";
import { profileChanged } from "@/lib/data/invalidate";
import { createClient } from "@/lib/supabase/client";

const BUCKET = "avatars";
const SIZE = 512;
const MAX_SOURCE_BYTES = 15 * 1024 * 1024;

/** The middle square of the picture, small enough for the bucket's 2 MB limit. */
async function toAvatar(file: File): Promise<Blob> {
  // Photos from phones carry their rotation separately.
  const image = await createImageBitmap(file, { imageOrientation: "from-image" });
  const side = Math.min(image.width, image.height);
  const size = Math.min(SIZE, side);
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = size;
  const context = canvas.getContext("2d");
  if (!context) throw new Error("This browser can't prepare the picture.");
  context.imageSmoothingQuality = "high";
  context.drawImage(image, (image.width - side) / 2, (image.height - side) / 2, side, side, 0, 0, size, size);
  image.close();
  return new Promise((resolve, reject) =>
    // Browsers that can't write WebP give a PNG instead.
    canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error("Couldn't read that picture."))), "image/webp", 0.9),
  );
}

/** Everyone changes their own picture; storage policies allow only their folder. */
export function AvatarUploader({
  userId,
  name,
  email,
  avatarPath,
}: {
  userId: string;
  name: string | null;
  email: string;
  avatarPath: string | null;
}) {
  const router = useRouter();
  const input = useRef<HTMLInputElement>(null);
  const [pending, startTransition] = useTransition();
  const [shown, setShown] = useState({ saved: avatarPath, path: avatarPath });
  // Follow the server once it has newer data.
  const path = shown.saved === avatarPath ? shown.path : avatarPath;

  async function save(next: string | null) {
    const supabase = createClient();
    const { data, error } = await supabase.from("profiles").update({ avatar_path: next }).eq("id", userId).select("id");
    if (error || !data?.length) throw new Error("Couldn't save your picture.");
    // The previous file is no longer used.
    if (path) await supabase.storage.from(BUCKET).remove([path]);
    setShown({ saved: avatarPath, path: next });
    await profileChanged();
    router.refresh();
  }

  const run = (work: () => Promise<void>, done: string) =>
    startTransition(async () => {
      try {
        await work();
        toast.success(done);
      } catch (e) {
        toast.error(e instanceof Error ? e.message : "Couldn't save your picture.");
      }
    });

  function upload(file: File) {
    if (file.size > MAX_SOURCE_BYTES) return void toast.error("Choose a picture smaller than 15 MB.");
    run(async () => {
      const picture = await toAvatar(file).catch(() => {
        throw new Error("Couldn't read that picture. Use a JPEG, PNG or WebP file.");
      });
      const next = `${userId}/${crypto.randomUUID()}.${picture.type === "image/webp" ? "webp" : "png"}`;
      const supabase = createClient();
      const { error } = await supabase.storage
        .from(BUCKET)
        .upload(next, picture, { contentType: picture.type, cacheControl: "31536000" });
      if (error) throw new Error("Couldn't upload your picture.");
      await save(next).catch(async (e) => {
        await supabase.storage.from(BUCKET).remove([next]);
        throw e;
      });
    }, "Picture updated");
  }

  return (
    <div className="flex flex-wrap items-center gap-5">
      <UserAvatar name={name} email={email} path={path} className="size-24 text-2xl" />
      <div className="space-y-2">
        <div className="flex flex-wrap gap-2">
          <input
            ref={input}
            type="file"
            accept="image/png,image/jpeg,image/webp"
            className="sr-only"
            aria-label="Profile picture"
            onChange={(e) => {
              const file = e.target.files?.[0];
              e.target.value = "";
              if (file) upload(file);
            }}
          />
          <Button type="button" variant="outline" disabled={pending} onClick={() => input.current?.click()}>
            <CameraIcon data-icon="inline-start" /> {pending ? "Saving…" : path ? "Change photo" : "Upload photo"}
          </Button>
          {path ? (
            <Button type="button" variant="ghost" disabled={pending} onClick={() => run(() => save(null), "Picture removed")}>
              <Trash2Icon data-icon="inline-start" /> Remove
            </Button>
          ) : null}
        </div>
        <p className="text-xs text-muted-foreground">JPEG, PNG or WebP. The middle of the picture is used.</p>
      </div>
    </div>
  );
}
