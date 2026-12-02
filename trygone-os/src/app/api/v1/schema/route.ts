import { LISTING_KINDS } from "@/features/opportunities/kinds";
import { applicationFormFor } from "@/features/public-api/listings";

// GET /api/v1/schema: what each kind of listing asks of an applicant. Public:
// it describes the forms, not anybody's data. Every listing also carries its
// own form under `application`.

export function GET() {
  return Response.json(
    { data: Object.fromEntries(LISTING_KINDS.map((kind) => [kind, applicationFormFor(kind)])) },
    {
      headers: {
        "Cache-Control": "public, max-age=300",
        "Access-Control-Allow-Origin": "*",
        "X-Content-Type-Options": "nosniff",
      },
    },
  );
}
