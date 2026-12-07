import "server-only";
import { callDrive } from "@/lib/drive-script";

// Google Drive through the Apps Script web app in apps-script/certificates.

export { driveConfigured } from "@/lib/drive-script";

export async function uploadToDrive(fileName: string, folder: string, png: Buffer) {
  const reply = await callDrive("upload", { fileName, folder, base64: png.toString("base64") });
  if (!reply.fileId || !reply.url) throw new Error("Google Drive didn't return the file.");
  return { fileId: reply.fileId, url: reply.url };
}

/** Letters can hold salaries, so they are saved without a sharing link. */
export async function uploadLetterToDrive(fileName: string, folder: string[], pdf: Buffer) {
  const reply = await callDrive("upload_private", { fileName: `${fileName}.pdf`, folder, base64: pdf.toString("base64") });
  if (!reply.fileId || !reply.url) throw new Error("Google Drive didn't return the file.");
  return { fileId: reply.fileId, url: reply.url };
}

export async function downloadFromDrive(fileId: string): Promise<Buffer<ArrayBuffer>> {
  const reply = await callDrive("download", { fileId });
  if (!reply.base64) throw new Error("Google Drive didn't return the file.");
  return Buffer.from(reply.base64, "base64");
}

export async function trashInDrive(fileId: string) {
  await callDrive("trash", { fileId });
}
