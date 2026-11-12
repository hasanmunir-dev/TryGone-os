import { createBrowserClient } from "@supabase/ssr";
import type { Database } from "@/types/database.types";
import { publicEnv } from "@/lib/env";

/**
 * Browser client for Client Components. Acts as the signed-in user; every
 * read and write is authorized by RLS. `createBrowserClient` returns a
 * singleton in the browser, so calling this repeatedly is cheap.
 */
export function createClient() {
  return createBrowserClient<Database>(publicEnv.supabaseUrl, publicEnv.supabasePublishableKey);
}
