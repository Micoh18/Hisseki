import "server-only";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "./database.types";
import { ApiError } from "./http";

export type ServiceClient = SupabaseClient<Database>;

let serviceClient: ServiceClient | undefined;

/**
 * Supabase client with the service role. Bypasses RLS: only trusted route
 * handlers use it, after validating input and, where required, the caller's
 * proof of control. `SUPABASE_SERVICE_ROLE_KEY` is read here and nowhere else;
 * `server-only` makes any client-side import a build error.
 */
export function serviceSupabase(): ServiceClient {
  if (serviceClient) return serviceClient;
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) {
    throw new ApiError(503, "offchain_unconfigured", "The off-chain store is not configured on this server.");
  }
  serviceClient = createClient<Database>(url, key, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
  return serviceClient;
}
