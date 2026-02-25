import { NextResponse } from "next/server";
import { z } from "zod";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { newOpaqueToken } from "@/server/surveys/tokens";

const schema = z.object({ tenantId: z.string().uuid() });

export async function POST(req: Request) {
  const supabase = await createSupabaseServerClient();
  if (!supabase) return NextResponse.json({ error: "Supabase not configured" }, { status: 500 });

  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const parsed = schema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Invalid payload" }, { status: 400 });

  const { tenantId } = parsed.data;
  const { data: membership } = await supabase
    .from("tenant_memberships")
    .select("role")
    .eq("tenant_id", tenantId)
    .eq("user_id", user.id)
    .maybeSingle();

  if (!membership || !["owner", "admin"].includes(membership.role)) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const admin = createSupabaseAdminClient();

  const { data: existing } = await admin
    .from("email_connections")
    .select("id, metadata")
    .eq("tenant_id", tenantId)
    .eq("provider", "inbound_parse")
    .maybeSingle();

  const token =
    (existing?.metadata as { token?: string } | null | undefined)?.token ?? newOpaqueToken(12);

  const { error } = await admin.from("email_connections").upsert(
    {
      tenant_id: tenantId,
      provider: "inbound_parse",
      status: "active",
      metadata: { token },
    },
    { onConflict: "tenant_id,provider" },
  );

  if (error) return NextResponse.json({ error: "Failed" }, { status: 500 });

  const webhookUrl = `${process.env.BASE_URL ?? "http://localhost:3000"}/api/webhooks/email/inbound-parse/${token}`;
  return NextResponse.json({ ok: true, token, webhookUrl });
}

