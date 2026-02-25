import { NextResponse } from "next/server";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { logEvent } from "@/server/events/log";

export async function GET(
  _req: Request,
  { params }: { params: Promise<{ token: string }> },
) {
  const { token } = await params;
  const admin = createSupabaseAdminClient();

  const { data: rt, error: rtErr } = await admin
    .from("review_redirect_tokens")
    .select("tenant_id, survey_request_id, clicked_at")
    .eq("token", token)
    .maybeSingle();

  if (rtErr) return NextResponse.json({ error: "Failed" }, { status: 500 });
  if (!rt) return NextResponse.json({ error: "Not found" }, { status: 404 });

  if (!rt.clicked_at) {
    await admin.from("review_redirect_tokens").update({ clicked_at: new Date().toISOString() }).eq("token", token);
    await logEvent(rt.tenant_id, "google_review_link_clicked", {
      surveyRequestId: rt.survey_request_id,
      token,
    });
  }

  const { data: settings } = await admin
    .from("tenant_settings")
    .select("google_review_url")
    .eq("tenant_id", rt.tenant_id)
    .maybeSingle();

  const dest = settings?.google_review_url ?? "https://www.google.com";
  return NextResponse.redirect(dest);
}

