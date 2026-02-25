import { NextResponse } from "next/server";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { logEvent } from "@/server/events/log";
import { verifyTwilioSignature } from "@/server/twilio/signature";

function normalizeStatus(status: string) {
  const s = status.toLowerCase();
  if (s === "delivered") return "delivered" as const;
  if (s === "failed" || s === "undelivered") return "failed" as const;
  if (s === "sent") return "sent" as const;
  return "queued" as const;
}

export async function POST(req: Request) {
  const form = await req.formData();
  const messageSid = String(form.get("MessageSid") ?? "");
  const messageStatus = String(form.get("MessageStatus") ?? "");
  const to = String(form.get("To") ?? "");

  if (!messageSid) return NextResponse.json({ ok: true });

  const valid = await verifyTwilioSignature(req, form);
  if (!valid) return NextResponse.json({ error: "Invalid signature" }, { status: 403 });

  const admin = createSupabaseAdminClient();
  const { data: sr } = await admin
    .from("survey_requests")
    .select("id, tenant_id, delivery_status")
    .eq("twilio_message_sid", messageSid)
    .maybeSingle();

  if (!sr) return NextResponse.json({ ok: true });

  const nextStatus = normalizeStatus(messageStatus);
  const deliveredAt = nextStatus === "delivered" ? new Date().toISOString() : null;

  await admin
    .from("survey_requests")
    .update({
      delivery_status: nextStatus,
      delivered_at: deliveredAt ?? undefined,
    })
    .eq("id", sr.id);

  await logEvent(sr.tenant_id, "sms_delivery_update", {
    messageSid,
    status: nextStatus,
    to,
    surveyRequestId: sr.id,
  });

  return NextResponse.json({ ok: true });
}

