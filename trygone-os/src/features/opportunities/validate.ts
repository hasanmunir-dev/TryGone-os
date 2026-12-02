import { COLUMN_FIELDS, DETAIL_FIELDS, KIND_CONFIG, type Field, type ListingKind } from "./kinds";

// Validation for forms whose fields depend on the kind. Used by the Server
// Actions (the creation form) and by the public API (applications), so both
// enforce the same rules.

export type FieldErrors = Record<string, string>;
export type FieldValues = Record<string, string | number | boolean | string[]>;

const PHONE = /^[+\d][\d\s()-]{6,}$/;
const URL = /^https?:\/\/[^\s/$.?#][^\s]*\.[^\s]{2,}$/i;
const EMAIL = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;
const YEAR = /^(19|20)\d{2}$/;
const MAX_LIST_ITEMS = 30;
const MAX_LIST_ITEM_LENGTH = 300;

function validDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const d = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === value;
}

function toList(input: unknown): string[] {
  const raw = Array.isArray(input) ? input : typeof input === "string" ? input.split(/\r?\n/) : [];
  return raw
    .filter((x): x is string => typeof x === "string")
    .map((x) => x.trim())
    .filter(Boolean);
}

/** Checks `input` against `fields`. Unknown keys are dropped; empty optional values are left out. */
export function validateFields(fields: Field[], input: Record<string, unknown>): { values: FieldValues; errors: FieldErrors } {
  const values: FieldValues = {};
  const errors: FieldErrors = {};

  for (const field of fields) {
    const raw = input[field.key];
    const fail = (message: string) => {
      errors[field.key] ??= message;
    };

    if (field.type === "checkbox") {
      const on = raw === true || raw === "true" || raw === "on";
      if (on) values[field.key] = true;
      else if (field.required) fail("Please confirm before continuing.");
      continue;
    }

    if (field.type === "list") {
      const items = toList(raw);
      if (items.length > MAX_LIST_ITEMS) fail(`${field.label}: at most ${MAX_LIST_ITEMS} lines.`);
      else if (items.some((x) => x.length > MAX_LIST_ITEM_LENGTH)) fail(`${field.label}: keep each line under ${MAX_LIST_ITEM_LENGTH} characters.`);
      else if (items.length) values[field.key] = items;
      else if (field.required) fail(`${field.label} is required.`);
      continue;
    }

    const text = typeof raw === "string" ? raw.trim() : typeof raw === "number" ? String(raw) : "";
    if (!text) {
      if (field.required) fail(`${field.label} is required.`);
      continue;
    }

    switch (field.type) {
      case "email":
        if (!EMAIL.test(text) || text.length > 254) fail("Enter a valid email address.");
        else values[field.key] = text.toLowerCase();
        break;
      case "tel":
        if (!PHONE.test(text) || text.length > (field.max ?? 40)) fail("Enter a valid phone number.");
        else values[field.key] = text;
        break;
      case "url":
        if (!URL.test(text) || text.length > 300) fail(`${field.label}: enter a full URL starting with http:// or https://`);
        else values[field.key] = text;
        break;
      case "year":
        if (!YEAR.test(text)) fail(`${field.label}: enter a four-digit year.`);
        else values[field.key] = text;
        break;
      case "date":
        if (!validDate(text)) fail(`${field.label}: choose a valid date.`);
        else values[field.key] = text;
        break;
      case "number": {
        const n = Number(text);
        const min = field.min ?? 0;
        const max = field.max ?? 1_000_000;
        if (!Number.isInteger(n) || n < min || n > max) fail(`${field.label}: enter a whole number from ${min} to ${max}.`);
        else values[field.key] = n;
        break;
      }
      case "select":
        if (!field.options?.some((o) => o.value === text)) fail(`${field.label}: choose one of the options.`);
        else values[field.key] = text;
        break;
      default: {
        // text, textarea
        const min = field.min ?? 0;
        const max = field.max ?? (field.type === "textarea" ? 2000 : 200);
        if (text.length < min) fail(`${field.label}: write at least ${min} characters.`);
        else if (text.length > max) fail(`${field.label}: keep it under ${max} characters.`);
        else values[field.key] = text;
      }
    }
  }
  return { values, errors };
}

export type ParsedApplication = {
  fullName: string;
  email: string;
  phone: string | null;
  answers: Record<string, string | boolean>;
};

/** An applicant's form for this kind of listing. */
export function parseApplication(kind: ListingKind, input: Record<string, unknown>):
  | { ok: true; data: ParsedApplication }
  | { ok: false; errors: FieldErrors } {
  const { values, errors } = validateFields(KIND_CONFIG[kind].application, input);
  if (Object.keys(errors).length) return { ok: false, errors };
  const { fullName, email, phone, ...rest } = values;
  return {
    ok: true,
    data: {
      fullName: String(fullName),
      email: String(email),
      phone: phone ? String(phone) : null,
      answers: rest as Record<string, string | boolean>,
    },
  };
}

export type ListingFacts = {
  columns: Record<string, string | number | string[] | null>;
  details: Record<string, string>;
};

/** The kind-specific part of a listing (everything but title, summary and status). */
export function parseListingFacts(kind: ListingKind, input: Record<string, unknown>):
  | { ok: true; data: ListingFacts }
  | { ok: false; errors: FieldErrors } {
  const { values, errors } = validateFields(KIND_CONFIG[kind].listing, input);
  if (Object.keys(errors).length) return { ok: false, errors };

  const columns: ListingFacts["columns"] = {};
  const shown = new Set(KIND_CONFIG[kind].listing.map((f) => f.key));
  for (const key of COLUMN_FIELDS) {
    // A column the form doesn't show for this kind is cleared, not left stale.
    const value = values[key];
    columns[key] = shown.has(key) && value !== undefined && typeof value !== "boolean" ? value : isList(key) ? [] : null;
  }
  const details: ListingFacts["details"] = {};
  for (const key of DETAIL_FIELDS) {
    const value = values[key];
    if (typeof value === "string") details[key] = value;
  }
  return { ok: true, data: { columns, details } };
}

const isList = (key: string) => ["responsibilities", "requirements", "nice_to_have", "outcomes"].includes(key);

/** "Product designer" → "product-designer". */
export function slugify(title: string): string {
  const slug = title
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80)
    .replace(/-+$/g, "");
  return slug.length >= 3 ? slug : `${slug || "listing"}-${Math.random().toString(36).slice(2, 6)}`;
}

export const SLUG_PATTERN = /^[a-z0-9][a-z0-9-]{1,78}[a-z0-9]$/;
