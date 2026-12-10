"use client";

import { useEffect, useId, useMemo, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Dropdown } from "@/components/forms/dropdown";
import { Textarea } from "@/components/forms/native";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Field, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { createDesign, drawPages, toImageAsset, type ImageAsset, type OrganizationData, type TemplateData } from "../designs";
import { letterVariables, type FieldSettings, type LetterDocument, type Theme } from "../letter-model";
import { STARTERS } from "../letter-starters";
import { DOCUMENT_TYPES, type DocumentType } from "../sections";
import { isPageSize, PAGE_SIZES, type PageSize } from "../template-model";
import { BlockEditor } from "./block-editor";
import { saveLetterTemplate } from "./save-letter";
import { Sheets } from "./sheets";

const PREVIEW_SCALE = 0.48;

/** Build a letter template from blocks. */
export function LetterBuilder({
  orgSlug,
  organizationId,
  organization,
  orgLogo,
  theme,
  template,
}: {
  orgSlug: string;
  organizationId: string;
  organization: OrganizationData;
  orgLogo: string | null;
  theme: Theme;
  /** The template being changed; none when adding. */
  template?: TemplateData;
}) {
  const router = useRouter();
  const ids = { name: useId(), start: useId(), size: useId(), contact: useId(), left: useId(), right: useId() };
  const list = `/o/${orgSlug}/letters/templates`;
  const [starter, setStarter] = useState(STARTERS[0].key);
  const [documentType, setDocumentType] = useState<DocumentType>(template?.documentType ?? STARTERS[0].type);
  const [letter, setLetter] = useState<LetterDocument>(() => template?.letter ?? STARTERS[0].make(theme));
  const [name, setName] = useState(template?.name ?? "");
  const [pageSize, setPageSize] = useState<PageSize>(template?.pageSize ?? "a4-portrait");
  const [logo, setLogo] = useState<ImageAsset | null>(null);
  const [sheets, setSheets] = useState<HTMLCanvasElement[]>([]);
  const [previewError, setPreviewError] = useState("");
  const [saving, startSaving] = useTransition();
  const variables = useMemo(() => letterVariables(letter).filter((v) => v.type !== "image"), [letter]);

  useEffect(() => {
    if (!orgLogo) return;
    let current = true;
    fetch(orgLogo)
      .then((r) => (r.ok ? r.blob() : Promise.reject(new Error())))
      .then(toImageAsset)
      .then((asset) => current && setLogo(asset))
      .catch(() => {});
    return () => {
      current = false;
    };
  }, [orgLogo]);

  useEffect(() => {
    let current = true;
    const timer = setTimeout(async () => {
      const design = createDesign({ pageSize, html: "", variables: [], letter }, organization);
      // Values not given yet are shown by their name.
      const values = Object.fromEntries(design.fields.map((f) => [f.key, design.defaults[f.key] || `[${f.label}]`]));
      try {
        const drawn = await drawPages(
          design,
          {
            values,
            images: { organization_logo: logo },
            recipientName: "Sample Recipient",
            certificateId: "TG-XXXX-XXXX-XXXX",
            memberNumber: 101,
          },
          PREVIEW_SCALE,
        );
        if (!current) return;
        setSheets(drawn);
        setPreviewError("");
      } catch (e) {
        if (current) setPreviewError(e instanceof Error ? e.message : "Couldn't draw the preview.");
      }
    }, 400);
    return () => {
      current = false;
      clearTimeout(timer);
    };
  }, [letter, pageSize, organization, logo]);

  function startFrom(key: string) {
    const chosen = STARTERS.find((s) => s.key === key);
    if (!chosen) return;
    setStarter(key);
    setDocumentType(chosen.type);
    setLetter(chosen.make(theme));
  }

  const setField = (key: string, update: FieldSettings) =>
    setLetter((l) => ({ ...l, fields: { ...l.fields, [key]: { ...l.fields[key], ...update } } }));

  function save() {
    startSaving(async () => {
      const error = await saveLetterTemplate({ id: template?.id, organizationId, documentType, name, pageSize, letter });
      if (error) {
        toast.error(error);
        return;
      }
      toast.success("Template saved.");
      router.push(list);
      router.refresh();
    });
  }

  return (
    <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,6fr)_minmax(0,5fr)]">
      <div className="min-w-0 space-y-6">
        <Card>
          <CardHeader>
            <CardTitle className="font-serif text-xl font-normal">1. Template</CardTitle>
            {template ? null : (
              <CardDescription>
                Start from a ready letter and change it, or{" "}
                <Link href={`${list}/add?upload=1`} className="link-underline font-medium">
                  upload an HTML file
                </Link>{" "}
                of your own.
              </CardDescription>
            )}
          </CardHeader>
          <CardContent className="grid gap-3 sm:grid-cols-2">
            {template ? (
              <p className="text-sm text-muted-foreground sm:col-span-2">{DOCUMENT_TYPES[template.documentType]}</p>
            ) : (
              <Field className="sm:col-span-2">
                <FieldLabel htmlFor={ids.start}>Start from (replaces what is below)</FieldLabel>
                <Dropdown
                  id={ids.start}
                  className="w-full"
                  disabled={saving}
                  value={starter}
                  onChange={startFrom}
                  options={STARTERS.map((s) => ({ value: s.key, label: s.name }))}
                />
              </Field>
            )}
            <Field>
              <FieldLabel htmlFor={ids.name}>Template name</FieldLabel>
              <Input id={ids.name} value={name} maxLength={60} disabled={saving} onChange={(e) => setName(e.target.value)} />
            </Field>
            <Field>
              <FieldLabel htmlFor={ids.size}>Page size</FieldLabel>
              <Dropdown
                id={ids.size}
                className="w-full"
                value={pageSize}
                disabled={saving}
                onChange={(v) => isPageSize(v) && setPageSize(v)}
                options={Object.entries(PAGE_SIZES).map(([value, p]) => ({ value, label: p.label }))}
              />
            </Field>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="font-serif text-xl font-normal">2. Content</CardTitle>
            <CardDescription>Long letters continue on as many pages as they need.</CardDescription>
          </CardHeader>
          <CardContent>
            <BlockEditor letter={letter} disabled={saving} onChange={setLetter} />
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="font-serif text-xl font-normal">3. Header and footer</CardTitle>
            <CardDescription>The header is on every page. The footer is on the last page only.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            <Field>
              <FieldLabel htmlFor={ids.contact}>Lines under your organization&apos;s name</FieldLabel>
              <Textarea
                id={ids.contact}
                value={letter.contact}
                maxLength={600}
                disabled={saving}
                onChange={(e) => setLetter((l) => ({ ...l, contact: e.target.value }))}
              />
            </Field>
            <div className="grid gap-3 sm:grid-cols-2">
              {(["left", "right"] as const).map((side) => (
                <Field key={side}>
                  <FieldLabel htmlFor={ids[side]}>Footer, {side}</FieldLabel>
                  <Input
                    id={ids[side]}
                    value={letter.footer[side]}
                    maxLength={300}
                    disabled={saving}
                    onChange={(e) => setLetter((l) => ({ ...l, footer: { ...l.footer, [side]: e.target.value } }))}
                  />
                </Field>
              ))}
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="font-serif text-xl font-normal">4. Values</CardTitle>
            <CardDescription>
              Every {"{{value}}"} the letter uses. All of them can be changed while generating. The name, ID and member ID
              are filled in automatically; {"{{position}}"}, {"{{department}}"}, {"{{start_date}}"} and {"{{end_date}}"}{" "}
              come from a member&apos;s HR record.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <ul className="space-y-2">
              {variables.map((v) => (
                <li key={v.key} className="grid items-center gap-2 rounded-lg border p-2 sm:grid-cols-2">
                  <code className="truncate text-xs text-muted-foreground sm:col-span-2">{`{{${v.key}}}`}</code>
                  <Input
                    aria-label={`Label for ${v.key}`}
                    value={letter.fields[v.key]?.label ?? v.label}
                    maxLength={60}
                    disabled={saving}
                    onChange={(e) => setField(v.key, { label: e.target.value })}
                  />
                  <Input
                    aria-label={`Default for ${v.key}`}
                    placeholder="Default value"
                    value={v.default}
                    maxLength={1500}
                    disabled={saving}
                    onChange={(e) => setField(v.key, { default: e.target.value })}
                  />
                  <div className="flex gap-4 text-xs sm:col-span-2">
                    {(
                      [
                        ["required", "Must be filled in", v.required],
                        ["long", "Long text", v.type === "long_text"],
                      ] as const
                    ).map(([key, label, on]) => (
                      <label key={key} className="flex items-center gap-1.5">
                        <input
                          type="checkbox"
                          className="accent-primary"
                          checked={on}
                          disabled={saving}
                          onChange={(e) => setField(v.key, { [key]: e.target.checked })}
                        />
                        {label}
                      </label>
                    ))}
                  </div>
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>
      </div>

      <div className="min-w-0 space-y-4 xl:sticky xl:top-4">
        <Card>
          <CardHeader>
            <CardTitle className="font-serif text-xl font-normal">Preview</CardTitle>
            <CardDescription>This is how the issued letter will look.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            <Sheets sheets={sheets} label="Preview of the template with sample values" />
            {previewError ? <p className="text-sm text-destructive">{previewError}</p> : null}
            <div className="flex flex-wrap gap-2">
              <Button type="button" disabled={saving || name.trim().length < 2 || Boolean(previewError)} onClick={save}>
                {saving ? "Saving…" : "Save template"}
              </Button>
              <Link href={list} className={buttonVariants({ variant: "ghost" })}>
                Cancel
              </Link>
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
