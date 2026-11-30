import { publicEnv } from "@/lib/env";

/** Public address of a profile picture (bucket "avatars"). */
export const avatarUrl = (path: string) => `${publicEnv.supabaseUrl}/storage/v1/object/public/avatars/${path}`;
