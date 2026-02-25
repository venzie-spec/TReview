import { NextResponse } from "next/server";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { encryptString } from "@/server/crypto/secrets";
import { hashPhoneE164 } from "@/server/crypto/phone";
import { newOpaqueToken } from "@/server/surveys/tokens";
import { parseCustomerLead } from "@/server/email/parse";
import { logEvent } from "@/server/events/log";

export async function POST(req: Request, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const admin = createSupabaseAdminClient();

  const { data: conn } = await admin
    .from("email_connections")
    .select("tenant_id, metadata")
    .eq("provider", "inbound_parse")
    .eq("status", "active")
    .contains("metadata", { token })
    .maybeSingle();

  if (!conn) return NextResponse.json({ error: "Not found" }, { status: 404 });

  const ct = req.headers.get("content-type") ?? "";
  let from: string | undefined;
  let subject: string | undefined;
  let text: string | undefined;

  if (ct.includes("multipart/form-data") || ct.includes("application/x-www-form-urlencoded")) {
    const form = await req.formData();
    from = String(form.get("from") ?? "") || undefined;
    subject = String(form.get("subject") ?? "") || undefined;
    text = String(form.get("text") ?? form.get("body") ?? "") || undefined;
  } else {
    const body = (await req.json().catch(() => null)) as
      | { from?: string; subject?: string; text?: string; body?: string }
      | null;
    from = body?.from;
    subject = body?.subject;
    text = body?.text ?? body?.body;
  }

  const lead = parseCustomerLead({ from, subject, text });
  if (!lead.customerPhoneE164) {
    await logEvent(conn.tenant_id, "email_parse_no_phone", { from, subject });
    return NextResponse.json({
      ok: true,
      parsed:
        process.env.NODE_ENV === "production"
          ? undefined
          : {
              customerName: lead.customerName,
              customerPhoneE164: null,
              debug: { contentType: ct, from, subject, textLen: text?.length ?? 0 },
            },
    });
  }

  const phoneCiphertext = encryptString(lead.customerPhoneE164);
  const phoneHash = hashPhoneE164(lead.customerPhoneE164);

  const { data: settings } = await admin
    .from("tenant_settings")
    .select("sms_delay_minutes")
    .eq("tenant_id", conn.tenant_id)
    .maybeSingle();

  const delayMin = settings?.sms_delay_minutes ?? 60;
  const scheduledFor = new Date(Date.now() + delayMin * 60 * 1000).toISOString();

  const { data: contact, error: contactErr } = await admin
    .from("contacts")
    .upsert(
      {
        tenant_id: conn.tenant_id,
        name: lead.customerName ?? null,
        phone_ciphertext: phoneCiphertext,
        phone_e164_hash: phoneHash,
      },
      { onConflict: "tenant_id,phone_e164_hash" },
    )
    .select("id")
    .single();

  if (contactErr || !contact) {
    await logEvent(conn.tenant_id, "email_trigger_failed", { reason: "contact_upsert" });
    return NextResponse.json({ error: "Failed" }, { status: 500 });
  }

  const surveyToken = newOpaqueToken(24);
  const { error: srErr } = await admin.from("survey_requests").insert({
    tenant_id: conn.tenant_id,
    contact_id: contact.id,
    token: surveyToken,
    delivery_status: "queued",
    scheduled_for: scheduledFor,
  });

  if (srErr) {
    await logEvent(conn.tenant_id, "email_trigger_failed", { reason: "survey_insert" });
    return NextResponse.json({ error: "Failed" }, { status: 500 });
  }

  await logEvent(conn.tenant_id, "email_trigger_received", {
    scheduledFor,
    hasName: Boolean(lead.customerName),
  });

  return NextResponse.json({
    ok: true,
    scheduledFor,
    parsed:
      process.env.NODE_ENV === "production"
        ? undefined
        : { customerName: lead.customerName, customerPhoneE164: lead.customerPhoneE164 },
  });
}

