// One shape for every certificate design, so the generator and the template
// preview don't care whether it is built in or uploaded.

import { canvasesToPdf, toBlob } from "./download";
import { defaultWording, FIELDS, type CertificateWording } from "./fields";
import { FONT_FAMILIES, loadCertificateFonts } from "./fonts";
import { drawTemplate, overflowsPage } from "./html-template";
import { layoutLetter, type Painter } from "./letter-render";
import { letterVariables, type LetterDocument } from "./letter-model";
import { drawCertificate, type Picture } from "./render";
import type { DocumentType } from "./sections";
import {
  EXPORT_SCALES,
  exportDimensions,
  MAX_LENGTH,
  MAX_PNG_BYTES,
  PAGE_SIZES,
  type PageSize,
  type TemplateVariable,
} from "./template-model";

export type DesignField = {
  key: string;
  label: string;
  max: number;
  group: "main" | "signature" | "more";
  required?: boolean;
  multiline?: boolean;
};

export type ImageSlot = { key: string; label: string; hint?: string };

/** A chosen picture, ready for either kind of design. */
export type ImageAsset = Picture & { dataUrl: string };

export type DrawInput = {
  values: Record<string, string>;
  recipientName: string;
  certificateId: string;
  memberNumber: number | null;
  images: Record<string, ImageAsset | null | undefined>;
};

export type Design = {
  fields: DesignField[];
  defaults: Record<string, string>;
  /** Shown first for each person. */
  primary: string[];
  imageSlots: ImageSlot[];
  /** The image slot the organization's logo fills unless another is chosen. */
  logoKey: string | null;
  pageSize: PageSize;
  /** One painter for each page. Only block letters have more than one. */
  layout: (input: DrawInput) => Promise<Painter[]>;
  /** Whether the text runs off the page. Only HTML templates can. */
  overflows: (input: DrawInput) => Promise<boolean>;
};

export type TemplateData = {
  id: string;
  name: string;
  kind: "builtin" | "html";
  documentType: DocumentType;
  /** Which built-in design, when the app provides it. */
  builtinKey: string | null;
  pageSize: PageSize;
  html: string;
  variables: TemplateVariable[];
  /** A letter built from blocks, drawn instead of the html. */
  letter: LetterDocument | null;
};

export type OrganizationData = {
  name: string;
  website: string | null;
  /** Today, written out, where the organization is. */
  today: string;
};

const MAX_IMAGE_SIDE = 1600;

export async function toImageAsset(blob: Blob): Promise<ImageAsset> {
  const bitmap = await createImageBitmap(blob);
  const scale = Math.min(1, MAX_IMAGE_SIDE / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(bitmap.width * scale));
  canvas.height = Math.max(1, Math.round(bitmap.height * scale));
  const context = canvas.getContext("2d");
  if (!context) throw new Error("This browser can't prepare the image.");
  context.imageSmoothingQuality = "high";
  context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  return { source: canvas, width: canvas.width, height: canvas.height, dataUrl: canvas.toDataURL("image/png") };
}

function builtinDesign(organization: OrganizationData): Design {
  return {
    fields: FIELDS,
    defaults: defaultWording(organization, organization.today),
    primary: ["programName", "date"],
    imageSlots: [
      { key: "signature1", label: "Left signature" },
      { key: "signature2", label: "Right signature" },
      { key: "logo", label: "Logo" },
    ],
    logoKey: "logo",
    pageSize: "a4-landscape",
    overflows: async () => false,
    async layout({ values, recipientName, certificateId, images }) {
      await loadCertificateFonts([recipientName, ...Object.values(values)].join(" "));
      return [
        async (canvas) =>
          drawCertificate(
            canvas,
            { wording: values as CertificateWording, recipientName, certificateId, organizationName: organization.name },
            {
              ...FONT_FAMILIES,
              logo: images.logo ?? null,
              signature1: images.signature1 ?? null,
              signature2: images.signature2 ?? null,
            },
          ),
      ];
    },
  };
}

/** What an HTML template or block letter needs to be drawn. */
type Markup = Pick<TemplateData, "html" | "variables" | "pageSize"> & { letter?: LetterDocument | null };

function htmlDesign(template: Markup, organization: OrganizationData): Design {
  const { letter } = template;
  // A letter's variables follow its blocks, which may be changed while generating.
  const variables = letter ? letterVariables(letter) : template.variables;
  const text = variables.filter((v) => v.type !== "image");
  const fallback: Record<string, string> = {
    date: organization.today,
    organization_name: organization.name,
    organization_website: (organization.website ?? "").replace(/^https?:\/\//i, "").replace(/\/+$/, ""),
  };
  const keys = text.map((v) => v.key);
  const preferred = (letter ? ["position", "start_date"] : ["program_name", "date"]).filter((k) => keys.includes(k));
  // A block letter's header always has the logo.
  const usesLogo = Boolean(letter) || /\{\{\s*organization_logo\s*\}\}/i.test(template.html);
  const page = PAGE_SIZES[template.pageSize];
  const content = ({ values, recipientName, certificateId, memberNumber, images }: DrawInput) => ({
    values: {
      ...values,
      recipient_name: recipientName,
      recipient_first_name: recipientName.split(/\s+/)[0],
      certificate_id: certificateId,
      document_id: certificateId,
      member_id: memberNumber === null ? "" : String(memberNumber),
    },
    images: Object.fromEntries(
      [...variables.filter((v) => v.type === "image").map((v) => v.key), "organization_logo"].map((key) => [
        key,
        images[key]?.dataUrl ?? "",
      ]),
    ),
  });

  return {
    fields: text.map((v) => ({
      key: v.key,
      label: v.label,
      max: MAX_LENGTH[v.type === "long_text" ? "long_text" : "text"],
      group: letter && v.key.startsWith("signatory_") ? "signature" : v.group === "wording" ? "more" : "main",
      required: v.required,
      multiline: v.type === "long_text",
    })),
    defaults: Object.fromEntries(text.map((v) => [v.key, v.default || fallback[v.key] || ""])),
    primary: preferred.length ? preferred : keys.slice(0, 2),
    imageSlots: [
      ...variables.filter((v) => v.type === "image").map((v) => ({ key: v.key, label: v.label })),
      ...(usesLogo ? [{ key: "organization_logo", label: "Logo" }] : []),
    ],
    logoKey: usesLogo ? "organization_logo" : null,
    pageSize: template.pageSize,
    layout: async (input) =>
      letter
        ? layoutLetter(letter, content(input), page)
        : [(canvas) => drawTemplate(canvas, template.html, content(input), page)],
    // A letter goes on to another page instead.
    overflows: async (input) => !letter && overflowsPage(template.html, content(input), page),
  };
}

/** TryGone's certificate is drawn by code; every other design is HTML. */
export function createDesign(
  template: Markup & { builtinKey?: string | null },
  organization: OrganizationData,
): Design {
  return template.builtinKey === "trygone-editorial" ? builtinDesign(organization) : htmlDesign(template, organization);
}

/** Every page drawn at a share of the export size. */
export async function drawPages(design: Design, input: DrawInput, scale: number) {
  const { width, height } = exportDimensions(design.pageSize, scale);
  const sheets: HTMLCanvasElement[] = [];
  for (const paint of await design.layout(input)) {
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    await paint(canvas);
    sheets.push(canvas);
  }
  return sheets;
}

/**
 * The file to issue: a certificate's PNG, or a letter's PDF with all its pages.
 * 300 dpi, or smaller if that would be too large to send.
 */
export async function exportFile(design: Design, input: DrawInput, kind: "png" | "pdf") {
  for (const scale of EXPORT_SCALES) {
    const sheets = await drawPages(design, input, scale);
    let file: Blob;
    try {
      file = kind === "pdf" ? await canvasesToPdf(sheets, 0.92) : await toBlob(sheets[0], "image/png");
    } catch {
      throw new Error("This browser can't turn the template into a picture. Use Chrome or Edge.");
    }
    if (file.size <= MAX_PNG_BYTES) return file;
  }
  throw new Error("The file is too large. Use fewer pages, or smaller or simpler pictures.");
}
