import { NextResponse } from "next/server";
import { z } from "zod";
import { createSupabaseServerClient } from "@/lib/supabase/server";

const querySchema = z.object({
  tenantId: z.string().uuid(),
  days: z.coerce.number().int().min(1).max(365).default(30),
});

export async function GET(req: Request) {
  const supabase = await createSupabaseServerClient();
  if (!supabase) return NextResponse.json({ error: "Supabase not configured" }, { status: 500 });

  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const url = new URL(req.url);
  const parsed = querySchema.safeParse({
    tenantId: url.searchParams.get("tenantId"),
    days: url.searchParams.get("days") ?? undefined,
  });
  if (!parsed.success) return NextResponse.json({ error: "Invalid query" }, { status: 400 });

  const { tenantId, days } = parsed.data;

  const { data: membership } = await supabase
    .from("tenant_memberships")
    .select("tenant_id")
    .eq("tenant_id", tenantId)
    .eq("user_id", user.id)
    .maybeSingle();
  if (!membership) return NextResponse.json({ error: "Forbidden" }, { status: 403 });

  const since = new Date(Date.now() - days * 24 * 60 * 60 * 1000).toISOString();

  const [{ data: requests }, { data: responses }, { data: alerts }, { data: events }] = await Promise.all([
    supabase
      .from("survey_requests")
      .select("id, sent_at, delivered_at, delivery_status")
      .eq("tenant_id", tenantId)
      .gte("created_at", since),
    supabase
      .from("survey_responses")
      .select("id, rating, responded_at, survey_request_id")
      .eq("tenant_id", tenantId)
      .gte("responded_at", since),
    supabase
      .from("alerts")
      .select("id, type, created_at")
      .eq("tenant_id", tenantId)
      .gte("created_at", since),
    supabase
      .from("events")
      .select("id, type, occurred_at")
      .eq("tenant_id", tenantId)
      .gte("occurred_at", since),
  ]);

  const sent = requests?.length ?? 0;
  const delivered = (requests ?? []).filter((r) => r.delivery_status === "delivered").length;
  const failed = (requests ?? []).filter((r) => r.delivery_status === "failed").length;
  const responseCount = responses?.length ?? 0;

  const avgRating =
    responseCount === 0 ? null : (responses ?? []).reduce((sum, r) => sum + (r.rating ?? 0), 0) / responseCount;

  const ratingDist = [1, 2, 3, 4, 5].map((r) => ({
    rating: r,
    count: (responses ?? []).filter((x) => x.rating === r).length,
  }));

  const lowRatingAlerts = (alerts ?? []).filter((a) => a.type === "low_rating").length;
  const googleClicks = (events ?? []).filter((e) => e.type === "google_review_link_clicked").length;

  const smsDeliveredRate = sent === 0 ? null : delivered / sent;
  const surveyResponseRate = delivered === 0 ? null : responseCount / delivered;

  type RequestRow = { id: unknown; sent_at: unknown; delivered_at: unknown; delivery_status: unknown };
  const requestById = new Map<string, RequestRow>();
  for (const r of requests ?? []) {
    requestById.set(String(r.id), r);
  }

  const timeDiffs: number[] = [];
  const responsesOverTime: { date: string; count: number }[] = [];
  const byDate: Record<string, number> = {};

  for (const r of responses ?? []) {
    const reqRow = requestById.get(String(r.survey_request_id));
    if (reqRow?.sent_at && r.responded_at) {
      const sentAt = new Date(reqRow.sent_at as string).getTime();
      const respondedAt = new Date(r.responded_at as string).getTime();
      if (!Number.isNaN(sentAt) && !Number.isNaN(respondedAt) && respondedAt >= sentAt) {
        timeDiffs.push((respondedAt - sentAt) / 1000);
      }
    }

    if (r.responded_at) {
      const d = new Date(r.responded_at as string);
      const key = d.toISOString().slice(0, 10);
      byDate[key] = (byDate[key] ?? 0) + 1;
    }
  }

  for (const [date, count] of Object.entries(byDate).sort(([a], [b]) => (a < b ? -1 : 1))) {
    responsesOverTime.push({ date, count });
  }

  const avgTimeToSubmitSeconds =
    timeDiffs.length === 0 ? null : timeDiffs.reduce((sum, x) => sum + x, 0) / timeDiffs.length;

  const fiveStarReviews = (responses ?? []).filter((r) => r.rating === 5).length;

  return NextResponse.json({
    windowDays: days,
    sms: { sent, delivered, failed, deliveredRate: smsDeliveredRate },
    survey: {
      responses: responseCount,
      responseRate: surveyResponseRate,
      avgRating,
      ratingDist,
      timeToSubmitAvgSeconds: avgTimeToSubmitSeconds,
      responsesOverTime,
    },
    outcomes: { googleClicks, lowRatingAlerts, fiveStarReviews },
  });
}

