"use client";

import { useId, useRef } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Field, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/forms/native";
import type { DesignField, ImageAsset } from "../designs";

// Inputs shared by the certificate generator and the template editor.

const MAX_IMAGE_BYTES = 8 * 1024 * 1024;
const IMAGE_TYPES = "image/png,image/jpeg,image/webp";

export function TextField({
  field,
  value,
  placeholder,
  disabled,
  onChange,
}: {
  field: Pick<DesignField, "label" | "max" | "multiline">;
  value: string;
  placeholder?: string;
  disabled?: boolean;
  onChange: (value: string) => void;
}) {
  const id = useId();
  const common = { id, value, placeholder, disabled, maxLength: field.max };
  return (
    <Field>
      <FieldLabel htmlFor={id}>{field.label}</FieldLabel>
      {field.multiline ? (
        <Textarea {...common} onChange={(e) => onChange(e.target.value)} />
      ) : (
        <Input {...common} onChange={(e) => onChange(e.target.value)} />
      )}
    </Field>
  );
}

export function ImagePicker({
  label,
  hint,
  picture,
  disabled,
  load,
  onPick,
}: {
  label: string;
  hint?: string;
  picture: ImageAsset | null;
  disabled: boolean;
  load: (file: File) => Promise<ImageAsset>;
  onPick: (picture: ImageAsset | null) => void;
}) {
  const id = useId();
  const input = useRef<HTMLInputElement>(null);

  async function pick(file: File) {
    if (file.size > MAX_IMAGE_BYTES) {
      toast.error("Choose an image smaller than 8 MB.");
      return;
    }
    try {
      onPick(await load(file));
    } catch {
      toast.error("Couldn't read that image. Use a PNG, JPEG or WebP file.");
    }
  }

  return (
    <Field>
      <FieldLabel htmlFor={id}>{label}</FieldLabel>
      <div className="flex items-center gap-2">
        <Input
          ref={input}
          id={id}
          type="file"
          accept={IMAGE_TYPES}
          disabled={disabled}
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (file) void pick(file);
          }}
        />
        {picture ? (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            disabled={disabled}
            onClick={() => {
              onPick(null);
              if (input.current) input.current.value = "";
            }}
          >
            Remove
          </Button>
        ) : null}
      </div>
      {hint ? <p className="text-xs text-muted-foreground">{hint}</p> : null}
    </Field>
  );
}
