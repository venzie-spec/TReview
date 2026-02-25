import Twilio from "twilio";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { decryptString } from "@/server/crypto/secrets";

export async function getAuthTokenForAccount(accountSid: string) {
  const admin = createSupabaseAdminClient();
  const { data, error } = await admin
    .from("twilio_connections")
    .select("auth_token_ciphertext")
    .eq("account_sid", accountSid)
    .maybeSingle();

  if (error || !data?.auth_token_ciphertext) return null;
  return decryptString(data.auth_token_ciphertext);
}

export async function verifyTwilioSignature(req: Request, form: FormData): Promise<boolean> {
  const signature = req.headers.get("x-twilio-signature");
  if (!signature) return false;

  const accountSid = String(form.get("AccountSid") ?? "");
  if (!accountSid) return false;

  const authToken = await getAuthTokenForAccount(accountSid);
  if (!authToken) return false;

  const url = req.url;
  const params: Record<string, string> = {};
  for (const [key, value] of form.entries()) {
    params[key] = typeof value === "string" ? value : value.toString();
  }

  return Twilio.validateRequest(authToken, signature, url, params);
}

