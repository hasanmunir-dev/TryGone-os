import "server-only";
import { serverEnv } from "@/lib/env.server";

// Google Drive through the Apps Script web app in apps-script/certificates.

export const driveConfigured = () => Boolean(serverEnv.certificatesScriptUrl && serverEnv.certificatesScriptSecret);

type Reply = { ok: boolean; error?: string; fileId?: string; url?: string; base64?: string };

async function call(action: "upload" | "download" | "trash", payload: Record<string, string>): Promise<Reply> {
  const url = serverEnv.certificatesScriptUrl;
  const secret = serverEnv.certificatesScriptSecret;
  if (!url || !secret) throw new Error("Google Drive isn't set up: see docs/certificates.md.");

  const response = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ ...payload, action, secret }),
    cache: "no-store",
    signal: AbortSignal.timeout(45_000),
  });
  const text = await response.text();
  let reply: Reply;
  try {
    reply = JSON.parse(text) as Reply;
  } catch {
    // A sign-in page or error page: the web app isn't deployed for "Anyone".
    throw new Error(`Google Drive replied with something unexpected (HTTP ${response.status}). Check the Apps Script deployment.`);
  }
  if (!reply.ok) throw new Error(`Google Drive: ${reply.error ?? "request failed"}`);
  return reply;
}

export async function uploadToDrive(fileName: string, folder: string, png: Buffer) {
  const reply = await call("upload", { fileName, folder, base64: png.toString("base64") });
  if (!reply.fileId || !reply.url) throw new Error("Google Drive didn't return the file.");
  return { fileId: reply.fileId, url: reply.url };
}

export async function downloadFromDrive(fileId: string): Promise<Buffer<ArrayBuffer>> {
  const reply = await call("download", { fileId });
  if (!reply.base64) throw new Error("Google Drive didn't return the file.");
  return Buffer.from(reply.base64, "base64");
}

export async function trashInDrive(fileId: string) {
  await call("trash", { fileId });
}
