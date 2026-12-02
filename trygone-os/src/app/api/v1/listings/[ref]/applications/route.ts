import type { NextRequest } from "next/server";
import { KIND_CONFIG, isListingKind, MAX_RESUME_BYTES } from "@/features/opportunities/kinds";
import { checkResume, saveResume } from "@/features/opportunities/resumes";
import { parseApplication } from "@/features/opportunities/validate";
import { ApiError, clientId, fromDatabase, handle, preflight } from "@/features/public-api/http";
import { driveConfigured } from "@/lib/drive-script";
import { createAdminClient } from "@/lib/supabase/admin";

// POST /api/v1/listings/{slug or id}/applications
//
// One endpoint for every kind. The fields depend on the listing's kind: the
// listing (GET /api/v1/listings/{slug}) lists them under `application.fields`.
// Send multipart/form-data when a CV is attached (field "resume"), JSON otherwise.

export const maxDuration = 60;
export const OPTIONS = preflight;

export function POST(request: NextRequest, ctx: RouteContext<"/api/v1/listings/[ref]/applications">) {
  return handle(request, "apply", async (key) => {
    const { ref } = await ctx.params;
    const db = createAdminClient();

    // Vercel's limit for a request is 4.5 MB, so a CV is at most 4 MB.
    const length = Number(request.headers.get("content-length") ?? 0);
    if (length > MAX_RESUME_BYTES + 512 * 1024) {
      throw new ApiError(413, "too_large", "The request is too large. Keep the CV under 4 MB.");
    }

    const listingResult = await db.rpc("api_listing", { p_hash: key.hash, p_ref: ref });
    if (listingResult.error) throw fromDatabase(listingResult.error);
    const listing = listingResult.data as unknown as {
      id: string;
      slug: string;
      title: string;
      kind: string;
      accepting_applications: boolean;
    };
    if (!isListingKind(listing.kind)) throw new ApiError(500, "server_error", "Unknown listing kind.");
    if (!listing.accepting_applications) throw new ApiError(403, "closed", "This is not accepting applications.");
    const config = KIND_CONFIG[listing.kind];

    // Read the body: multipart (with a CV) or JSON.
    const contentType = request.headers.get("content-type") ?? "";
    let input: Record<string, unknown> = {};
    let file: File | null = null;
    try {
      if (contentType.includes("multipart/form-data")) {
        const form = await request.formData();
        for (const [name, value] of form.entries()) {
          if (typeof value === "string") input[name] = value;
          else if (name === "resume") file = value;
        }
      } else if (contentType.includes("application/json")) {
        const body: unknown = await request.json();
        if (!body || typeof body !== "object" || Array.isArray(body)) throw new Error("not an object");
        input = body as Record<string, unknown>;
      } else {
        throw new Error("unsupported");
      }
    } catch {
      throw new ApiError(400, "bad_request", "Send the application as multipart/form-data or JSON.");
    }
    if (file && file.size === 0) file = null;

    const parsed = parseApplication(listing.kind, input);
    const errors: Record<string, string> = parsed.ok ? {} : { ...parsed.errors };
    let resume: Awaited<ReturnType<typeof checkResume>> | null = null;
    if (config.resume !== "none" && file) {
      resume = await checkResume(file);
      if (!resume.ok) errors.resume = resume.error;
    } else if (config.resume === "required") {
      errors.resume = "Attach your CV.";
    }
    if (Object.keys(errors).length) {
      const first = Object.values(errors)[0];
      throw new ApiError(422, "invalid", first, errors);
    }
    if (!parsed.ok) throw new ApiError(422, "invalid", "Check the form and try again.");
    if (resume?.ok && !driveConfigured()) {
      throw new ApiError(503, "unavailable", "File uploads are not set up for this service yet.");
    }

    // 1. Record the application. The database checks the listing is open, has
    //    seats, and that this person hasn't already applied.
    const { data, error } = await db.rpc("api_submit_application", {
      p_hash: key.hash,
      p_listing: listing.id,
      p_full_name: parsed.data.fullName,
      p_email: parsed.data.email,
      p_phone: parsed.data.phone ?? "",
      p_answers: parsed.data.answers,
      p_origin: request.headers.get("origin") ?? undefined,
      p_client: clientId(request),
    });
    if (error) throw fromDatabase(error);
    const created = data as unknown as { application_id: string; organization_name: string; organization_slug: string };

    // 2. Save the CV to Drive and record where. If that fails, take the
    //    application back so the person can try again.
    if (resume?.ok) {
      try {
        const saved = await saveResume({
          organizationName: created.organization_name,
          organizationSlug: created.organization_slug,
          listingTitle: listing.title,
          listingSlug: listing.slug,
          applicantName: parsed.data.fullName,
          applicationId: created.application_id,
          extension: resume.extension,
          bytes: resume.bytes,
        });
        const attached = await db.rpc("api_attach_resume", {
          p_hash: key.hash,
          p_application_id: created.application_id,
          p_file_id: saved.fileId,
          p_url: saved.url,
          p_name: saved.name,
        });
        if (attached.error) throw new Error(attached.error.message);
      } catch (e) {
        console.error("[api/v1] saving the CV failed", e);
        await db.rpc("api_discard_application", { p_hash: key.hash, p_application_id: created.application_id });
        throw new ApiError(502, "upload_failed", "We couldn't save the CV right now. Nothing was sent: please try again.");
      }
    }

    return {
      status: 201,
      body: {
        data: {
          id: created.application_id,
          listing: listing.slug,
          kind: listing.kind,
          status: "new",
          message: config.noun === "registration" ? "You're registered." : "Application received.",
        },
      },
    };
  });
}
