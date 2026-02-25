import { NextResponse } from "next/server";
import { z } from "zod";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { normalizeToE164 } from "@/server/phone/normalize";
import { encryptString } from "@/server/crypto/secrets";
import { hashPhoneE164 } from "@/server/crypto/phone";
import { newOpaqueToken } from "@/server/surveys/tokens";
import { renderTemplate } from "@/server/templates/render";
import { sendTenantSms } from "@/server/sms/send";
import { logEvent } from "@/server/events/log";

const schema = z.object({
  tenantId: z.string().uuid(),
  customerName: z.string().min(1).max(120),
  customerPhone: z.string().min(4).max(32),
});

export async function POST(req: Request) {
  const supabase = await createSupabaseServerClient();
  if (!supabase) return NextResponse.json({ error: "Supabase not configured" }, { status: 500 });

  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const parsed = schema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Invalid payload" }, { status: 400 });

  const { tenantId, customerName, customerPhone } = parsed.data;

  const { data: membership } = await supabase
    .from("tenant_memberships")
    .select("role")
    .eq("tenant_id", tenantId)
    .eq("user_id", user.id)
    .maybeSingle();

  if (!membership || !["owner", "admin"].includes(membership.role)) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const e164 = normalizeToE164(customerPhone);
  if (!e164) return NextResponse.json({ error: "Invalid customer phone number" }, { status: 400 });

  const admin = createSupabaseAdminClient();

  const phoneHash = hashPhoneE164(e164);
  const { data: contact, error: contactErr } = await admin
    .from("contacts")
    .upsert(
      {
        tenant_id: tenantId,
        name: customerName,
        phone_ciphertext: encryptString(e164),
        phone_e164_hash: phoneHash,
      },
      { onConflict: "tenant_id,phone_e164_hash" },
    )
    .select("id, opt_out")
    .single();

  if (contactErr || !contact) return NextResponse.json({ error: "Failed to upsert contact" }, { status: 500 });

  if (contact.opt_out) {
    await logEvent(tenantId, "sms_suppressed_opt_out", { contactId: contact.id });
    return NextResponse.json({ ok: false, error: "Contact is opted out" }, { status: 409 });
  }

  const token = newOpaqueToken(24);
  const { data: settings } = await admin
    .from("tenant_settings")
    .select("business_name, initial_sms_template")
    .eq("tenant_id", tenantId)
    .maybeSingle();

  const surveyLink = `${process.env.BASE_URL ?? "http://localhost:3000"}/s/${token}`;
  const smsBody = renderTemplate(settings?.initial_sms_template ?? "", {
    customer_name: customerName,
    business_name: settings?.business_name ?? "",
    survey_link: surveyLink,
  });

  const { data: sr, error: srErr } = await admin
    .from("survey_requests")
    .insert({
      tenant_id: tenantId,
      contact_id: contact.id,
      token,
      scheduled_for: new Date().toISOString(),
      sent_at: new Date().toISOString(),
      delivery_status: "sent",
    })
    .select("id")
    .single();

  if (srErr || !sr) return NextResponse.json({ error: "Failed to create survey request" }, { status: 500 });

  const statusCallbackUrl = `${process.env.BASE_URL ?? "http://localhost:3000"}/api/webhooks/twilio/status`;
  const message = await sendTenantSms({
    tenantId,
    to: e164,
    body: smsBody,
    statusCallbackUrl,
    metadata: { kind: "survey_initial", surveyRequestId: sr.id },
  });

  await admin
    .from("survey_requests")
    .update({ twilio_message_sid: message.sid })
    .eq("id", sr.id);

  await logEvent(tenantId, "survey_sms_triggered", { surveyRequestId: sr.id });

  return NextResponse.json({ ok: true, token, surveyLink, messageSid: message.sid });
}

