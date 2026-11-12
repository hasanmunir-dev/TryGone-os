import "server-only";
import { Resend } from "resend";
import { serverEnv } from "@/lib/env.server";

let resend: Resend | undefined;

export function getResend(): Resend {
  resend ??= new Resend(serverEnv.resendApiKey);
  return resend;
}
