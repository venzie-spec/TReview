import Twilio from "twilio";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { decryptString } from "@/server/crypto/secrets";

export async function getTenantTwilioClient(tenantId: string) {
  const admin = createSupabaseAdminClient();
  const { data, error } = await admin
    .from("twilio_connections")
    .select("status, account_sid, auth_token_ciphertext, sending_phone_e164")
    .eq("tenant_id", tenantId)
    .maybeSingle();

  if (error) throw error;
  if (!data || data.status !== "active") return null;
  if (!data.account_sid || !data.auth_token_ciphertext || !data.sending_phone_e164) return null;

  const authToken = decryptString(data.auth_token_ciphertext);
  const client = Twilio(data.account_sid, authToken);

  return { client, from: data.sending_phone_e164 as string };
}

