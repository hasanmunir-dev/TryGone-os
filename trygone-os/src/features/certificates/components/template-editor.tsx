"use client";

import { useEffect, useId, useMemo, useRef, useState, useSyncExternalStore, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Field, FieldDescription, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Dropdown } from "@/components/forms/dropdown";
import { createClient } from "@/lib/supabase/client";
import { createDesign, toImageAsset, type ImageAsset, type OrganizationData, type TemplateData } from "../designs";
import { analyzeTemplate, configurableKeys } from "../html-template";
import { DOCUMENT_TYPES, SECTIONS, type DocumentType, type SectionKey } from "../sections";
import {
  exportDimensions,
  isPageSize,
  isAutomatic,
  MAX_LENGTH,
  MAX_TEMPLATE_BYTES,
  PAGE_SIZES,
  placeholders,
  suggestVariable,
  variableList,
  type PageSize,
  type TemplateVariable,
} from "../template-model";
import { TextField } from "./inputs";

const PREVIEW_SCALE = 0.48;
const subscribe = () => () => {};

/** A stand-in picture, so image spaces show up in the preview. */
function placeholderImage(label: string): ImageAsset {
  const canvas = document.createElement("canvas");
  canvas.width = 400;
  canvas.height = 140;
  const context = canvas.getContext("2d")!;
  context.strokeStyle = "#8a8a8a";
  context.setLineDash([10, 8]);
  context.lineWidth = 4;
  context.strokeRect(4, 4, 392, 132);
  context.fillStyle = "#6a6a6a";
  context.font = "30px sans-serif";
  context.textAlign = "center";
  context.textBaseline = "middle";
  context.fillText(label.slice(0, 24), 200, 70);
  return { source: canvas, width: 400, height: 140, dataUrl: canvas.toDataURL("image/png") };
}

const SAMPLES: Record<DocumentType, string> = {
  certificate: "/certificate-template-sample.html",
  offer_letter: "/offer-letter-template-sample.html",
  experience_letter: "/experience-letter-template-sample.html",
};

/**
 * Upload an HTML template once, say what each {{variable}} is, and save it for
 * every later certificate or letter. Saved directly under row policies.
 */
export function TemplateEditor({
  section,
  orgSlug,
  organizationId,
  organization,
  orgLogo,
  template,
}: {
  section: SectionKey;
  orgSlug: string;
  organizationId: string;
  organization: OrganizationData;
  orgLogo: string | null;
  /** The template being changed; none when adding. */
  template?: TemplateData;
}) {
  const router = useRouter();
  const ids = { name: useId(), file: useId(), size: useId(), type: useId() };
  const { types, noun } = SECTIONS[section];
  const list = `/o/${orgSlug}/${section}/templates`;
  const [documentType, setDocumentType] = useState<DocumentType>(template?.documentType ?? types[0]);
  const [overflowing, setOverflowing] = useState(false);
  // The template is read with the browser's HTML parser.
  const inBrowser = useSyncExternalStore(
    subscribe,
    () => true,
    () => false,
  );
  const [name, setName] = useState(template?.name ?? "");
  const [pageSize, setPageSize] = useState<PageSize>(
    template?.pageSize ?? (section === "letters" ? "a4-portrait" : "a4-landscape"),
  );
  const [html, setHtml] = useState(template?.html ?? "");
  const [edits, setEdits] = useState<Record<string, TemplateVariable>>(() =>
    Object.fromEntries((template?.variables ?? []).map((v) => [v.key, v])),
  );
  const [logo, setLogo] = useState<ImageAsset | null>(null);
  const [previewError, setPreviewError] = useState("");
  const [saving, startSaving] = useTransition();
  const canvas = useRef<HTMLCanvasElement>(null);

  const analysis = useMemo(() => (inBrowser && html ? analyzeTemplate(html) : null), [inBrowser, html]);
  const variables = useMemo(() => {
    const found = analysis ? configurableKeys(analysis) : [];
    const keys = new Set(found.map((f) => f.key));
    // A default text may use values the HTML doesn't: ask for those too.
    for (const { key, isImage } of [...found]) {
      if (isImage) continue;
      for (const used of placeholders(edits[key]?.default ?? "")) {
        if (keys.has(used) || isAutomatic(used)) continue;
        keys.add(used);
        found.push({ key: used, isImage: false });
      }
    }
    return found.map(({ key, isImage }): TemplateVariable => {
      const variable = edits[key] ?? suggestVariable(key, isImage);
      if (isImage) return { ...variable, type: "image", default: "" };
      return variable.type === "image" ? { ...variable, type: "text" } : variable;
    });
  }, [analysis, edits]);
  const previewSize = exportDimensions(pageSize, PREVIEW_SCALE);
  const problems = analysis?.problems ?? [];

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
    if (!inBrowser || !html) return;
    let current = true;
    const timer = setTimeout(async () => {
      const design = createDesign({ pageSize, html, variables }, organization);
      const values = Object.fromEntries(
        design.fields.map((f) => [f.key, design.defaults[f.key] || `[${f.label}]`]),
      );
      const images = Object.fromEntries(
        design.imageSlots.map((s) => [s.key, s.key === design.logoKey && logo ? logo : placeholderImage(s.label)]),
      );
      const { width, height } = exportDimensions(pageSize, PREVIEW_SCALE);
      const sheet = document.createElement("canvas");
      sheet.width = width;
      sheet.height = height;
      try {
        const input = {
          values,
          images,
          recipientName: "Sample Recipient",
          certificateId: "TG-XXXX-XXXX-XXXX",
          memberNumber: 101,
        };
        const [paint] = await design.layout(input);
        await paint(sheet);
        const overflow = await design.overflows(input);
        if (!current) return;
        setOverflowing(overflow);
        canvas.current?.getContext("2d")?.drawImage(sheet, 0, 0);
        setPreviewError("");
      } catch (e) {
        if (current) setPreviewError(e instanceof Error ? e.message : "Couldn't draw the preview.");
      }
    }, 250);
    return () => {
      current = false;
      clearTimeout(timer);
    };
  }, [inBrowser, html, pageSize, variables, organization, logo]);

  async function choose(file: File) {
    if (file.size > MAX_TEMPLATE_BYTES) {
      toast.error("Choose an HTML file smaller than 3 MB.");
      return;
    }
    setPreviewError("");
    setHtml(await file.text());
    if (!name) setName(file.name.replace(/\.html?$/i, "").slice(0, 60));
  }

  function change(variable: TemplateVariable, update: Partial<TemplateVariable>) {
    setEdits((e) => ({ ...e, [variable.key]: { ...variable, ...update } }));
  }

  function save() {
    const checked = variableList.safeParse(variables);
    if (!checked.success) {
      toast.error(checked.error.issues[0]?.message ?? "Check the variables.");
      return;
    }
    startSaving(async () => {
      const supabase = createClient();
      const row = { name: name.trim(), page_size: pageSize, html, variables: checked.data };
      const { data, error } = template
        ? await supabase.from("certificate_templates").update(row).eq("id", template.id).select("id")
        : await supabase
            .from("certificate_templates")
            .insert({ ...row, organization_id: organizationId, document_type: documentType })
            .select("id");
      if (error || !data?.length) {
        toast.error(
          error?.code === "23505"
            ? "A template with that name already exists."
            : "Couldn't save the template. Check that you're allowed to manage templates.",
        );
        return;
      }
      toast.success("Template saved.");
      router.push(list);
      router.refresh();
    });
  }

  return (
    <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,5fr)_minmax(0,6fr)]">
      <div className="space-y-6">
        <Card>
          <CardHeader>
            <CardTitle className="font-serif text-xl font-normal">1. Template file</CardTitle>
            <CardDescription>
              One HTML file whose page is the {noun}. Write {"{{recipient_name}}"} and{" "}
              {section === "letters" ? "{{document_id}}" : "{{certificate_id}}"} where they belong, and any other{" "}
              {"{{variables}}"} you need.{" "}
              <a href={SAMPLES[documentType]} download className="link-underline font-medium">
                Download a sample
              </a>
              .
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <Field>
              <FieldLabel htmlFor={ids.file}>{template ? "Replace the HTML file (optional)" : "HTML file"}</FieldLabel>
              <Input
                id={ids.file}
                type="file"
                accept=".html,.htm,text/html"
                disabled={saving}
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) void choose(file);
                }}
              />
            </Field>
            {types.length > 1 ? (
              <Field>
                <FieldLabel htmlFor={ids.type}>Kind of {noun}</FieldLabel>
                <Dropdown
                  id={ids.type}
                  className="w-full"
                  value={documentType}
                  // What a template makes can't change once it is saved.
                  disabled={saving || Boolean(template)}
                  onChange={(v) => setDocumentType(v as DocumentType)}
                  options={types.map((t) => ({ value: t, label: DOCUMENT_TYPES[t] }))}
                />
              </Field>
            ) : null}
            <div className="grid gap-3 sm:grid-cols-2">
              <Field>
                <FieldLabel htmlFor={ids.name}>Template name</FieldLabel>
                <Input id={ids.name} value={name} maxLength={60} disabled={saving} onChange={(e) => setName(e.target.value)} />
                <FieldDescription>Shown as the {noun}&apos;s title, including on verification.</FieldDescription>
              </Field>
              <Field>
                <FieldLabel htmlFor={ids.size}>Page size</FieldLabel>
                <Dropdown
                  id={ids.size}
                  className="w-full"
                  value={pageSize}
                  disabled={saving}
                  onChange={(v) => isPageSize(v) && setPageSize(v)}
                  options={Object.entries(PAGE_SIZES).map(([value, p]) => ({
                    value,
                    label: `${p.label} (${p.width} × ${p.height} px)`,
                  }))}
                />
                <FieldDescription>Design the page at exactly this size.</FieldDescription>
              </Field>
            </div>
            {problems.length ? (
              <ul className="list-disc space-y-1 pl-5 text-sm text-destructive" role="alert">
                {problems.map((p) => (
                  <li key={p}>{p}</li>
                ))}
              </ul>
            ) : null}
            {analysis?.warnings.length ? (
              <ul className="list-disc space-y-1 pl-5 text-sm text-muted-foreground">
                {analysis.warnings.map((w) => (
                  <li key={w}>{w}</li>
                ))}
              </ul>
            ) : null}
          </CardContent>
        </Card>

        {analysis ? (
          <Card>
            <CardHeader>
              <CardTitle className="font-serif text-xl font-normal">2. Variables and values</CardTitle>
              <CardDescription>
                The name, ID, member ID and organization logo are filled in automatically. Describe the rest. An empty
                default for {"{{date}}"}, {"{{organization_name}}"} or {"{{organization_website}}"} uses today, your name
                and your website. A default can be whole sentences and use other values, such as{" "}
                {"\"We are pleased to offer you {{position}}.\""}
                {section === "letters"
                  ? " {{position}}, {{department}}, {{start_date}} and {{end_date}} are filled from each member's HR record."
                  : ""}
              </CardDescription>
            </CardHeader>
            <CardContent>
              {variables.length ? (
                <ul className="space-y-3">
                  {variables.map((v) => (
                    <li key={v.key} className="space-y-3 rounded-lg border p-3">
                      <code className="text-xs text-muted-foreground">{`{{${v.key}}}`}</code>
                      <div className="grid gap-3 sm:grid-cols-2">
                        <TextField
                          field={{ label: "Label", max: 60 }}
                          value={v.label}
                          disabled={saving}
                          onChange={(label) => change(v, { label })}
                        />
                        <Field>
                          <FieldLabel htmlFor={`type-${v.key}`}>Kind</FieldLabel>
                          <Dropdown
                            id={`type-${v.key}`}
                            className="w-full"
                            value={v.type}
                            disabled={saving || v.type === "image"}
                            onChange={(type) => change(v, { type: type === "long_text" ? "long_text" : "text" })}
                            options={
                              v.type === "image"
                                ? [{ value: "image", label: "Picture, chosen when generating" }]
                                : [
                                    { value: "text", label: "Short text" },
                                    { value: "long_text", label: "Long text" },
                                  ]
                            }
                          />
                        </Field>
                      </div>
                      {v.type !== "image" ? (
                        <>
                          <TextField
                            field={{ label: "Default value", max: MAX_LENGTH[v.type], multiline: v.type === "long_text" }}
                            value={v.default}
                            disabled={saving}
                            onChange={(value) => change(v, { default: value })}
                          />
                          <label className="flex items-center gap-2 text-sm">
                            <input
                              type="checkbox"
                              className="accent-primary"
                              checked={v.required}
                              disabled={saving}
                              onChange={(e) => change(v, { required: e.target.checked })}
                            />
                            Must be filled in to generate
                          </label>
                        </>
                      ) : null}
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-sm text-muted-foreground">No other variables in this template.</p>
              )}
            </CardContent>
          </Card>
        ) : null}
      </div>

      <div className="space-y-4 xl:sticky xl:top-4">
        <Card>
          <CardHeader>
            <CardTitle className="font-serif text-xl font-normal">Preview</CardTitle>
            <CardDescription>This is how the issued picture will look.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            {html ? (
              <canvas
                ref={canvas}
                width={previewSize.width}
                height={previewSize.height}
                role="img"
                aria-label="Preview of the template with sample values"
                className="mx-auto h-auto max-h-[75svh] w-auto max-w-full rounded-md border bg-card"
              />
            ) : (
              <p className="text-sm text-muted-foreground">Choose a file to see it here.</p>
            )}
            {previewError ? <p className="text-sm text-destructive">{previewError}</p> : null}
            {overflowing ? (
              <p className="text-sm text-destructive" role="alert">
                The sample text runs past the bottom of the page, which would be cut off.
              </p>
            ) : null}
            <div className="flex flex-wrap gap-2">
              <Button
                type="button"
                disabled={saving || !analysis || problems.length > 0 || name.trim().length < 2 || Boolean(previewError)}
                onClick={save}
              >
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
