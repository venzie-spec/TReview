"use client";

import { useEffect, useState } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Bar,
  BarChart,
  Line,
  LineChart,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
  Cell,
} from "recharts";

type Kpis = {
  sms: { sent: number; delivered: number; failed: number; deliveredRate: number | null };
  survey: {
    responses: number;
    responseRate: number | null;
    avgRating: number | null;
    ratingDist: Array<{ rating: number; count: number }>;
    timeToSubmitAvgSeconds: number | null;
    responsesOverTime: Array<{ date: string; count: number }>;
  };
  outcomes: { googleClicks: number; lowRatingAlerts: number; fiveStarReviews: number };
};

function fmtPct(v: number | null) {
  if (v === null) return "—";
  return `${Math.round(v * 100)}%`;
}

function fmtSeconds(v: number | null) {
  if (v === null) return "—";
  if (v < 90) return `${Math.round(v)}s`;
  const mins = v / 60;
  if (mins < 90) return `${Math.round(mins)}m`;
  const hours = mins / 60;
  return `${hours.toFixed(1)}h`;
}

export function DashboardClient({ tenantId }: { tenantId: string }) {
  const [data, setData] = useState<Kpis | null>(null);

  useEffect(() => {
    fetch(`/api/tenant/kpis?tenantId=${encodeURIComponent(tenantId)}&days=30`)
      .then((r) => (r.ok ? r.json() : null))
      .then((j) => setData(j))
      .catch(() => {});
  }, [tenantId]);

  return (
    <div className="space-y-6">
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-medium">SMS delivered rate</CardTitle>
          </CardHeader>
          <CardContent className="text-2xl font-semibold">{fmtPct(data?.sms.deliveredRate ?? null)}</CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-medium">Survey response rate</CardTitle>
          </CardHeader>
          <CardContent className="text-2xl font-semibold">{fmtPct(data?.survey.responseRate ?? null)}</CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-medium">Average rating</CardTitle>
          </CardHeader>
          <CardContent className="text-2xl font-semibold">
            {data?.survey.avgRating ? data.survey.avgRating.toFixed(2) : "—"}
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-medium">Low-rating alerts</CardTitle>
          </CardHeader>
          <CardContent className="text-2xl font-semibold">{data?.outcomes.lowRatingAlerts ?? "—"}</CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-medium">Avg time to submit</CardTitle>
          </CardHeader>
          <CardContent className="text-2xl font-semibold">
            {fmtSeconds(data?.survey.timeToSubmitAvgSeconds ?? null)}
          </CardContent>
        </Card>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle className="text-sm font-medium">Ratings distribution (30d)</CardTitle>
          </CardHeader>
          <CardContent className="h-56">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={data?.survey.ratingDist ?? []}>
                <XAxis dataKey="rating" tickLine={false} axisLine={false} />
                <YAxis allowDecimals={false} tickLine={false} axisLine={false} width={24} />
                <Tooltip />
                <Bar dataKey="count" fill="var(--primary)" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-sm font-medium">Responses over time (30d)</CardTitle>
          </CardHeader>
          <CardContent className="h-56">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={data?.survey.responsesOverTime ?? []}>
                <XAxis dataKey="date" tickLine={false} axisLine={false} />
                <YAxis allowDecimals={false} tickLine={false} axisLine={false} width={24} />
                <Tooltip />
                <Line type="monotone" dataKey="count" stroke="var(--primary)" strokeWidth={2} dot={false} />
              </LineChart>
            </ResponsiveContainer>
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-sm font-medium">SMS delivery breakdown (30d)</CardTitle>
        </CardHeader>
        <CardContent className="h-56">
          <ResponsiveContainer width="100%" height="100%">
            <PieChart>
              <Pie
                dataKey="value"
                data={[
                  { name: "Delivered", value: data?.sms.delivered ?? 0 },
                  { name: "Failed", value: data?.sms.failed ?? 0 },
                  { name: "Other", value: (data?.sms.sent ?? 0) - (data?.sms.delivered ?? 0) - (data?.sms.failed ?? 0) },
                ]}
                innerRadius={50}
                outerRadius={80}
                paddingAngle={4}
              >
                <Cell fill="#16a34a" />
                <Cell fill="#f97316" />
                <Cell fill="#d4d4d8" />
              </Pie>
              <Tooltip />
            </PieChart>
          </ResponsiveContainer>
        </CardContent>
      </Card>
    </div>
  );
}

