// One shape for every certificate design, so the generator and the template
// preview don't care whether it is built in or uploaded.

import { toBlob } from "./download";
import { defaultWording, FIELDS, type CertificateWording } from "./fields";
import { FONT_FAMILIES, loadCertificateFonts } from "./fonts";
import { drawTemplate, overflowsPage } from "./html-template";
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
  draw: (canvas: HTMLCanvasElement, input: DrawInput) => Promise<void>;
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
    async draw(canvas, { values, recipientName, certificateId, images }) {
      await loadCertificateFonts([recipientName, ...Object.values(values)].join(" "));
      drawCertificate(
        canvas,
        { wording: values as CertificateWording, recipientName, certificateId, organizationName: organization.name },
        {
          ...FONT_FAMILIES,
          logo: images.logo ?? null,
          signature1: images.signature1 ?? null,
          signature2: images.signature2 ?? null,
        },
      );
    },
  };
}

/** What an HTML template needs to be drawn. */
type Markup = Pick<TemplateData, "html" | "variables" | "pageSize">;

function htmlDesign(template: Markup, organization: OrganizationData): Design {
  const text = template.variables.filter((v) => v.type !== "image");
  const fallback: Record<string, string> = {
    date: organization.today,
    organization_name: organization.name,
    organization_website: (organization.website ?? "").replace(/^https?:\/\//i, "").replace(/\/+$/, ""),
  };
  const keys = text.map((v) => v.key);
  const preferred = ["program_name", "date"].filter((k) => keys.includes(k));
  const usesLogo = /\{\{\s*organization_logo\s*\}\}/i.test(template.html);
  const page = PAGE_SIZES[template.pageSize];
  const content = ({ values, recipientName, certificateId, memberNumber, images }: DrawInput) => ({
    values: {
      ...values,
      recipient_name: recipientName,
      certificate_id: certificateId,
      document_id: certificateId,
      member_id: memberNumber === null ? "" : String(memberNumber),
    },
    images: Object.fromEntries(
      [...template.variables.filter((v) => v.type === "image").map((v) => v.key), "organization_logo"].map((key) => [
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
      group: v.group === "wording" ? "more" : "main",
      required: v.required,
      multiline: v.type === "long_text",
    })),
    defaults: Object.fromEntries(text.map((v) => [v.key, v.default || fallback[v.key] || ""])),
    primary: preferred.length ? preferred : keys.slice(0, 2),
    imageSlots: [
      ...template.variables.filter((v) => v.type === "image").map((v) => ({ key: v.key, label: v.label })),
      ...(usesLogo ? [{ key: "organization_logo", label: "Logo" }] : []),
    ],
    logoKey: usesLogo ? "organization_logo" : null,
    pageSize: template.pageSize,
    draw: (canvas, input) => drawTemplate(canvas, template.html, content(input), page),
    overflows: (input) => overflowsPage(template.html, content(input), page),
  };
}

/** TryGone's certificate is drawn by code; every other design is HTML. */
export function createDesign(
  template: Markup & { builtinKey?: string | null },
  organization: OrganizationData,
): Design {
  return template.builtinKey === "trygone-editorial" ? builtinDesign(organization) : htmlDesign(template, organization);
}

/** The PNG to issue: 300 dpi, or smaller if that would be too large to send. */
export async function exportPng(design: Design, input: DrawInput) {
  for (const scale of EXPORT_SCALES) {
    const { width, height } = exportDimensions(design.pageSize, scale);
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    await design.draw(canvas, input);
    let png: Blob;
    try {
      png = await toBlob(canvas, "image/png");
    } catch {
      throw new Error("This browser can't turn the template into a picture. Use Chrome or Edge.");
    }
    if (png.size <= MAX_PNG_BYTES) return png;
  }
  throw new Error("The certificate image is too large. Use smaller or simpler pictures in the template.");
}
