import { NextResponse } from "next/server";
import { z } from "zod";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { decryptString } from "@/server/crypto/secrets";
import { logEvent } from "@/server/events/log";
import { newOpaqueToken } from "@/server/surveys/tokens";
import { renderTemplate } from "@/server/templates/render";
import { sendTenantSms } from "@/server/sms/send";

const schema = z.object({
  token: z.string().min(10),
  rating: z.number().int().min(1).max(5),
});

export async function POST(req: Request) {
  const parsed = schema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Invalid payload" }, { status: 400 });

  const admin = createSupabaseAdminClient();
  const { token, rating } = parsed.data;

  const { data: requestRow, error: reqErr } = await admin
    .from("survey_requests")
    .select("id, tenant_id, contact_id, sent_at")
    .eq("token", token)
    .maybeSingle();

  if (reqErr) return NextResponse.json({ error: "Failed" }, { status: 500 });
  if (!requestRow) return NextResponse.json({ error: "Not found" }, { status: 404 });

  const { data: existing } = await admin
    .from("survey_responses")
    .select("id, responded_at")
    .eq("survey_request_id", requestRow.id)
    .maybeSingle();

  if (!existing) {
    const { error: insErr } = await admin.from("survey_responses").insert({
      tenant_id: requestRow.tenant_id,
      survey_request_id: requestRow.id,
      rating,
    });
    if (insErr) return NextResponse.json({ error: "Failed" }, { status: 500 });
  }

  await logEvent(requestRow.tenant_id, "survey_response_received", {
    rating,
    surveyRequestId: requestRow.id,
  });

  // 4-5: send follow-up SMS with tracked Google link (SMS-only flow)
  if (rating >= 4) {
    const redirectToken = newOpaqueToken(18);
    await admin.from("review_redirect_tokens").insert({
      token: redirectToken,
      tenant_id: requestRow.tenant_id,
      survey_request_id: requestRow.id,
    });

    const { data: settings } = await admin
      .from("tenant_settings")
      .select("business_name, good_rating_followup_template")
      .eq("tenant_id", requestRow.tenant_id)
      .maybeSingle();

    const { data: contact } = await admin
      .from("contacts")
      .select("name, phone_ciphertext, opt_out")
      .eq("id", requestRow.contact_id)
      .maybeSingle();

    const customerName = contact?.name ?? "";
    if (contact?.opt_out) {
      await logEvent(requestRow.tenant_id, "sms_suppressed_opt_out", {
        surveyRequestId: requestRow.id,
        contactId: requestRow.contact_id,
      });
      return NextResponse.json({
        ok: true,
        rating,
        followup: "none",
      });
    }
    const customerPhoneE164 = contact?.phone_ciphertext ? decryptString(contact.phone_ciphertext) : null;

    const googleReviewLink = `${process.env.BASE_URL ?? "http://localhost:3000"}/r/${redirectToken}`;
    const body = renderTemplate(settings?.good_rating_followup_template ?? "", {
      customer_name: customerName,
      business_name: settings?.business_name ?? "",
      rating,
      google_review_link: googleReviewLink,
    });

    if (customerPhoneE164) {
      await sendTenantSms({
        tenantId: requestRow.tenant_id,
        to: customerPhoneE164,
        body,
        metadata: { kind: "good_followup", surveyRequestId: requestRow.id },
      });
    }

    await logEvent(requestRow.tenant_id, "google_followup_sms_queued", {
      surveyRequestId: requestRow.id,
      redirectToken,
    });
  }

  // <=3: create alert + notify manager (notification transport implemented later)
  if (rating <= 3) {
    const { data: settings } = await admin
      .from("tenant_settings")
      .select("business_name, manager_email, manager_phone_ciphertext, notify_manager_via, low_rating_alert_template")
      .eq("tenant_id", requestRow.tenant_id)
      .maybeSingle();

    const { data: contact } = await admin
      .from("contacts")
      .select("name")
      .eq("id", requestRow.contact_id)
      .maybeSingle();

    const customerName = contact?.name ?? "";
    const managerPhoneE164 = settings?.manager_phone_ciphertext
      ? decryptString(settings.manager_phone_ciphertext)
      : null;

    await admin.from("alerts").insert({
      tenant_id: requestRow.tenant_id,
      type: "low_rating",
      payload: { rating, surveyRequestId: requestRow.id, customerName },
    });

    const notify = (settings?.notify_manager_via ?? []) as string[];
    const alertBody = renderTemplate(settings?.low_rating_alert_template ?? "", {
      rating,
      customer_name: customerName,
      business_name: settings?.business_name ?? "",
    });

    if (notify.includes("sms") && managerPhoneE164) {
      await sendTenantSms({
        tenantId: requestRow.tenant_id,
        to: managerPhoneE164,
        body: alertBody,
        metadata: { kind: "manager_low_rating_alert", rating, surveyRequestId: requestRow.id },
      });
    }

    if (notify.includes("email") && settings?.manager_email) {
      await logEvent(requestRow.tenant_id, "manager_email_alert_pending", {
        to: settings.manager_email,
        rating,
        surveyRequestId: requestRow.id,
      });
    }

    await logEvent(requestRow.tenant_id, "low_rating_alert_created", {
      rating,
      surveyRequestId: requestRow.id,
    });
  }

  return NextResponse.json({
    ok: true,
    rating,
    followup: rating >= 4 ? "sms" : "none",
  });
}

