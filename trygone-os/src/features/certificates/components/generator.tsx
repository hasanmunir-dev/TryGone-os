"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Field, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Dropdown } from "@/components/forms/dropdown";
import { createCertificate, discardCertificate } from "../actions";
import {
  createDesign,
  drawPages,
  exportFile,
  toImageAsset,
  type Design,
  type DesignField,
  type ImageAsset,
  type OrganizationData,
  type TemplateData,
} from "../designs";
import { pngToPdf, saveBlob } from "../download";
import { certificateFileName, MAX_NAME } from "../fields";
import { SECTIONS, type SectionKey } from "../sections";
import { BlockEditor } from "./block-editor";
import { ImagePicker, TextField } from "./inputs";
import { saveLetterTemplate } from "./save-letter";
import { Sheets } from "./sheets";

export type Recipient = {
  /** For someone typed in by hand, a temporary key starting with "new:". */
  userId: string;
  name: string;
  email: string;
  roles: string;
  memberNumber: number | null;
  /** Values from their HR record, used where "everyone" is left empty. */
  prefill?: Record<string, string>;
};

const isTypedIn = (userId: string) => userId.startsWith("new:");

type Values = Record<string, string>;
/** One person's own values. An empty one means "same as everyone". */
type Override = { recipientName?: string; values?: Values };
type Progress =
  | { state: "working" }
  | { state: "done"; code: string; file: Blob; url: string }
  | { state: "failed"; error: string };

const PREVIEW_ID = "TG-XXXX-XXXX-XXXX";
const PREVIEW_SCALE = 0.48;

/** The shared values, with one person's own on top. */
function forPerson(design: Design, shared: Values, override: Override | undefined, person: Recipient | undefined) {
  const values = { ...shared };
  for (const field of design.fields) {
    const known = person?.prefill?.[field.key];
    if (known && !values[field.key]?.trim()) values[field.key] = known;
    const own = override?.values?.[field.key];
    if (own?.trim()) values[field.key] = own;
  }
  const recipientName = (override?.recipientName ?? person?.name ?? "Recipient name").trim();
  return { values, recipientName };
}

export function CertificateGenerator({
  section,
  orgSlug,
  templates,
  template,
  organizationId,
  organization,
  orgLogo,
  people,
  initialSelected,
  driveReady,
}: {
  section: SectionKey;
  orgSlug: string;
  /** The organization's templates, to choose between. */
  templates: { id: string; name: string }[];
  template: TemplateData;
  organizationId: string;
  organization: OrganizationData;
  orgLogo: string | null;
  people: Recipient[];
  initialSelected: string[];
  driveReady: boolean;
}) {
  const router = useRouter();
  const { noun, plural } = SECTIONS[section];
  const letters = section === "letters";
  const [typedIn, setTypedIn] = useState<Recipient[]>([]);
  const [newName, setNewName] = useState("");
  const [newEmail, setNewEmail] = useState("");
  const [overflowing, setOverflowing] = useState(false);
  // This letter's own copy: changing it leaves the template as it was.
  const [letter, setLetter] = useState(template.letter);
  const design = useMemo(() => createDesign({ ...template, letter }, organization), [template, letter, organization]);
  const [selected, setSelected] = useState(initialSelected);
  const [search, setSearch] = useState("");
  const [edited, setShared] = useState<Values>({});
  // Parts added to a letter bring new values, so defaults are applied as they are read.
  const shared = useMemo<Values>(() => ({ ...design.defaults, ...edited }), [design, edited]);
  const [overrides, setOverrides] = useState<Record<string, Override>>({});
  const [savedLogo, setSavedLogo] = useState<ImageAsset | null>(null);
  const [picked, setPicked] = useState<Record<string, ImageAsset | null>>({});
  const [previewId, setPreviewId] = useState(initialSelected[0] ?? "");
  const [previewError, setPreviewError] = useState("");
  const [progress, setProgress] = useState<Record<string, Progress>>({});
  const [running, setRunning] = useState(false);
  const [sheets, setSheets] = useState<HTMLCanvasElement[]>([]);
  const [templateName, setTemplateName] = useState("");
  const [savingTemplate, setSavingTemplate] = useState(false);

  const everyone = [...typedIn, ...people];
  const byId = new Map(everyone.map((p) => [p.userId, p]));
  const chosen = selected.map((id) => byId.get(id)).filter((p) => p !== undefined);
  const previewPerson = chosen.find((p) => p.userId === previewId) ?? chosen[0];
  const preview = forPerson(design, shared, previewPerson && overrides[previewPerson.userId], previewPerson);
  const previewKey = JSON.stringify({ ...preview, memberNumber: previewPerson?.memberNumber ?? null });
  const logoKey = design.logoKey;
  const images = useMemo(
    () => (logoKey ? { ...picked, [logoKey]: picked[logoKey] ?? savedLogo } : picked),
    [picked, savedLogo, logoKey],
  );

  useEffect(() => {
    if (!orgLogo || !logoKey) return;
    let current = true;
    fetch(orgLogo)
      .then((r) => (r.ok ? r.blob() : Promise.reject(new Error())))
      .then(toImageAsset)
      .then((asset) => current && setSavedLogo(asset))
      .catch(() => toast.error("Couldn't load the organization logo. Choose a logo file instead."));
    return () => {
      current = false;
    };
  }, [orgLogo, logoKey]);

  useEffect(() => {
    let current = true;
    const data = JSON.parse(previewKey) as ReturnType<typeof forPerson> & { memberNumber: number | null };
    // Wait for typing to pause, then draw aside: a slow drawing that has been
    // overtaken never reaches the screen.
    const timer = setTimeout(async () => {
      try {
        const input = { ...data, certificateId: PREVIEW_ID, images };
        const drawn = await drawPages(design, input, PREVIEW_SCALE);
        const overflow = await design.overflows(input);
        if (!current) return;
        setOverflowing(overflow);
        setSheets(drawn);
        setPreviewError("");
      } catch (e) {
        if (current) setPreviewError(e instanceof Error ? e.message : "Couldn't draw the preview.");
      }
    }, 250);
    return () => {
      current = false;
      clearTimeout(timer);
    };
  }, [previewKey, design, images]);

  // Closing the tab halfway would leave the rest of the batch unissued.
  useEffect(() => {
    if (!running) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [running]);

  const waiting = chosen.filter((p) => progress[p.userId]?.state !== "done");
  const incomplete = waiting.flatMap((p) => {
    const { values, recipientName } = forPerson(design, shared, overrides[p.userId], p);
    const missing = design.fields.filter((f) => f.required && !values[f.key]?.trim()).map((f) => f.label.toLowerCase());
    if (recipientName.length < 2) missing.unshift("name");
    return missing.length ? [{ name: p.name, missing }] : [];
  });
  const done = chosen.length - waiting.length;
  const locked = running || done > 0;

  const query = search.trim().toLowerCase();
  const shown = everyone.filter(
    (p) => !query || `${p.name} ${p.email} ${p.roles} ${p.memberNumber ?? ""}`.toLowerCase().includes(query),
  );

  function addTypedIn() {
    const name = newName.trim();
    if (name.length < 2) return;
    const userId = `new:${crypto.randomUUID()}`;
    const email = newEmail.trim().toLowerCase();
    setTypedIn((t) => [...t, { userId, name, email, roles: email || "Not a member", memberNumber: null }]);
    setSelected((s) => [...s, userId]);
    setPreviewId(userId);
    setNewName("");
    setNewEmail("");
  }

  function toggle(userId: string, on: boolean) {
    setSelected((s) => (on ? [...s, userId] : s.filter((id) => id !== userId)));
  }

  function setOwnName(userId: string, recipientName: string) {
    setOverrides((o) => ({ ...o, [userId]: { ...o[userId], recipientName } }));
  }

  function setOwnValue(userId: string, key: string, value: string) {
    setOverrides((o) => ({ ...o, [userId]: { ...o[userId], values: { ...o[userId]?.values, [key]: value } } }));
  }

  const setValue = (key: string, value: string) => setShared((s) => ({ ...s, [key]: value }));

  function changeTemplate(id: string) {
    const params = new URLSearchParams({ template: id });
    const members = selected.filter((s) => !isTypedIn(s));
    if (members.length) params.set("people", members.join(","));
    router.replace(`/o/${orgSlug}/${section}/new?${params}`);
  }

  async function issue(person: Recipient) {
    const { values, recipientName } = forPerson(design, shared, overrides[person.userId], person);
    const input = { values, recipientName, memberNumber: person.memberNumber, images };
    // A template that can't be drawn is found before anything is recorded.
    await drawPages(design, { ...input, certificateId: PREVIEW_ID }, PREVIEW_SCALE);

    const created = await createCertificate(
      { orgSlug },
      {
        userId: isTypedIn(person.userId) ? null : person.userId,
        templateId: template.id,
        recipientName,
        recipientEmail: isTypedIn(person.userId) ? person.email : "",
        values,
      },
    );
    if (!created.ok || !created.data) throw new Error(created.ok ? "No ID was returned." : created.error);
    const { id, code } = created.data;
    try {
      // Letters are kept and handed out as PDFs.
      const file = await exportFile(design, { ...input, certificateId: code }, letters ? "pdf" : "png");
      const response = await fetch(
        `/api/certificates/upload?org=${encodeURIComponent(orgSlug)}&id=${id}&section=${section}`,
        { method: "POST", headers: { "Content-Type": file.type }, body: file },
      );
      const reply = (await response.json().catch(() => null)) as { ok: boolean; error?: string; url?: string } | null;
      if (!response.ok || !reply?.ok || !reply.url) {
        throw new Error(reply?.error ?? `The upload failed (HTTP ${response.status}).`);
      }
      return { code, file, url: reply.url };
    } catch (e) {
      // Take the unfinished record away. If that is refused, it was published.
      const removed = await discardCertificate({ orgSlug, id, section }).catch(() => null);
      const message = e instanceof Error ? e.message : `Couldn't save the ${noun}.`;
      throw new Error(removed?.ok ? message : `${message} Check the ${plural} list before trying again.`);
    }
  }

  async function generate() {
    setRunning(true);
    let issued = 0;
    // One at a time: Drive is slow, and a failure then affects one person only.
    for (const person of waiting) {
      setProgress((p) => ({ ...p, [person.userId]: { state: "working" } }));
      try {
        const result = await issue(person);
        issued++;
        setProgress((p) => ({ ...p, [person.userId]: { state: "done", ...result } }));
      } catch (e) {
        const error = e instanceof Error ? e.message : `Couldn't save the ${noun}.`;
        setProgress((p) => ({ ...p, [person.userId]: { state: "failed", error } }));
      }
    }
    setRunning(false);
    const failed = waiting.length - issued;
    if (failed) toast.error(`${failed} of ${waiting.length} couldn't be generated.`);
    else toast.success(issued === 1 ? "Generated." : `${issued} ${plural} generated.`);
    router.refresh();
  }

  function startAgain() {
    setSelected([]);
    setOverrides({});
    setProgress({});
    setTypedIn([]);
  }

  async function saveAsTemplate() {
    if (!letter) return;
    setSavingTemplate(true);
    // What was typed for everyone becomes the new template's defaults.
    const fields = { ...letter.fields };
    for (const [key, value] of Object.entries(edited)) fields[key] = { ...fields[key], default: value.slice(0, 1500) };
    const error = await saveLetterTemplate({
      organizationId,
      documentType: template.documentType,
      name: templateName,
      pageSize: template.pageSize,
      letter: { ...letter, fields },
    });
    setSavingTemplate(false);
    if (error) {
      toast.error(error);
      return;
    }
    toast.success("Saved as a template.");
    setTemplateName("");
    router.refresh();
  }

  let step = 1;
  const mainFields = design.fields.filter((f) => f.group === "main");
  const signatureFields = design.fields.filter((f) => f.group === "signature");
  const moreFields = design.fields.filter((f) => f.group === "more");

  return (
    <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,5fr)_minmax(0,6fr)]">
      <div className="min-w-0 space-y-6">
        <Card>
          <CardHeader>
            <CardTitle className="font-serif text-xl font-normal">1. Recipients</CardTitle>
            <CardDescription>{chosen.length} selected</CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            {templates.length > 1 ? (
              <Field>
                <FieldLabel htmlFor="certificate-template">Template</FieldLabel>
                <Dropdown
                  id="certificate-template"
                  className="w-full"
                  disabled={locked}
                  value={template.id}
                  onChange={changeTemplate}
                  options={templates.map((t) => ({ value: t.id, label: t.name }))}
                />
              </Field>
            ) : null}
            {letters ? (
              <form
                className="flex flex-wrap gap-2"
                onSubmit={(e) => {
                  e.preventDefault();
                  addTypedIn();
                }}
              >
                <Input
                  className="min-w-48 flex-1"
                  value={newName}
                  maxLength={MAX_NAME}
                  disabled={locked}
                  onChange={(e) => setNewName(e.target.value)}
                  placeholder="Name of someone who isn't a member"
                  aria-label="Name of someone who isn't a member"
                />
                <Input
                  className="min-w-48 flex-1"
                  type="email"
                  value={newEmail}
                  maxLength={320}
                  disabled={locked}
                  onChange={(e) => setNewEmail(e.target.value)}
                  placeholder="Their email (optional)"
                  aria-label="Their email"
                />
                <Button type="submit" variant="outline" disabled={locked || newName.trim().length < 2}>
                  Add
                </Button>
                <p className="w-full text-xs text-muted-foreground">
                  With an email, the letter appears on their profile once they join with that address.
                </p>
              </form>
            ) : null}
            <div className="flex flex-wrap gap-2">
              <Input
                className="min-w-48 flex-1"
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search by name, role or ID"
                aria-label="Search people"
              />
              <Button
                type="button"
                variant="outline"
                disabled={locked || !shown.length}
                onClick={() => setSelected((s) => [...new Set([...s, ...shown.map((p) => p.userId)])])}
              >
                Select shown
              </Button>
              <Button type="button" variant="ghost" disabled={locked || !selected.length} onClick={() => setSelected([])}>
                Clear
              </Button>
            </div>
            <ul className="max-h-72 divide-y overflow-y-auto rounded-lg border">
              {shown.map((p) => (
                <li key={p.userId}>
                  <label className="flex cursor-pointer items-center gap-3 px-3 py-2 hover:bg-muted/50">
                    <input
                      type="checkbox"
                      className="accent-primary"
                      disabled={locked}
                      checked={selected.includes(p.userId)}
                      onChange={(e) => toggle(p.userId, e.target.checked)}
                    />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-medium">{p.name}</span>
                      <span className="block truncate text-xs text-muted-foreground">{p.roles || p.email}</span>
                    </span>
                    {p.memberNumber !== null ? <Badge variant="outline">ID {p.memberNumber}</Badge> : null}
                  </label>
                </li>
              ))}
              {!shown.length ? <li className="px-3 py-4 text-sm text-muted-foreground">Nobody matches.</li> : null}
            </ul>
          </CardContent>
        </Card>

        {letter ? (
          <Card>
            <CardHeader>
              <CardTitle className="font-serif text-xl font-normal">{++step}. What the letter says</CardTitle>
              <CardDescription>
                Show, change, move or add parts. This changes these letters only, unless you save it as a template.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <BlockEditor letter={letter} disabled={running} onChange={setLetter} />
              <form
                className="flex flex-wrap gap-2 border-t pt-3"
                onSubmit={(e) => {
                  e.preventDefault();
                  void saveAsTemplate();
                }}
              >
                <Input
                  className="min-w-48 flex-1"
                  value={templateName}
                  maxLength={60}
                  disabled={running || savingTemplate}
                  onChange={(e) => setTemplateName(e.target.value)}
                  placeholder="Name for a new template"
                  aria-label="Name for a new template"
                />
                <Button type="submit" variant="outline" disabled={running || savingTemplate || templateName.trim().length < 2}>
                  {savingTemplate ? "Saving…" : "Save as template"}
                </Button>
              </form>
            </CardContent>
          </Card>
        ) : null}

        {mainFields.length || moreFields.length ? (
          <Card>
            <CardHeader>
              <CardTitle className="font-serif text-xl font-normal">{++step}. Details for everyone</CardTitle>
              <CardDescription>You can change any of these for one person below.</CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <FieldSet fields={mainFields} values={shared} disabled={running} onChange={setValue} />
              {moreFields.length ? (
                <details>
                  <summary className="cursor-pointer text-sm font-medium">
                    {letters ? "Edit the letter's text" : "All other wording"}
                  </summary>
                  {letters ? (
                    <p className="mt-2 text-xs text-muted-foreground">
                      Keep names in double braces, such as {"{{position}}"} or {"{{recipient_name}}"}: they are replaced
                      with each person&apos;s value. Empty a box to leave that text out.
                    </p>
                  ) : null}
                  <div className="mt-3">
                    <FieldSet fields={moreFields} values={shared} disabled={running} onChange={setValue} />
                  </div>
                </details>
              ) : null}
            </CardContent>
          </Card>
        ) : null}

        {design.imageSlots.length || signatureFields.length ? (
          <Card>
            <CardHeader>
              <CardTitle className="font-serif text-xl font-normal">{++step}. Signatures and images</CardTitle>
              <CardDescription>
                Pictures are drawn onto the {plural} and not stored separately.
                {template.builtinKey === "trygone-editorial"
                  ? " Without a signature image, the signatory's name is written instead."
                  : ""}
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="grid gap-4 sm:grid-cols-2">
                {design.imageSlots.map((slot) => (
                  <ImagePicker
                    key={slot.key}
                    label={slot.key === logoKey && orgLogo ? "Different logo (optional)" : slot.label}
                    hint={
                      slot.key !== logoKey
                        ? undefined
                        : orgLogo
                          ? "The organization logo is used unless you choose another."
                          : "No organization logo yet: upload one in Settings, or choose a file here."
                    }
                    picture={picked[slot.key] ?? null}
                    disabled={running}
                    load={toImageAsset}
                    onPick={(asset) => setPicked((p) => ({ ...p, [slot.key]: asset }))}
                  />
                ))}
              </div>
              <FieldSet fields={signatureFields} values={shared} disabled={running} onChange={setValue} />
            </CardContent>
          </Card>
        ) : null}

        {chosen.length ? (
          <Card>
            <CardHeader>
              <CardTitle className="font-serif text-xl font-normal">{++step}. Values per person</CardTitle>
              <CardDescription>Empty boxes use the details for everyone.</CardDescription>
            </CardHeader>
            <CardContent>
              <ul className="space-y-3">
                {chosen.map((p) => (
                  <PersonValues
                    key={p.userId}
                    person={p}
                    design={design}
                    shared={shared}
                    override={overrides[p.userId]}
                    disabled={running || progress[p.userId]?.state === "done"}
                    onFocus={() => setPreviewId(p.userId)}
                    onName={(name) => setOwnName(p.userId, name)}
                    onValue={(key, value) => setOwnValue(p.userId, key, value)}
                  />
                ))}
              </ul>
            </CardContent>
          </Card>
        ) : null}
      </div>

      <div className="min-w-0 space-y-4 xl:sticky xl:top-4">
        <Card>
          <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2">
            <CardTitle className="font-serif text-xl font-normal">Preview</CardTitle>
            {chosen.length > 1 ? (
              <Dropdown
                aria-label="Person shown in the preview"
                size="sm"
                value={previewPerson?.userId ?? ""}
                onChange={setPreviewId}
                options={chosen.map((p) => ({ value: p.userId, label: p.name }))}
              />
            ) : null}
          </CardHeader>
          <CardContent className="space-y-3">
            <Sheets sheets={sheets} label={`Preview of the ${noun} for ${preview.recipientName}`} />
            {previewError ? <p className="text-sm text-destructive">{previewError}</p> : null}
            {overflowing ? (
              <p className="text-sm text-destructive" role="alert">
                The text doesn&apos;t fit on the page, so the bottom would be cut off. Shorten it before generating.
              </p>
            ) : null}
            <p className="text-xs text-muted-foreground">The {noun} ID is assigned when you generate.</p>

            {!driveReady ? (
              <p className="text-sm text-destructive">
                Google Drive isn&apos;t set up yet. Follow docs/certificates.md, then reload this page.
              </p>
            ) : null}
            {incomplete.length ? (
              <p className="text-sm text-muted-foreground">
                Still needed: {incomplete[0].missing.join(", ")} for {incomplete[0].name}
                {incomplete.length > 1 ? ` and ${incomplete.length - 1} more` : ""}.
              </p>
            ) : null}
            <div className="flex flex-wrap gap-2">
              <Button
                type="button"
                disabled={
                  running ||
                  !driveReady ||
                  !waiting.length ||
                  incomplete.length > 0 ||
                  Boolean(previewError) ||
                  Boolean(orgLogo && logoKey && !images[logoKey])
                }
                onClick={generate}
              >
                {running
                  ? `Generating ${done + 1} of ${chosen.length}…`
                  : done && waiting.length
                    ? `Try ${waiting.length} again`
                    : waiting.length > 1
                      ? `Generate ${waiting.length} ${plural}`
                      : `Generate ${noun}`}
              </Button>
              {done && !running ? (
                <>
                  <Button type="button" variant="outline" onClick={startAgain}>
                    Start another batch
                  </Button>
                  <Link href={`/o/${orgSlug}/${section}`} className={buttonVariants({ variant: "ghost" })}>
                    All {plural}
                  </Link>
                </>
              ) : null}
            </div>
            <p className="text-xs text-muted-foreground">
              {letters
                ? "Each one is saved privately to Google Drive. Members are told in the app; send it yourself to anyone else."
                : "Each one is saved to Google Drive, where anyone with its link can open it, and its holder is told."}
            </p>
          </CardContent>
        </Card>

        {Object.keys(progress).length ? (
          <Card>
            <CardContent>
              <ul className="divide-y" aria-live="polite">
                {chosen.map((p) => {
                  const state = progress[p.userId];
                  if (!state) return null;
                  return (
                    <li key={p.userId} className="flex flex-wrap items-center gap-2 py-2">
                      <div className="min-w-0 flex-1">
                        <p className="text-sm font-medium">{p.name}</p>
                        <p className={state.state === "failed" ? "text-xs text-destructive" : "text-xs text-muted-foreground"}>
                          {state.state === "working" ? "Saving to Google Drive…" : state.state === "done" ? state.code : state.error}
                        </p>
                      </div>
                      {state.state === "done" ? (
                        <IssuedLinks
                          letters={letters}
                          person={p}
                          state={state}
                          name={forPerson(design, shared, overrides[p.userId], p).recipientName}
                        />
                      ) : null}
                    </li>
                  );
                })}
              </ul>
            </CardContent>
          </Card>
        ) : null}
      </div>
    </div>
  );
}

function IssuedLinks({
  letters,
  person,
  state,
  name,
}: {
  letters: boolean;
  person: Recipient;
  state: Extract<Progress, { state: "done" }>;
  name: string;
}) {
  const fileName = certificateFileName(name, person.memberNumber, state.code);
  // A letter's Drive file is private, so there is no link to pass on.
  if (letters) {
    return (
      <Button type="button" variant="outline" size="xs" onClick={() => saveBlob(state.file, `${fileName}.pdf`)}>
        PDF
      </Button>
    );
  }
  return (
    <div className="flex gap-1.5">
      <Button type="button" variant="outline" size="xs" onClick={() => saveBlob(state.file, `${fileName}.png`)}>
        PNG
      </Button>
      <Button
        type="button"
        variant="outline"
        size="xs"
        onClick={() =>
          pngToPdf(state.file)
            .then((pdf) => saveBlob(pdf, `${fileName}.pdf`))
            .catch(() => toast.error("Couldn't create the PDF."))
        }
      >
        PDF
      </Button>
      <a href={state.url} target="_blank" rel="noopener noreferrer" className={buttonVariants({ variant: "ghost", size: "xs" })}>
        Drive
      </a>
    </div>
  );
}

function FieldSet({
  fields,
  values,
  disabled,
  onChange,
}: {
  fields: DesignField[];
  values: Values;
  disabled: boolean;
  onChange: (key: string, value: string) => void;
}) {
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      {fields.map((f) => (
        <div key={f.key} className={f.multiline ? "sm:col-span-2" : undefined}>
          <TextField field={f} value={values[f.key] ?? ""} disabled={disabled} onChange={(v) => onChange(f.key, v)} />
        </div>
      ))}
    </div>
  );
}

function PersonValues({
  person,
  design,
  shared,
  override,
  disabled,
  onFocus,
  onName,
  onValue,
}: {
  person: Recipient;
  design: Design;
  shared: Values;
  override: Override | undefined;
  disabled: boolean;
  onFocus: () => void;
  onName: (name: string) => void;
  onValue: (key: string, value: string) => void;
}) {
  // The rest is only built when asked for: a big batch has many people.
  const [more, setMore] = useState(false);
  const first = design.fields.filter((f) => design.primary.includes(f.key));
  const rest = design.fields.filter((f) => !design.primary.includes(f.key));
  const field = (f: DesignField) => (
    <TextField
      key={f.key}
      field={f}
      value={override?.values?.[f.key] ?? ""}
      placeholder={shared[f.key]?.trim() ? shared[f.key] : person.prefill?.[f.key]}
      disabled={disabled}
      onChange={(v) => onValue(f.key, v)}
    />
  );

  return (
    <li className="space-y-3 rounded-lg border p-3" onFocus={onFocus}>
      <div className="flex items-center justify-between gap-2">
        <p className="text-sm font-medium">
          {person.name}
          {person.memberNumber !== null ? <span className="text-muted-foreground"> · ID {person.memberNumber}</span> : null}
        </p>
        {rest.length ? (
          <Button type="button" variant="ghost" size="xs" aria-expanded={more} onClick={() => setMore((m) => !m)}>
            {more ? "Fewer values" : "More values"}
          </Button>
        ) : null}
      </div>
      <div className="grid gap-3 sm:grid-cols-3">
        <TextField
          field={{ label: "Name as written", max: MAX_NAME }}
          value={override?.recipientName ?? person.name}
          disabled={disabled}
          onChange={onName}
        />
        {first.map(field)}
      </div>
      {more ? <div className="grid gap-3 sm:grid-cols-2">{rest.map(field)}</div> : null}
    </li>
  );
}
