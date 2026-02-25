import { NextResponse } from "next/server";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { normalizeToE164 } from "@/server/phone/normalize";
import { hashPhoneE164 } from "@/server/crypto/phone";
import { logEvent } from "@/server/events/log";
import { verifyTwilioSignature } from "@/server/twilio/signature";

function isOptOut(body: string) {
  const b = body.trim().toLowerCase();
  return ["stop", "stopall", "unsubscribe", "cancel", "end", "quit"].includes(b);
}

export async function POST(req: Request) {
  const form = await req.formData();
  const fromRaw = String(form.get("From") ?? "");
  const toRaw = String(form.get("To") ?? "");
  const body = String(form.get("Body") ?? "");

  const valid = await verifyTwilioSignature(req, form);
  if (!valid) return NextResponse.json({ error: "Invalid signature" }, { status: 403 });

  const from = normalizeToE164(fromRaw);
  const to = normalizeToE164(toRaw);

  if (!from || !to) return NextResponse.json({ ok: true });

  const admin = createSupabaseAdminClient();
  const { data: twilioConn } = await admin
    .from("twilio_connections")
    .select("tenant_id")
    .eq("sending_phone_e164", to)
    .maybeSingle();

  if (!twilioConn) return NextResponse.json({ ok: true });
  const tenantId = twilioConn.tenant_id as string;

  if (isOptOut(body)) {
    const phoneHash = hashPhoneE164(from);
    await admin
      .from("contacts")
      .update({ opt_out: true })
      .eq("tenant_id", tenantId)
      .eq("phone_e164_hash", phoneHash);

    await logEvent(tenantId, "sms_opt_out", { from });
  } else {
    await logEvent(tenantId, "sms_inbound", { from, body });
  }

  return NextResponse.json({ ok: true });
}

