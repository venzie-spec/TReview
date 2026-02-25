"use client";

import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";

export default function SurveyPage({ params }: { params: { token: string } }) {
  const token = params.token;

  const [businessName, setBusinessName] = useState<string>("Your business");
  const [alreadyResponded, setAlreadyResponded] = useState(false);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<null | { rating: number; followup: "sms" | "none" }>(null);

  useEffect(() => {
    fetch(`/api/survey/info?token=${encodeURIComponent(token)}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((j) => {
        if (!j) return;
        setBusinessName(j.businessName ?? "Your business");
        setAlreadyResponded(Boolean(j.alreadyResponded));
      })
      .catch(() => {});
  }, [token]);

  async function submit(rating: number) {
    setBusy(true);
    try {
      const res = await fetch("/api/survey/submit", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ token, rating }),
      });
      const json = (await res.json().catch(() => null)) as
        | { ok?: boolean; rating?: number; followup?: "sms" | "none" }
        | null;
      if (!res.ok || !json?.ok) return;
      setDone({ rating: json.rating ?? rating, followup: json.followup ?? "none" });
    } finally {
      setBusy(false);
    }
  }

  const title = alreadyResponded || done ? "Thanks" : "Quick question";

  return (
    <div className="min-h-screen bg-background px-4 py-10">
      <div className="mx-auto w-full max-w-md">
        <Card>
          <CardHeader className="space-y-1">
            <CardTitle className="text-balance text-2xl">{title}</CardTitle>
            <div className="text-sm text-muted-foreground">{businessName}</div>
          </CardHeader>
          <CardContent className="space-y-6">
            {alreadyResponded ? (
              <div className="text-sm text-muted-foreground">We already received your response.</div>
            ) : done ? (
              <div className="space-y-2">
                <div className="text-sm text-muted-foreground">
                  Rating received: <span className="font-medium text-foreground">{done.rating}</span>
                </div>
                {done.followup === "sms" ? (
                  <div className="text-sm text-muted-foreground">
                    Check your phone — we just sent a link to leave a Google review.
                  </div>
                ) : (
                  <div className="text-sm text-muted-foreground">Thank you. A manager will review your feedback.</div>
                )}
              </div>
            ) : (
              <>
                <div className="text-sm text-muted-foreground">How was your experience?</div>
                <div className="grid grid-cols-5 gap-2">
                  {[1, 2, 3, 4, 5].map((r) => (
                    <Button
                      key={r}
                      type="button"
                      variant={r >= 4 ? "default" : "secondary"}
                      className="h-12 text-base"
                      disabled={busy}
                      onClick={() => submit(r)}
                    >
                      {r}
                    </Button>
                  ))}
                </div>
                <div className="text-xs text-muted-foreground">
                  Tap a number. If you choose 4–5, you’ll get a text with a Google review link.
                </div>
              </>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}

