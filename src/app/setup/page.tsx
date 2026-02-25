"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { createSupabaseBrowserClient } from "@/lib/supabase/browser";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Alert, AlertDescription } from "@/components/ui/alert";

type BootstrapPayload = {
  businessName: string;
  googleReviewUrl: string;
  smsDelayMinutes: number;
  managerEmail?: string;
  managerPhone?: string;
  notifyManagerVia: Array<"email" | "sms">;
  initialSmsTemplate: string;
  goodRatingFollowupTemplate: string;
  lowRatingAlertTemplate: string;
};

export default function SetupPage() {
  const router = useRouter();
  const supabase = useMemo(() => createSupabaseBrowserClient(), []);

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [form, setForm] = useState<BootstrapPayload>({
    businessName: "",
    googleReviewUrl: "",
    smsDelayMinutes: 60,
    managerEmail: "",
    managerPhone: "",
    notifyManagerVia: ["email"],
    initialSmsTemplate:
      "Hi {{customer_name}}, thanks for your purchase at {{business_name}}. How was your experience? {{survey_link}}",
    goodRatingFollowupTemplate:
      "Thanks {{customer_name}}! Would you leave us a quick review? {{google_review_link}}",
    lowRatingAlertTemplate: "Low rating {{rating}} received from {{customer_name}}.",
  });

  useEffect(() => {
    if (!supabase) return;
    supabase.auth.getUser().then(({ data }) => {
      if (!data.user) router.replace("/login");
    });
  }, [router, supabase]);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      if (!supabase) {
        setError("Supabase is not configured. Fill in NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY.");
        return;
      }

      const res = await fetch("/api/setup/bootstrap", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          ...form,
          managerEmail: form.managerEmail?.trim() ? form.managerEmail.trim() : undefined,
          managerPhone: form.managerPhone?.trim() ? form.managerPhone.trim() : undefined,
        }),
      });

      const json = (await res.json().catch(() => null)) as { tenantId?: string; error?: string } | null;
      if (!res.ok) {
        setError(json?.error ?? "Setup failed");
        return;
      }

      router.replace(`/t/${json?.tenantId}/setup`);
      router.refresh();
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="min-h-screen bg-background px-4 py-10">
      <div className="mx-auto w-full max-w-2xl">
        <Card>
          <CardHeader>
            <CardTitle className="text-balance text-2xl">Quick setup</CardTitle>
            <CardDescription className="text-pretty">
              Set your defaults once. After this, everything runs automatically.
            </CardDescription>
          </CardHeader>
          <CardContent>
            {!supabase ? (
              <Alert variant="destructive" className="mb-6">
                <AlertDescription>
                  Supabase env vars are missing. Copy <span className="font-mono">.env.example</span> to{" "}
                  <span className="font-mono">.env.local</span> and fill in Supabase keys.
                </AlertDescription>
              </Alert>
            ) : null}

            {error ? (
              <Alert variant="destructive" className="mb-6">
                <AlertDescription>{error}</AlertDescription>
              </Alert>
            ) : null}

            <form className="space-y-8" onSubmit={onSubmit}>
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-2 sm:col-span-2">
                  <Label htmlFor="businessName">Business name</Label>
                  <Input
                    id="businessName"
                    value={form.businessName}
                    onChange={(e) => setForm((s) => ({ ...s, businessName: e.target.value }))}
                    required
                  />
                </div>

                <div className="space-y-2 sm:col-span-2">
                  <Label htmlFor="googleReviewUrl">Google review link</Label>
                  <Input
                    id="googleReviewUrl"
                    placeholder="https://g.page/r/..."
                    value={form.googleReviewUrl}
                    onChange={(e) => setForm((s) => ({ ...s, googleReviewUrl: e.target.value }))}
                    required
                  />
                </div>

                <div className="space-y-2">
                  <Label htmlFor="managerEmail">Manager email</Label>
                  <Input
                    id="managerEmail"
                    type="email"
                    value={form.managerEmail}
                    onChange={(e) => setForm((s) => ({ ...s, managerEmail: e.target.value }))}
                  />
                </div>

                <div className="space-y-2">
                  <Label htmlFor="managerPhone">Manager phone (optional)</Label>
                  <Input
                    id="managerPhone"
                    placeholder="+1..."
                    value={form.managerPhone}
                    onChange={(e) => setForm((s) => ({ ...s, managerPhone: e.target.value }))}
                  />
                </div>

                <div className="space-y-2">
                  <Label htmlFor="smsDelayMinutes">SMS delay (minutes)</Label>
                  <Input
                    id="smsDelayMinutes"
                    type="number"
                    min={0}
                    max={10080}
                    value={form.smsDelayMinutes}
                    onChange={(e) =>
                      setForm((s) => ({
                        ...s,
                        smsDelayMinutes: Number(e.target.value || 0),
                      }))
                    }
                    required
                  />
                </div>
              </div>

              <div className="space-y-4">
                <div className="text-sm font-medium">SMS templates</div>

                <div className="space-y-2">
                  <Label htmlFor="initialSmsTemplate">Initial survey SMS</Label>
                  <Input
                    id="initialSmsTemplate"
                    value={form.initialSmsTemplate}
                    onChange={(e) => setForm((s) => ({ ...s, initialSmsTemplate: e.target.value }))}
                    required
                  />
                </div>

                <div className="space-y-2">
                  <Label htmlFor="goodRatingFollowupTemplate">4–5 follow-up SMS</Label>
                  <Input
                    id="goodRatingFollowupTemplate"
                    value={form.goodRatingFollowupTemplate}
                    onChange={(e) =>
                      setForm((s) => ({ ...s, goodRatingFollowupTemplate: e.target.value }))
                    }
                    required
                  />
                </div>

                <div className="space-y-2">
                  <Label htmlFor="lowRatingAlertTemplate">Low-rating manager alert (internal)</Label>
                  <Input
                    id="lowRatingAlertTemplate"
                    value={form.lowRatingAlertTemplate}
                    onChange={(e) => setForm((s) => ({ ...s, lowRatingAlertTemplate: e.target.value }))}
                    required
                  />
                </div>

                <div className="text-xs text-muted-foreground">
                  Available placeholders: <span className="font-mono">{"{{customer_name}}"}</span>,{" "}
                  <span className="font-mono">{"{{business_name}}"}</span>,{" "}
                  <span className="font-mono">{"{{survey_link}}"}</span>,{" "}
                  <span className="font-mono">{"{{rating}}"}</span>,{" "}
                  <span className="font-mono">{"{{google_review_link}}"}</span>.
                </div>
              </div>

              <Button type="submit" className="w-full" disabled={busy || !supabase}>
                {busy ? "Saving…" : "Finish setup"}
              </Button>
            </form>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}

