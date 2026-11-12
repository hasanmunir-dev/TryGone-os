import { NextResponse, type NextRequest } from "next/server";
import type { EmailOtpType } from "@supabase/supabase-js";
import { createClient } from "@/lib/supabase/server";
import { safeNext } from "@/features/auth/safe-next";

const OTP_TYPES: EmailOtpType[] = ["signup", "invite", "magiclink", "recovery", "email_change", "email"];

/**
 * Landing point for every auth email link (confirm signup, magic link,
 * password reset, email change). Supports both the token-hash links our
 * Resend-SMTP templates use and the PKCE `?code=` links Supabase's default
 * templates send. Exchanges them for a session cookie, then redirects.
 */
export async function GET(request: NextRequest) {
  const { searchParams, origin } = request.nextUrl;
  const tokenHash = searchParams.get("token_hash");
  const type = searchParams.get("type") as EmailOtpType | null;
  const code = searchParams.get("code");
  const next = safeNext(searchParams.get("next"), type === "recovery" ? "/account/reset-password" : "/");

  const supabase = await createClient();

  if (tokenHash && type && OTP_TYPES.includes(type)) {
    const { error } = await supabase.auth.verifyOtp({ type, token_hash: tokenHash });
    if (!error) return NextResponse.redirect(new URL(next, origin));
    return NextResponse.redirect(new URL(`/auth/error?reason=${encodeURIComponent(error.code ?? "invalid_link")}`, origin));
  }

  if (code) {
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    if (!error) return NextResponse.redirect(new URL(next, origin));
    return NextResponse.redirect(new URL(`/auth/error?reason=${encodeURIComponent(error.code ?? "invalid_link")}`, origin));
  }

  // Errors Supabase appends to the redirect (e.g. otp_expired).
  const reason = searchParams.get("error_code") ?? "invalid_link";
  return NextResponse.redirect(new URL(`/auth/error?reason=${encodeURIComponent(reason)}`, origin));
}
