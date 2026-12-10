"use client";

import { useState } from "react";
import { ArrowDownIcon, ArrowUpIcon, CopyIcon, PlusIcon, Trash2Icon, XIcon } from "lucide-react";
import { Dropdown } from "@/components/forms/dropdown";
import { Textarea } from "@/components/forms/native";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { BLOCK_NAMES, newBlock, visibleBlocks, type Block, type BlockType, type LetterDocument } from "../letter-model";
import { labelFor, placeholders } from "../template-model";

// The parts of a letter: show or leave out, change, move and add.

const TYPES = Object.entries(BLOCK_NAMES) as [BlockType, string][];

function summary(b: Block) {
  const plain = (text: string) => text.replaceAll("**", "").replace(/\s+/g, " ").trim();
  switch (b.type) {
    case "heading":
    case "text":
      return plain(b.text);
    case "table":
      return plain(b.rows.map((r) => r[0]).join(", "));
    case "reference":
      return plain(`${b.left} · ${b.right}`);
    case "signatures":
      return plain(b.columns.map((c) => c.name || c.caption).join(" · "));
    default:
      return "";
  }
}

export function BlockEditor({
  letter,
  disabled,
  onChange,
}: {
  letter: LetterDocument;
  disabled: boolean;
  onChange: (letter: LetterDocument) => void;
}) {
  const [open, setOpen] = useState("");
  const { blocks } = letter;
  const { hidden } = visibleBlocks(blocks);
  const keys = [
    ...new Set([...Object.keys(letter.fields), ...blocks.flatMap((b) => placeholders(JSON.stringify(b)))]),
  ];

  const set = (next: Block[]) => onChange({ ...letter, blocks: next });
  const change = (block: Block) => set(blocks.map((b) => (b.id === block.id ? block : b)));
  const insert = (at: number, block: Block) => {
    set([...blocks.slice(0, at), block, ...blocks.slice(at)]);
    setOpen(block.id);
  };
  const move = (from: number, to: number) => {
    const next = [...blocks];
    next.splice(to, 0, ...next.splice(from, 1));
    set(next);
  };

  const adder = (at: number, label: string) => (
    <div className="flex flex-wrap items-center gap-1">
      <span className="mr-1 text-xs text-muted-foreground">{label}</span>
      {TYPES.map(([type, name]) => (
        <Button
          key={type}
          type="button"
          variant="outline"
          size="xs"
          disabled={disabled || blocks.length >= 120}
          onClick={() => insert(at, newBlock(type, crypto.randomUUID()))}
        >
          <PlusIcon data-icon="inline-start" /> {name}
        </Button>
      ))}
    </div>
  );

  return (
    <div className="space-y-3">
      <p className="text-xs text-muted-foreground">
        Untick a part to leave it out; unticking a heading leaves out its whole section. Write {"{{name}}"} wherever a
        value should be filled in, **text** for bold, and start a line with - or 1. for a list.
      </p>
      <ol className="max-h-[32rem] space-y-1.5 overflow-y-auto pr-1">
        {blocks.map((b, i) => {
          const expanded = open === b.id;
          const name = b.type === "heading" && b.level === 1 ? "Title" : BLOCK_NAMES[b.type];
          return (
            <li key={b.id} className={cn("rounded-lg border", b.type === "heading" && "bg-muted/40")}>
              <div className="flex items-center gap-2 px-2 py-1">
                <input
                  type="checkbox"
                  className="accent-primary"
                  aria-label={`Include ${name.toLowerCase()} ${summary(b)}`}
                  checked={b.shown}
                  disabled={disabled}
                  onChange={(e) => change({ ...b, shown: e.target.checked })}
                />
                <button
                  type="button"
                  className={cn("flex min-w-0 flex-1 items-center gap-2 text-left", hidden.has(b.id) && "opacity-50")}
                  aria-expanded={expanded}
                  onClick={() => setOpen(expanded ? "" : b.id)}
                >
                  <span className="shrink-0 text-xs text-muted-foreground">{name}</span>
                  <span className="truncate text-sm">{summary(b)}</span>
                </button>
                <Button type="button" variant="ghost" size="icon-xs" aria-label="Move up" disabled={disabled || i === 0} onClick={() => move(i, i - 1)}>
                  <ArrowUpIcon />
                </Button>
                <Button type="button" variant="ghost" size="icon-xs" aria-label="Move down" disabled={disabled || i === blocks.length - 1} onClick={() => move(i, i + 1)}>
                  <ArrowDownIcon />
                </Button>
              </div>
              {expanded ? (
                <div className="space-y-3 border-t p-3">
                  <BlockFields block={b} disabled={disabled} onChange={change} />
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-xs text-muted-foreground">Show</span>
                    <Dropdown
                      aria-label="When to show this part"
                      size="sm"
                      disabled={disabled}
                      value={b.when ?? "always"}
                      onChange={(v) => change({ ...b, when: v === "always" ? undefined : v })}
                      options={[
                        { value: "always", label: "Always" },
                        ...keys.map((k) => ({ value: k, label: `Only when "${letter.fields[k]?.label ?? labelFor(k)}" is filled` })),
                      ]}
                    />
                    <span className="flex-1" />
                    <Button type="button" variant="ghost" size="xs" disabled={disabled || blocks.length >= 120} onClick={() => insert(i + 1, { ...structuredClone(b), id: crypto.randomUUID() })}>
                      <CopyIcon data-icon="inline-start" /> Copy
                    </Button>
                    <Button type="button" variant="ghost" size="xs" disabled={disabled} onClick={() => set(blocks.filter((x) => x.id !== b.id))}>
                      <Trash2Icon data-icon="inline-start" /> Delete
                    </Button>
                  </div>
                  {adder(i + 1, "Add below:")}
                </div>
              ) : null}
            </li>
          );
        })}
      </ol>
      {adder(blocks.length, "Add at the end:")}
    </div>
  );
}

function BlockFields({
  block,
  disabled,
  onChange,
}: {
  block: Block;
  disabled: boolean;
  onChange: (block: Block) => void;
}) {
  switch (block.type) {
    case "heading":
      return (
        <div className="flex flex-wrap gap-2">
          <Input
            className="min-w-48 flex-1"
            aria-label="Heading"
            value={block.text}
            maxLength={300}
            disabled={disabled}
            onChange={(e) => onChange({ ...block, text: e.target.value })}
          />
          <Dropdown
            aria-label="Heading size"
            disabled={disabled}
            value={String(block.level)}
            onChange={(v) => onChange({ ...block, level: v === "1" ? 1 : 2 })}
            options={[
              { value: "1", label: "Title" },
              { value: "2", label: "Section heading" },
            ]}
          />
        </div>
      );
    case "text":
      return (
        <Textarea
          aria-label="Text"
          className="min-h-32"
          value={block.text}
          maxLength={10000}
          disabled={disabled}
          onChange={(e) => onChange({ ...block, text: e.target.value })}
        />
      );
    case "reference":
      return (
        <div className="grid gap-2 sm:grid-cols-2">
          {(["left", "right"] as const).map((side) => (
            <Input
              key={side}
              aria-label={side === "left" ? "Left side" : "Right side"}
              value={block[side]}
              maxLength={300}
              disabled={disabled}
              onChange={(e) => onChange({ ...block, [side]: e.target.value })}
            />
          ))}
        </div>
      );
    case "table":
      return <TableFields block={block} disabled={disabled} onChange={onChange} />;
    case "signatures": {
      const columns = block.columns;
      const setColumn = (i: number, update: Partial<(typeof columns)[number]>) =>
        onChange({ ...block, columns: columns.map((c, j) => (j === i ? { ...c, ...update } : c)) });
      return (
        <div className="space-y-2">
          {columns.map((c, i) => (
            <div key={i} className="grid items-center gap-2 sm:grid-cols-[1fr_1fr_auto_auto]">
              <Input aria-label="Name under the line" placeholder="Name" value={c.name} maxLength={300} disabled={disabled} onChange={(e) => setColumn(i, { name: e.target.value })} />
              <Input aria-label="Caption" placeholder="Caption" value={c.caption} maxLength={300} disabled={disabled} onChange={(e) => setColumn(i, { caption: e.target.value })} />
              <label className="flex items-center gap-1.5 text-xs">
                <input
                  type="checkbox"
                  className="accent-primary"
                  checked={Boolean(c.image)}
                  disabled={disabled}
                  onChange={(e) => setColumn(i, { image: e.target.checked ? (i ? `signature_${i + 1}` : "signature") : "" })}
                />
                Signature picture
              </label>
              <Button type="button" variant="ghost" size="icon-xs" aria-label="Remove this signature" disabled={disabled || columns.length === 1} onClick={() => onChange({ ...block, columns: columns.filter((_, j) => j !== i) })}>
                <XIcon />
              </Button>
            </div>
          ))}
          {columns.length < 3 ? (
            <Button type="button" variant="outline" size="xs" disabled={disabled} onClick={() => onChange({ ...block, columns: [...columns, { image: "", name: "", caption: "" }] })}>
              <PlusIcon data-icon="inline-start" /> Another signature
            </Button>
          ) : null}
        </div>
      );
    }
    case "pagebreak":
      return <p className="text-xs text-muted-foreground">What follows starts on a new page.</p>;
    default:
      return null;
  }
}

function TableFields({
  block,
  disabled,
  onChange,
}: {
  block: Extract<Block, { type: "table" }>;
  disabled: boolean;
  onChange: (block: Block) => void;
}) {
  const columns = Math.max(...block.rows.map((r) => r.length), 1);
  const rows = block.rows.map((r) => Array.from({ length: columns }, (_, i) => r[i] ?? ""));
  const set = (next: string[][]) => onChange({ ...block, rows: next });
  const move = (from: number, to: number) => {
    const next = [...rows];
    next.splice(to, 0, ...next.splice(from, 1));
    set(next);
  };
  // The heading row stays on top.
  const first = block.header ? 1 : 0;
  const check = (key: "header" | "hideEmpty", label: string) => (
    <label className="flex items-center gap-1.5 text-xs">
      <input
        type="checkbox"
        className="accent-primary"
        checked={block[key]}
        disabled={disabled}
        onChange={(e) => onChange({ ...block, [key]: e.target.checked })}
      />
      {label}
    </label>
  );

  return (
    <div className="space-y-2">
      <div className="space-y-1.5 overflow-x-auto">
        {rows.map((cells, r) => (
          <div key={r} className="flex items-center gap-1.5">
            {cells.map((cell, c) => (
              <Input
                key={c}
                className={cn("min-w-24 flex-1", block.header && r === 0 && "font-medium")}
                aria-label={`Row ${r + 1}, column ${c + 1}`}
                value={cell}
                maxLength={1000}
                disabled={disabled}
                onChange={(e) => set(rows.map((x, i) => (i === r ? x.map((y, j) => (j === c ? e.target.value : y)) : x)))}
              />
            ))}
            <Button type="button" variant="ghost" size="icon-xs" aria-label={`Move row ${r + 1} up`} disabled={disabled || r <= first} onClick={() => move(r, r - 1)}>
              <ArrowUpIcon />
            </Button>
            <Button type="button" variant="ghost" size="icon-xs" aria-label={`Move row ${r + 1} down`} disabled={disabled || r < first || r === rows.length - 1} onClick={() => move(r, r + 1)}>
              <ArrowDownIcon />
            </Button>
            <Button type="button" variant="ghost" size="icon-xs" aria-label={`Remove row ${r + 1}`} disabled={disabled || rows.length === 1} onClick={() => set(rows.filter((_, i) => i !== r))}>
              <XIcon />
            </Button>
          </div>
        ))}
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <Button type="button" variant="outline" size="xs" disabled={disabled || rows.length >= 60} onClick={() => set([...rows, Array<string>(columns).fill("")])}>
          <PlusIcon data-icon="inline-start" /> Row
        </Button>
        <Button type="button" variant="outline" size="xs" disabled={disabled || columns >= 6} onClick={() => set(rows.map((r) => [...r, ""]))}>
          <PlusIcon data-icon="inline-start" /> Column
        </Button>
        <Button type="button" variant="ghost" size="xs" disabled={disabled || columns === 1} onClick={() => set(rows.map((r) => r.slice(0, -1)))}>
          Remove last column
        </Button>
        {check("header", "First row is a heading")}
        {check("hideEmpty", "Hide rows left empty")}
      </div>
    </div>
  );
}
