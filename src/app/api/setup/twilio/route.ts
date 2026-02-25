import { NextResponse } from "next/server";
import { z } from "zod";
import Twilio from "twilio";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { encryptString } from "@/server/crypto/secrets";
import { normalizeToE164 } from "@/server/phone/normalize";

const schema = z.object({
  tenantId: z.string().uuid(),
  accountSid: z.string().min(10),
  authToken: z.string().min(10),
  sendingPhone: z.string().min(4).max(32),
});

export async function POST(req: Request) {
  const supabase = await createSupabaseServerClient();
  if (!supabase) {
    return NextResponse.json({ error: "Supabase is not configured." }, { status: 500 });
  }

  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const parsed = schema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Invalid payload" }, { status: 400 });

  const body = parsed.data;

  const { data: membership } = await supabase
    .from("tenant_memberships")
    .select("role")
    .eq("tenant_id", body.tenantId)
    .eq("user_id", user.id)
    .maybeSingle();

  if (!membership || !["owner", "admin"].includes(membership.role)) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const sendingE164 = normalizeToE164(body.sendingPhone);
  if (!sendingE164) return NextResponse.json({ error: "Invalid sending phone number" }, { status: 400 });

  const twilio = Twilio(body.accountSid, body.authToken);
  const numbers = await twilio.incomingPhoneNumbers.list({ phoneNumber: sendingE164, limit: 1 });
  const status = numbers.length ? "active" : "pending_port";

  const admin = createSupabaseAdminClient();
  const { error } = await admin.from("twilio_connections").upsert(
    {
      tenant_id: body.tenantId,
      status,
      account_sid: body.accountSid,
      auth_token_ciphertext: encryptString(body.authToken),
      sending_phone_e164: sendingE164,
    },
    { onConflict: "tenant_id" },
  );

  if (error) {
    return NextResponse.json({ error: "Failed to save Twilio settings" }, { status: 500 });
  }

  return NextResponse.json({ status });
}

