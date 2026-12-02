import "server-only";
import { callDrive } from "@/lib/drive-script";
import { MAX_RESUME_BYTES } from "./kinds";

// CVs go to Google Drive through the Apps Script web app, into
// Applications / <organization> / <listing>. They are not shared: staff open
// them through the app, which checks their permission first.

const SIGNATURES: Record<string, number[][]> = {
  pdf: [[0x25, 0x50, 0x44, 0x46, 0x2d]], // %PDF-
  docx: [[0x50, 0x4b, 0x03, 0x04]], // zip
  doc: [[0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]], // OLE
};
const MIME: Record<string, string> = {
  pdf: "application/pdf",
  doc: "application/msword",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
};

export type CheckedResume = { ok: true; extension: string; bytes: Buffer } | { ok: false; error: string };

/** Size, extension and the file's real content (not just its name). */
export async function checkResume(file: File): Promise<CheckedResume> {
  if (file.size === 0) return { ok: false, error: "The CV file is empty." };
  if (file.size > MAX_RESUME_BYTES) return { ok: false, error: "Please keep the CV under 4 MB." };
  const extension = file.name.split(".").pop()?.toLowerCase() ?? "";
  if (!(extension in SIGNATURES)) return { ok: false, error: "The CV must be a PDF, DOC or DOCX file." };
  const bytes = Buffer.from(await file.arrayBuffer());
  const matches = SIGNATURES[extension].some((sig) => sig.every((b, i) => bytes[i] === b));
  if (!matches) return { ok: false, error: `That file doesn't look like a valid ${extension.toUpperCase()}.` };
  return { ok: true, extension, bytes };
}

const safe = (text: string, fallback: string) =>
  text.replace(/[^\p{L}\p{N} _-]/gu, "").trim().replace(/\s+/g, "-").slice(0, 60) || fallback;

export async function saveResume(input: {
  organizationName: string;
  organizationSlug: string;
  listingTitle: string;
  listingSlug: string;
  applicantName: string;
  applicationId: string;
  extension: string;
  bytes: Buffer;
}) {
  const fileName = `${safe(input.applicantName, "applicant")}_${input.listingSlug}_${input.applicationId.slice(0, 8)}.${input.extension}`;
  const reply = await callDrive("upload_private", {
    fileName,
    folder: [`${input.organizationName} (${input.organizationSlug})`, input.listingTitle],
    base64: input.bytes.toString("base64"),
  });
  if (!reply.fileId || !reply.url) throw new Error("Google Drive didn't return the file.");
  return { fileId: reply.fileId, url: reply.url, name: fileName };
}

export async function readResume(fileId: string) {
  const reply = await callDrive("download", { fileId });
  if (!reply.base64) throw new Error("Google Drive didn't return the file.");
  const name = reply.name ?? "cv";
  const extension = name.split(".").pop()?.toLowerCase() ?? "";
  return { bytes: Buffer.from(reply.base64, "base64"), name, mimeType: MIME[extension] ?? "application/octet-stream" };
}

export async function removeResume(fileId: string) {
  await callDrive("trash", { fileId });
}
