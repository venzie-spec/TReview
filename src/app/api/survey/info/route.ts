import { NextResponse } from "next/server";
import { z } from "zod";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

const querySchema = z.object({ token: z.string().min(10) });

export async function GET(req: Request) {
  const url = new URL(req.url);
  const parsed = querySchema.safeParse({ token: url.searchParams.get("token") });
  if (!parsed.success) return NextResponse.json({ error: "Invalid token" }, { status: 400 });

  const admin = createSupabaseAdminClient();

  const { data: requestRow, error: reqErr } = await admin
    .from("survey_requests")
    .select("id, tenant_id, contact_id")
    .eq("token", parsed.data.token)
    .maybeSingle();

  if (reqErr) return NextResponse.json({ error: "Failed" }, { status: 500 });
  if (!requestRow) return NextResponse.json({ error: "Not found" }, { status: 404 });

  const { data: responseRow } = await admin
    .from("survey_responses")
    .select("id")
    .eq("survey_request_id", requestRow.id)
    .maybeSingle();

  const { data: settings } = await admin
    .from("tenant_settings")
    .select("business_name")
    .eq("tenant_id", requestRow.tenant_id)
    .maybeSingle();

  return NextResponse.json({
    businessName: settings?.business_name ?? "Your business",
    alreadyResponded: Boolean(responseRow),
  });
}

