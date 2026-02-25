import { createSupabaseAdminClient } from "@/lib/supabase/admin";

export async function logEvent(tenantId: string, type: string, dimensions: Record<string, unknown> = {}) {
  const admin = createSupabaseAdminClient();
  await admin.from("events").insert({
    tenant_id: tenantId,
    type,
    dimensions,
  });
}

