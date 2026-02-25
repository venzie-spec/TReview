"use client";

import { useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Alert, AlertDescription } from "@/components/ui/alert";

export default function TenantSetupPage() {
  const router = useRouter();
  const params = useParams<{ tenantId: string }>();
  const tenantId = params.tenantId;

  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const [inboundWebhookUrl, setInboundWebhookUrl] = useState<string | null>(null);
  const [twilioStatus, setTwilioStatus] = useState<string | null>(null);

  const [twilio, setTwilio] = useState({
    accountSid: "",
    authToken: "",
    sendingPhone: "",
  });

  async function setupInbound() {
    setError(null);
    setBusy(true);
    try {
      const res = await fetch("/api/setup/inbound-email", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ tenantId }),
      });
      const json = (await res.json().catch(() => null)) as { webhookUrl?: string; error?: string } | null;
      if (!res.ok) {
        setError(json?.error ?? "Failed to enable inbound email");
        return;
      }
      setInboundWebhookUrl(json?.webhookUrl ?? null);
    } finally {
      setBusy(false);
    }
  }

  async function saveTwilio() {
    setError(null);
    setBusy(true);
    try {
      const res = await fetch("/api/setup/twilio", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ tenantId, ...twilio }),
      });
      const json = (await res.json().catch(() => null)) as { status?: string; error?: string } | null;
      if (!res.ok) {
        setError(json?.error ?? "Failed to save Twilio");
        return;
      }
      setTwilioStatus(json?.status ?? null);
    } finally {
      setBusy(false);
    }
  }

  useEffect(() => {
    setError(null);
  }, [tenantId]);

  return (
    <div className="min-h-screen bg-background px-4 py-10">
      <div className="mx-auto w-full max-w-3xl space-y-6">
        <div>
          <div className="text-2xl font-semibold tracking-tight">Finish setup</div>
          <div className="text-sm text-muted-foreground">Tenant: {tenantId}</div>
        </div>

        {error ? (
          <Alert variant="destructive">
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        ) : null}

        <Card>
          <CardHeader>
            <CardTitle className="text-base">Email trigger (works with any mailbox)</CardTitle>
            <CardDescription className="text-pretty">
              Use an inbound email provider (SendGrid/Mailgun/etc.) to post incoming emails to your tenant webhook.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <Button type="button" onClick={setupInbound} disabled={busy || !tenantId}>
              {inboundWebhookUrl ? "Regenerate webhook" : "Generate webhook URL"}
            </Button>

            {inboundWebhookUrl ? (
              <div className="rounded-md border bg-card p-3 text-sm">
                <div className="font-medium">Webhook URL</div>
                <div className="mt-1 break-all font-mono text-xs text-muted-foreground">
                  {inboundWebhookUrl}
                </div>
              </div>
            ) : null}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">Twilio (send from your ported number)</CardTitle>
            <CardDescription className="text-pretty">
              Enter your Twilio credentials and the business phone number that’s ported into Twilio.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-2 sm:col-span-2">
                <Label htmlFor="accountSid">Account SID</Label>
                <Input
                  id="accountSid"
                  value={twilio.accountSid}
                  onChange={(e) => setTwilio((s) => ({ ...s, accountSid: e.target.value }))}
                />
              </div>
              <div className="space-y-2 sm:col-span-2">
                <Label htmlFor="authToken">Auth token</Label>
                <Input
                  id="authToken"
                  type="password"
                  value={twilio.authToken}
                  onChange={(e) => setTwilio((s) => ({ ...s, authToken: e.target.value }))}
                />
              </div>
              <div className="space-y-2 sm:col-span-2">
                <Label htmlFor="sendingPhone">Sending phone (E.164)</Label>
                <Input
                  id="sendingPhone"
                  placeholder="+1..."
                  value={twilio.sendingPhone}
                  onChange={(e) => setTwilio((s) => ({ ...s, sendingPhone: e.target.value }))}
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <Button type="button" onClick={saveTwilio} disabled={busy || !tenantId}>
                Save Twilio
              </Button>
              {twilioStatus ? (
                <div className="text-sm text-muted-foreground">
                  Status: <span className="font-medium text-foreground">{twilioStatus}</span>
                </div>
              ) : null}
            </div>
          </CardContent>
        </Card>

        <Button
          type="button"
          className="w-full"
          disabled={!tenantId}
          onClick={() => router.push(`/t/${tenantId}/dashboard`)}
        >
          Go to dashboard
        </Button>
      </div>
    </div>
  );
}

