import { JOIN_KEY } from "@/lib/ek/collaborators";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { lovable } from "@/integrations/lovable/index";
import "@lovable.dev/cloud-auth-js/styles.css";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Brand } from "@/components/ek/Brand";
import { toast } from "sonner";
import { oauthReturnPath } from "@/lib/oauth-return-path";

export const Route = createFileRoute("/auth")({
  staticData: { sitemap: false },
  validateSearch: (s: Record<string, unknown>): { next?: string } => ({ next: oauthReturnPath(s.next) }),
  head: () => ({ meta: [
    { title: "Sign in — Forge & Ink" }, { name: "description", content: "Sign in to your Forge & Ink worlds." },
    { property: "og:title", content: "Sign in — Forge & Ink" }, { property: "og:description", content: "Sign in to your Forge & Ink worlds." },
    { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary_large_image" },
  ] }),
  component: AuthPage,
});

const GoogleG = () => (
  <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24"><path fill="#4285F4" d="M23.49 12.27c0-.79-.07-1.54-.19-2.27H12v4.51h6.47c-.29 1.48-1.14 2.73-2.4 3.58v3h3.86c2.26-2.09 3.56-5.17 3.56-8.82z"/><path fill="#34A853" d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.86-3c-1.08.72-2.45 1.16-4.07 1.16-3.13 0-5.78-2.11-6.73-4.96H1.29v3.09C3.26 21.3 7.31 24 12 24z"/><path fill="#FBBC05" d="M5.27 14.29c-.25-.72-.38-1.49-.38-2.29s.14-1.57.38-2.29V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.98-3.09z"/><path fill="#EA4335" d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.98 3.09c.95-2.85 3.6-4.96 6.73-4.96z"/></svg>
);

function AuthPage() {
  const navigate = useNavigate();
  const { next: returnTo } = Route.useSearch();
  const next = returnTo ?? "/";
  const [mode, setMode] = useState<"in" | "up">("in");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);

  useEffect(() => {
    const goNext = () => { if (next !== "/") { window.location.replace(next); return; } const j = localStorage.getItem(JOIN_KEY); if (j) navigate({ to: "/join/$code", params: { code: j }, replace: true }); else navigate({ to: "/projects", replace: true }); };
    supabase.auth.getSession().then(({ data }) => { if (data.session) goNext(); });
    const { data } = supabase.auth.onAuthStateChange((_e, s) => { if (s) goNext(); });
    return () => data.subscription.unsubscribe();
  }, [navigate, next]);

  async function submit(e: React.FormEvent) {
    e.preventDefault(); setBusy(true);
    try {
      if (mode === "in") {
        const { error } = await supabase.auth.signInWithPassword({ email, password });
        if (error) throw error;
      } else {
        const { data, error } = await supabase.auth.signUp({ email, password, options: { emailRedirectTo: new URL(next !== "/" ? next : "/projects", window.location.origin).href } });
        if (error) throw error;
        if (!data.session) setSent(true);
      }
    } catch (err) { toast.error((err as Error).message); } finally { setBusy(false); }
  }
  async function oauth(p: "google" | "apple") {
    const callback = new URL("/auth", window.location.origin);
    if (next !== "/") callback.searchParams.set("next", next);
    const r = await lovable.auth.signInWithOAuth(p, { redirect_uri: callback.href });
    if (r.error) toast.error(r.error.message ?? "Sign in failed");
  }

  return (
    <div className="grid min-h-screen justify-items-center bg-background px-4 pb-10 pt-[12vh]">
      <div className="w-full max-w-sm">
        <Link to="/" className="mb-8 inline-block"><Brand /></Link>
        <h1 className="text-3xl font-semibold">{mode === "in" ? "Welcome back" : "Begin a world"}</h1>
        <p className="mt-1 text-sm text-muted-foreground">Every world begins with a spark.</p>
        {sent ? (
          <div className="mt-8 rounded-lg border bg-card p-5 text-sm">Check <b>{email}</b> for a confirmation link, then come back to sign in.</div>
        ) : (
          <>
            <div className={mode === "up" ? "mt-4 space-y-2" : "mt-8 space-y-2"}>
              <Button variant="outline" type="button" onClick={() => oauth("google")} className="flex h-11 w-full items-center justify-center gap-2.5 rounded-md border border-border bg-card text-sm font-medium hover:bg-accent">
                <GoogleG /> Continue with Google
              </Button>
              <Button type="button" onClick={() => oauth("apple")} className="h-11 w-full rounded-md bg-foreground text-sm font-medium text-background hover:bg-foreground/90">Continue with Apple</Button>
            </div>
            <div className="my-6 flex items-center gap-3 text-xs text-muted-foreground"><span className="h-px flex-1 bg-border" />or<span className="h-px flex-1 bg-border" /></div>
            <form onSubmit={submit} className="space-y-4">
              <div className="space-y-1.5"><Label htmlFor="email">Email</Label><Input id="email" type="email" required value={email} onChange={(e) => setEmail(e.target.value)} className="h-11" /></div>
              <div className="space-y-1.5"><Label htmlFor="pw">Password</Label><Input id="pw" type="password" required minLength={6} value={password} onChange={(e) => setPassword(e.target.value)} className="h-11" /></div>
              <Button type="submit" className="h-11 w-full" disabled={busy}>{busy ? "Please wait…" : mode === "in" ? "Sign in" : "Create account"}</Button>
            </form>
            <Button variant="link" className="mt-5 h-auto px-0 text-sm text-muted-foreground hover:text-foreground" onClick={() => setMode(mode === "in" ? "up" : "in")}>
              {mode === "in" ? "New here? Create an account" : "Already have an account? Sign in"}
            </Button>
          </>
        )}
      </div>
    </div>
  );
}
