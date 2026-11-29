import { publicEnv } from "@/lib/env";

/** Public address of an organization's logo (bucket "org-logos"). */
export const orgLogoUrl = (path: string) => `${publicEnv.supabaseUrl}/storage/v1/object/public/org-logos/${path}`;
