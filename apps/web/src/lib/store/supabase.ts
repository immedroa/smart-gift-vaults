import "server-only";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";

const globalForSupabase = globalThis as unknown as {
  __giftVaultSupabase?: SupabaseClient | null;
};

export function getSupabaseClient(): SupabaseClient | null {
  if (globalForSupabase.__giftVaultSupabase !== undefined) {
    return globalForSupabase.__giftVaultSupabase;
  }

  const url = process.env.SUPABASE_URL?.trim();
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();

  if (!url || !key) {
    globalForSupabase.__giftVaultSupabase = null;
    return null;
  }

  const client = createClient(url, key, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
    },
  });

  globalForSupabase.__giftVaultSupabase = client;
  return client;
}
