import { NextResponse } from "next/server";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { decryptString } from "@/server/crypto/secrets";
import { renderTemplate } from "@/server/templates/render";
import { sendTenantSms } from "@/server/sms/send";
import { logEvent } from "@/server/events/log";

function isAuthorized(req: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret) return true; // dev default
  return req.headers.get("x-cron-secret") === secret;
}

export async function POST(req: Request) {
  if (!isAuthorized(req)) return NextResponse.json({ error: "Forbidden" }, { status: 403 });

  const admin = createSupabaseAdminClient();
  const nowIso = new Date().toISOString();

  const { data: due, error } = await admin
    .from("survey_requests")
    .select("id, tenant_id, contact_id, token")
    .eq("delivery_status", "queued")
    .lte("scheduled_for", nowIso)
    .is("sent_at", null)
    .limit(50);

  if (error) return NextResponse.json({ error: "Failed" }, { status: 500 });

  let sent = 0;
  for (const sr of due ?? []) {
    try {
      const [{ data: settings }, { data: contact }] = await Promise.all([
        admin
          .from("tenant_settings")
          .select("business_name, initial_sms_template")
          .eq("tenant_id", sr.tenant_id)
          .maybeSingle(),
        admin.from("contacts").select("name, phone_ciphertext, opt_out").eq("id", sr.contact_id).maybeSingle(),
      ]);

      if (contact?.opt_out) {
        await logEvent(sr.tenant_id, "sms_suppressed_opt_out", {
          contactId: sr.contact_id,
          surveyRequestId: sr.id,
        });
        continue;
      }

      const customerName = contact?.name ?? "";
      const customerPhoneE164 = contact?.phone_ciphertext ? decryptString(contact.phone_ciphertext) : null;
      if (!customerPhoneE164) throw new Error("Missing customer phone.");

      const surveyLink = `${process.env.BASE_URL ?? "http://localhost:3000"}/s/${sr.token}`;
      const body = renderTemplate(settings?.initial_sms_template ?? "", {
        customer_name: customerName,
        business_name: settings?.business_name ?? "",
        survey_link: surveyLink,
      });

      const statusCallbackUrl = `${process.env.BASE_URL ?? "http://localhost:3000"}/api/webhooks/twilio/status`;
      const message = await sendTenantSms({
        tenantId: sr.tenant_id,
        to: customerPhoneE164,
        body,
        statusCallbackUrl,
        metadata: { kind: "survey_initial", surveyRequestId: sr.id },
      });

      await admin
        .from("survey_requests")
        .update({
          sent_at: new Date().toISOString(),
          delivery_status: "sent",
          twilio_message_sid: message.sid,
          last_error: null,
        })
        .eq("id", sr.id);

      await logEvent(sr.tenant_id, "survey_sms_sent", {
        surveyRequestId: sr.id,
        messageSid: message.sid,
      });

      sent += 1;
    } catch (e) {
      const msg = e instanceof Error ? e.message : "Unknown error";
      await admin.from("survey_requests").update({ last_error: msg }).eq("id", sr.id);
      await logEvent(sr.tenant_id, "survey_sms_failed", { surveyRequestId: sr.id, error: msg });
    }
  }

  return NextResponse.json({ ok: true, due: due?.length ?? 0, sent });
}

