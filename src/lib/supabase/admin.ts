import { createClient } from "@supabase/supabase-js";
import { requirePublicSupabaseEnv, requireServiceRoleKey } from "@/lib/env";

export function createSupabaseAdminClient() {
  const { url } = requirePublicSupabaseEnv();
  const serviceRole = requireServiceRoleKey();

  return createClient(url, serviceRole, {
    auth: { persistSession: false },
  });
}

