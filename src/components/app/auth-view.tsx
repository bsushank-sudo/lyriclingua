"use client";

import { useState, type FormEvent } from "react";
import { ArrowRight, Loader2, Music2, ShieldCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { api } from "@/lib/api";
import { toast } from "sonner";

interface AuthViewProps {
  onAuthed: (username: string) => void;
  onGuest: () => void;
}

export function AuthView({ onAuthed, onGuest }: AuthViewProps) {
  const [tab, setTab] = useState<"signin" | "register">("signin");
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      const res =
        tab === "signin"
          ? await api.auth.login(username, password)
          : await api.auth.register(username, password);
      toast.success(
        tab === "signin" ? `Welcome back, ${res.username}.` : `Account created. Welcome, ${res.username}.`,
      );
      onAuthed(res.username);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mx-auto flex w-full max-w-md flex-col items-center gap-6 py-8">
      <div className="flex flex-col items-center gap-3 text-center">
        <span className="grid size-14 place-items-center rounded-2xl bg-primary text-primary-foreground shadow-lg shadow-primary/20">
          <Music2 className="size-7" />
        </span>
        <h1 className="font-display text-3xl font-semibold tracking-tight">LyricLingua</h1>
        <p className="max-w-xs text-sm text-muted-foreground">
          Learn languages through the songs you love, one line at a time.
        </p>
      </div>

      <Card className="w-full shadow-sm">
        <CardContent className="pt-6">
          <Tabs
            value={tab}
            onValueChange={(v) => {
              setTab(v as "signin" | "register");
              setError(null);
            }}
          >
            <TabsList className="grid w-full grid-cols-2">
              <TabsTrigger value="signin">Sign in</TabsTrigger>
              <TabsTrigger value="register">Create account</TabsTrigger>
            </TabsList>
          </Tabs>

          <form onSubmit={submit} className="mt-5 space-y-4">
            <div className="space-y-2">
              <Label htmlFor="username">Username</Label>
              <Input
                id="username"
                autoComplete="username"
                placeholder="luciasongs"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                required
                minLength={3}
                maxLength={24}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="password">Password</Label>
              <Input
                id="password"
                type="password"
                autoComplete={tab === "signin" ? "current-password" : "new-password"}
                placeholder="At least 6 characters"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
                minLength={6}
                maxLength={100}
              />
            </div>
            {error && (
              <p className="text-sm text-destructive" role="alert">
                {error}
              </p>
            )}
            <Button type="submit" className="w-full gap-2" disabled={busy}>
              {busy ? <Loader2 className="size-4 animate-spin" /> : <ArrowRight className="size-4" />}
              {tab === "signin" ? "Sign in" : "Create account"}
            </Button>
          </form>

          <div className="my-4 flex items-center gap-3 text-xs text-muted-foreground">
            <span className="h-px flex-1 bg-border" />
            <span>or</span>
            <span className="h-px flex-1 bg-border" />
          </div>
          <Button variant="ghost" className="w-full" onClick={onGuest}>
            Continue without an account
          </Button>
        </CardContent>
      </Card>

      <p className="flex max-w-sm items-start gap-2 text-xs text-muted-foreground">
        <ShieldCheck className="mt-0.5 size-3.5 shrink-0" />
        We only store your username and a hashed password. All progress, word logs and flashcards live in this
        browser and never leave your device.
      </p>
    </div>
  );
}
