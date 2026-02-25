"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { createSupabaseBrowserClient } from "@/lib/supabase/browser";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Alert, AlertDescription } from "@/components/ui/alert";

export default function LoginPage() {
  const router = useRouter();
  const supabase = useMemo(() => createSupabaseBrowserClient(), []);

  const [mode, setMode] = useState<"signIn" | "signUp">("signIn");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setBusy(true);

    try {
      if (!supabase) {
        setError("Supabase is not configured. Fill in NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY.");
        return;
      }

      const res =
        mode === "signUp"
          ? await supabase.auth.signUp({ email, password })
          : await supabase.auth.signInWithPassword({ email, password });

      if (res.error) {
        setError(res.error.message);
        return;
      }

      router.push("/setup");
      router.refresh();
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="min-h-screen bg-background px-4 py-12">
      <div className="mx-auto w-full max-w-md">
        <Card>
          <CardHeader>
            <CardTitle className="text-balance text-2xl">TReview</CardTitle>
            <CardDescription className="text-pretty">
              Sign in to your dashboard. Setup takes minutes.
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

            <div className="mb-6 flex gap-2">
              <Button
                type="button"
                variant={mode === "signIn" ? "default" : "secondary"}
                onClick={() => setMode("signIn")}
                className="flex-1"
              >
                Sign in
              </Button>
              <Button
                type="button"
                variant={mode === "signUp" ? "default" : "secondary"}
                onClick={() => setMode("signUp")}
                className="flex-1"
              >
                Create account
              </Button>
            </div>

            {error ? (
              <Alert variant="destructive" className="mb-4">
                <AlertDescription>{error}</AlertDescription>
              </Alert>
            ) : null}

            <form className="space-y-4" onSubmit={onSubmit}>
              <div className="space-y-2">
                <Label htmlFor="email">Email</Label>
                <Input
                  id="email"
                  type="email"
                  autoComplete="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  required
                  disabled={!supabase}
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="password">Password</Label>
                <Input
                  id="password"
                  type="password"
                  autoComplete={mode === "signUp" ? "new-password" : "current-password"}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  required
                  disabled={!supabase}
                />
              </div>
              <Button type="submit" className="w-full" disabled={busy || !supabase}>
                {busy ? "Working…" : mode === "signUp" ? "Create account" : "Sign in"}
              </Button>
            </form>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}

