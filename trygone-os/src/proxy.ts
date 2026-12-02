import type { NextRequest } from "next/server";
import { updateSession } from "@/lib/supabase/proxy";

export async function proxy(request: NextRequest) {
  return updateSession(request);
}

export const config = {
  matcher: [
    // Skip static assets, images, and machine-to-machine API routes
    // (webhooks, internal callbacks and the public /api/v1 authenticate themselves).
    "/((?!_next/static|_next/image|favicon.ico|api/webhooks|api/internal|api/v1|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico|txt|xml)$).*)",
  ],
};
