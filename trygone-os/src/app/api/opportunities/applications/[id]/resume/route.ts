import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { readResume } from "@/features/opportunities/resumes";
import { getUserId } from "@/lib/auth/dal";
import { driveConfigured } from "@/lib/drive-script";
import { createClient } from "@/lib/supabase/server";

// Lets a signed-in member with `opportunities.applications` open an applicant's
// CV. The row is read with their own session, so the database decides.

export const maxDuration = 60;

const refuse = (status: number, error: string) => NextResponse.json({ ok: false, error }, { status });

export async function GET(request: NextRequest, ctx: RouteContext<"/api/opportunities/applications/[id]/resume">) {
  if (!(await getUserId())) return refuse(401, "Sign in again.");
  const { id } = await ctx.params;
  if (!z.uuid().safeParse(id).success) return refuse(404, "Not found.");
  if (!driveConfigured()) return refuse(503, "Google Drive isn't set up yet.");

  const supabase = await createClient();
  const { data, error } = await supabase.from("listing_applications").select("resume_file_id").eq("id", id).maybeSingle();
  if (error) return refuse(500, "Couldn't read the application.");
  // Row policies hide other organizations' and unauthorized members' rows: same answer for both.
  if (!data?.resume_file_id) return refuse(404, "Not found.");

  try {
    const file = await readResume(data.resume_file_id);
    // ?view=1 shows a PDF in the browser's own viewer (a new tab). Anything else is always a download.
    const inline = request.nextUrl.searchParams.get("view") === "1" && file.mimeType === "application/pdf";
    return new NextResponse(new Uint8Array(file.bytes), {
      headers: {
        "Content-Type": file.mimeType,
        "Content-Disposition": `${inline ? "inline" : "attachment"}; filename="${file.name.replace(/[^\w.\- ]+/g, "_")}"`,
        "Cache-Control": "private, no-store",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch (e) {
    console.error("[opportunities] reading the CV failed", e);
    return refuse(502, "The CV couldn't be read from Google Drive right now.");
  }
}
