import { NextResponse } from "next/server";
import { z } from "zod";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { encryptString } from "@/server/crypto/secrets";
import { hashPhoneE164 } from "@/server/crypto/phone";
import { normalizeToE164 } from "@/server/phone/normalize";

const schema = z.object({
  businessName: z.string().min(1).max(120),
  googleReviewUrl: z.string().url(),
  smsDelayMinutes: z.number().int().min(0).max(10080).default(60),
  managerEmail: z.string().email().optional(),
  managerPhone: z.string().min(4).max(32).optional(),
  notifyManagerVia: z.array(z.enum(["email", "sms"])).default(["email"]),

  initialSmsTemplate: z.string().min(1).max(600),
  goodRatingFollowupTemplate: z.string().min(1).max(600),
  lowRatingAlertTemplate: z.string().min(1).max(600),
});

export async function POST(req: Request) {
  const supabase = await createSupabaseServerClient();
  if (!supabase) {
    return NextResponse.json(
      { error: "Supabase is not configured on the server." },
      { status: 500 },
    );
  }
  const {
    data: { user },
    error: userErr,
  } = await supabase.auth.getUser();

  if (userErr || !user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const parsed = schema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid payload" }, { status: 400 });
  }

  const admin = createSupabaseAdminClient();
  const body = parsed.data;

  let managerPhoneCiphertext: string | null = null;
  let managerPhoneHash: string | null = null;

  if (body.managerPhone) {
    const e164 = normalizeToE164(body.managerPhone);
    if (!e164) {
      return NextResponse.json({ error: "Invalid manager phone number" }, { status: 400 });
    }
    managerPhoneCiphertext = encryptString(e164);
    managerPhoneHash = hashPhoneE164(e164);
  }

  const { data: tenant, error: tenantErr } = await admin
    .from("tenants")
    .insert({ name: body.businessName })
    .select("id")
    .single();

  if (tenantErr || !tenant) {
    return NextResponse.json({ error: "Failed to create tenant" }, { status: 500 });
  }

  const tenantId = tenant.id as string;

  const { error: membershipErr } = await admin.from("tenant_memberships").insert({
    tenant_id: tenantId,
    user_id: user.id,
    role: "owner",
  });

  if (membershipErr) {
    return NextResponse.json({ error: "Failed to create membership" }, { status: 500 });
  }

  const { error: settingsErr } = await admin.from("tenant_settings").insert({
    tenant_id: tenantId,
    business_name: body.businessName,
    google_review_url: body.googleReviewUrl,
    sms_delay_minutes: body.smsDelayMinutes,
    manager_email: body.managerEmail ?? null,
    manager_phone_ciphertext: managerPhoneCiphertext,
    manager_phone_e164_hash: managerPhoneHash,
    notify_manager_via: body.notifyManagerVia,
    initial_sms_template: body.initialSmsTemplate,
    good_rating_followup_template: body.goodRatingFollowupTemplate,
    low_rating_alert_template: body.lowRatingAlertTemplate,
  });

  if (settingsErr) {
    return NextResponse.json({ error: "Failed to create settings" }, { status: 500 });
  }

  return NextResponse.json({ tenantId });
}

