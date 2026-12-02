import "server-only";
import { serverEnv } from "@/lib/env.server";

// Talks to the Apps Script web app that keeps our files in Google Drive
// (apps-script/certificates, docs/certificates.md). Certificates and
// applicants' CVs both go through it.

export const driveConfigured = () => Boolean(serverEnv.certificatesScriptUrl && serverEnv.certificatesScriptSecret);

export type DriveReply = {
  ok: boolean;
  error?: string;
  fileId?: string;
  url?: string;
  base64?: string;
  name?: string;
  mimeType?: string;
};

export async function callDrive(
  action: "upload" | "upload_private" | "download" | "trash",
  payload: Record<string, unknown>,
): Promise<DriveReply> {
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
  let reply: DriveReply;
  try {
    reply = JSON.parse(text) as DriveReply;
  } catch {
    // A sign-in page or error page: the web app isn't deployed for "Anyone".
    throw new Error(`Google Drive replied with something unexpected (HTTP ${response.status}). Check the Apps Script deployment.`);
  }
  if (!reply.ok) throw new Error(`Google Drive: ${reply.error ?? "request failed"}`);
  return reply;
}
