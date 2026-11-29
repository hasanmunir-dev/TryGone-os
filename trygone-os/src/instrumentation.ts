import type { Instrumentation } from "next";

/**
 * Keep a record of server errors in public.app_errors, shown to super admins
 * at /admin/errors. Request headers, cookies and query strings are never stored.
 */
export const onRequestError: Instrumentation.onRequestError = async (error, request) => {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SECRET_KEY ?? process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) return;

  const err = error as Error & { digest?: string };
  // Invitation and auth links carry secrets in the path or query.
  const path = request.path.split("?")[0].replace(/^\/invite\/.+$/, "/invite/…");
  try {
    const { createClient } = await import("@supabase/supabase-js");
    await createClient(url, key, { auth: { persistSession: false } })
      .from("app_errors")
      .insert({
        message: String(err.message ?? err).slice(0, 2000),
        digest: err.digest ?? null,
        method: request.method,
        path: path.slice(0, 300),
        stack: err.stack?.slice(0, 8000) ?? null,
      });
  } catch {
    // Error reporting must never cause another error.
  }
};
