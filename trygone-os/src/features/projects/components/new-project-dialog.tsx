"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { PlusIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Field, FieldDescription, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Dropdown, toOptions } from "@/components/forms/dropdown";
import { Textarea } from "@/components/forms/native";
import { useServerAction } from "@/hooks/use-server-action";
import { createProject } from "../actions";
import { VISIBILITIES } from "../meta";

/** "Website redesign" → "WR"; "Mobile" → "MOBI". */
function suggestKey(name: string) {
  const words = name.toUpperCase().replace(/[^A-Z0-9 ]/g, "").split(/\s+/).filter(Boolean);
  const key = words.length > 1 ? words.map((w) => w[0]).join("") : (words[0]?.slice(0, 4) ?? "");
  return key.replace(/^[0-9]+/, "").slice(0, 10);
}

export function NewProjectDialog({ orgSlug }: { orgSlug: string }) {
  const router = useRouter();
  const { pending, run } = useServerAction();
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [customKey, setCustomKey] = useState<string | null>(null);
  const [description, setDescription] = useState("");
  const [visibility, setVisibility] = useState("private");
  const key = customKey ?? suggestKey(name);

  return (
    <>
      <Button onClick={() => setOpen(true)}>
        <PlusIcon data-icon="inline-start" /> New project
      </Button>
      <Dialog open={open} onOpenChange={(o) => !pending && setOpen(o)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>New project</DialogTitle>
            <DialogDescription>You&apos;ll be its lead. Add people and roles afterwards.</DialogDescription>
          </DialogHeader>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              run(
                () => createProject({ orgSlug, name, key, description, visibility }),
                (data) => {
                  setOpen(false);
                  if (data) router.push(`/o/${orgSlug}/projects/${data.key}/access`);
                },
              );
            }}
          >
            <FieldGroup>
              <Field>
                <FieldLabel htmlFor="p-name">Name</FieldLabel>
                <Input id="p-name" required autoFocus value={name} onChange={(e) => setName(e.target.value)} />
              </Field>
              <Field>
                <FieldLabel htmlFor="p-key">Key</FieldLabel>
                <Input
                  id="p-key"
                  required
                  maxLength={10}
                  className="uppercase sm:w-40"
                  value={key}
                  onChange={(e) => setCustomKey(e.target.value.toUpperCase())}
                />
                <FieldDescription>Prefixes task numbers, like {key || "KEY"}-1. It can&apos;t be changed later.</FieldDescription>
              </Field>
              <Field>
                <FieldLabel htmlFor="p-description">Description (optional)</FieldLabel>
                <Textarea id="p-description" value={description} onChange={(e) => setDescription(e.target.value)} />
              </Field>
              <Field>
                <FieldLabel htmlFor="p-visibility">Who can see it</FieldLabel>
                <Dropdown
                  id="p-visibility"
                  className="w-full"
                  value={visibility}
                  onChange={setVisibility}
                  options={toOptions(VISIBILITIES)}
                />
              </Field>
              <Button type="submit" disabled={pending || !name.trim() || !key}>
                {pending ? "Creating…" : "Create project"}
              </Button>
            </FieldGroup>
          </form>
        </DialogContent>
      </Dialog>
    </>
  );
}
