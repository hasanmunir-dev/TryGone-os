import "server-only";
import { createHash } from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";

// Shared plumbing for /api/v1. Every request names its organization by its
// API key and nothing else: the database works out which organization that is
// and refuses everything outside it (see migration 20261202000100).

export type KeyNeed = "read" | "apply" | "applications";

export type ApiKeyInfo = {
  hash: string;
  keyId: string;
  kind: "publishable" | "secret";
  origins: string[];
  organizationName: string;
  organizationSlug: string;
};

export class ApiError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: string,
    message: string,
    public readonly fields?: Record<string, string>,
  ) {
    super(message);
  }
}

const hashKey = (raw: string) => createHash("sha256").update(raw, "utf8").digest("hex");

/**
 * The key from the Authorization header (or X-API-Key). Image requests can't send
 * headers, so a route may also accept a publishable key as ?key= . A secret key
 * is never accepted in a URL: URLs end up in logs, history and referrers.
 */
function presentedKey(request: NextRequest, allowQuery: boolean): string | null {
  const bearer = request.headers.get("authorization")?.match(/^Bearer\s+(\S+)$/i)?.[1];
  const fromQuery = allowQuery ? request.nextUrl.searchParams.get("key")?.trim() : undefined;
  const key = bearer ?? request.headers.get("x-api-key")?.trim() ?? (fromQuery?.startsWith("tgpk_") ? fromQuery : undefined);
  return key && /^tg[ps]k_[A-Za-z0-9_-]{20,80}$/.test(key) ? key : null;
}

// Who is calling, for per-visitor limits. A website's server that forwards a
// visitor's request sends the visitor's address in X-Client-IP. Browsers can't be
// trusted to do that, so the header only counts on requests that carry no Origin.
export function clientId(request: NextRequest): string {
  const forwarded = request.headers.get("origin") ? null : request.headers.get("x-client-ip")?.trim();
  const ip = forwarded || request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || request.headers.get("x-real-ip") || "unknown";
  return createHash("sha256").update(ip).digest("hex").slice(0, 16);
}

const CODES: Record<string, [number, string]> = {
  P0401: [401, "invalid_key"],
  P0403: [403, "forbidden"],
  P0002: [404, "not_found"],
  P0429: [429, "rate_limited"],
  "23505": [409, "conflict"],
  "22023": [422, "invalid"],
};

/** Turns a database error into a safe HTTP error. Unknown errors are logged, not shown. */
export function fromDatabase(error: { code?: string; message: string }): ApiError {
  const mapped = error.code ? CODES[error.code] : undefined;
  if (mapped) return new ApiError(mapped[0], mapped[1], error.message);
  console.error("[api/v1] database error", error.code, error.message);
  return new ApiError(500, "server_error", "Something went wrong on our side. Try again.");
}

/** CORS for browsers. Secret keys get none, so a browser can never read their answers. */
function corsHeaders(request: NextRequest, key: ApiKeyInfo | null): Record<string, string> {
  const origin = request.headers.get("origin");
  if (!origin || !key || key.kind === "secret") return {};
  return { "Access-Control-Allow-Origin": origin, Vary: "Origin" };
}

const BASE_HEADERS = { "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" };

export function json(request: NextRequest, body: unknown, key: ApiKeyInfo | null, status = 200) {
  return NextResponse.json(body, { status, headers: { ...BASE_HEADERS, ...corsHeaders(request, key) } });
}

/** Answers a browser's preflight. Nothing secret is revealed: the real request is still checked. */
export function preflight(request: NextRequest) {
  const origin = request.headers.get("origin");
  return new NextResponse(null, {
    status: 204,
    headers: {
      ...BASE_HEADERS,
      ...(origin ? { "Access-Control-Allow-Origin": origin, Vary: "Origin" } : {}),
      "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
      "Access-Control-Allow-Headers": "Authorization, Content-Type, X-API-Key",
      "Access-Control-Max-Age": "86400",
    },
  });
}

type Authenticated = { key_id: string; kind: "publishable" | "secret"; origins: string[]; organization_name: string; organization_slug: string };

/**
 * Runs an API handler: authenticates the key, answers errors in one shape
 * ({ error: { code, message, fields? } }) and sets CORS headers.
 */
export async function handle(
  request: NextRequest,
  need: KeyNeed,
  run: (key: ApiKeyInfo) => Promise<NextResponse | { body: unknown; status?: number }>,
  options: { allowQueryKey?: boolean } = {},
): Promise<NextResponse> {
  let key: ApiKeyInfo | null = null;
  try {
    const raw = presentedKey(request, Boolean(options.allowQueryKey));
    if (!raw) {
      throw new ApiError(401, "missing_key", 'Send your API key as "Authorization: Bearer <key>".');
    }
    const hash = hashKey(raw);
    const { data, error } = await createAdminClient().rpc("api_authenticate", {
      p_hash: hash,
      p_need: need,
      p_origin: request.headers.get("origin") ?? undefined,
    });
    if (error) throw fromDatabase(error);
    const info = data as unknown as Authenticated;
    key = {
      hash,
      keyId: info.key_id,
      kind: info.kind,
      origins: info.origins,
      organizationName: info.organization_name,
      organizationSlug: info.organization_slug,
    };
    const result = await run(key);
    if (result instanceof NextResponse) return result;
    return json(request, result.body, key, result.status);
  } catch (e) {
    const err =
      e instanceof ApiError
        ? e
        : (console.error("[api/v1]", e), new ApiError(500, "server_error", "Something went wrong on our side. Try again."));
    const body = { error: { code: err.code, message: err.message, ...(err.fields ? { fields: err.fields } : {}) } };
    return json(request, body, key, err.status);
  }
}

/** Query parameter as a trimmed string, or undefined. */
export const param = (request: NextRequest, name: string) => request.nextUrl.searchParams.get(name)?.trim() || undefined;

export function intParam(request: NextRequest, name: string, fallback: number, max: number) {
  const n = Number(request.nextUrl.searchParams.get(name));
  return Number.isInteger(n) && n >= 0 ? Math.min(n, max) : fallback;
}

/** A path parameter as typed, or "" when it isn't valid URL encoding. */
export function decodeParam(value: string): string {
  try {
    return decodeURIComponent(value).slice(0, 40);
  } catch {
    return "";
  }
}
