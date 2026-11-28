import { createFileRoute, Link, redirect } from "@tanstack/react-router";
import { useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Brand } from "@/components/ek/Brand";
import { Button } from "@/components/ui/button";

export const Route = createFileRoute("/.lovable/oauth/consent")({
  ssr: false,
  staticData: { sitemap: false },
  head: () => ({ meta: [
    { title: "Connect an assistant — Forge & Ink" },
    { name: "description", content: "Review and approve an assistant's access to your Forge & Ink account." },
    { property: "og:title", content: "Connect an assistant — Forge & Ink" },
    { property: "og:description", content: "Secure assistant connections for your worlds and lore." },
    { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary" },
  ] }),
  validateSearch: (s: Record<string, unknown>) => ({ authorization_id: typeof s.authorization_id === "string" ? s.authorization_id : "" }),
  beforeLoad: async ({ search, location }) => {
    if (!search.authorization_id) throw new Error("This connection link is incomplete. Start again from your assistant.");
    const { data, error } = await supabase.auth.getSession();
    if (error) throw new Error("Could not check your sign-in. Please try again.");
    if (!data.session) throw redirect({ to: "/auth", search: { next: location.pathname + location.searchStr + location.hash } });
  },
  loader: async ({ location }) => {
    const id = new URLSearchParams(location.searchStr).get("authorization_id");
    if (!id) throw new Error("Missing connection request.");
    const { data, error } = await supabase.auth.oauth.getAuthorizationDetails(id);
    if (error) throw new Error("This request may have expired or been cancelled. Start the connection again from your assistant.");
    if (data && "redirect_url" in data) throw redirect({ href: data.redirect_url });
    const session = await supabase.auth.getSession();
    return { details: data, email: session.data.session?.user.email };
  },
  pendingComponent: () => <ConsentFrame><p role="status">Loading connection request…</p></ConsentFrame>,
  errorComponent: ({ error }) => <ConsentFrame><h1 className="font-display text-2xl">Connection unavailable</h1><p className="mt-3 text-muted-foreground">{error instanceof Error ? error.message : "Please start the connection again."}</p><Button asChild variant="outline" className="mt-5"><Link to="/">Return home</Link></Button></ConsentFrame>,
  component: Consent,
});
function ConsentFrame({ children }: { children: React.ReactNode }) {
  return <main className="grid min-h-screen place-items-center bg-background px-5 py-10"><div className="w-full max-w-lg"><Link to="/" className="mb-8 inline-block"><Brand /></Link>{children}</div></main>;
}
function Consent() {
  const { details, email } = Route.useLoaderData();
  const { authorization_id } = Route.useSearch();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  if (!details || !("client" in details)) return <ConsentFrame><p>This request is unavailable. Start again from your assistant.</p></ConsentFrame>;
  const name = details.client.name || "Your assistant";
  async function decide(approve: boolean) {
    setBusy(true); setError("");
    try {
      const result = approve ? await supabase.auth.oauth.approveAuthorization(authorization_id) : await supabase.auth.oauth.denyAuthorization(authorization_id);
      if (result.error) throw new Error(approve ? "Could not approve the connection. Please try again." : "Could not cancel the connection. Please try again.");
      if (!result.data?.redirect_url) throw new Error("No return link was provided. Start again from your assistant.");
      window.location.assign(result.data.redirect_url);
    } catch (e) { setError(e instanceof Error ? e.message : "Connection failed. Please try again."); setBusy(false); }
  }
  const scopes = details.scope.split(/\s+/).filter(Boolean);
  return <ConsentFrame>
    <h1 className="font-display text-3xl">Connect {name} to Forge & Ink</h1>
    <p className="mt-3 text-muted-foreground">This lets {name} use this app with your account's assistant permissions.</p>
    <dl className="mt-6 space-y-4 border-y py-5 text-sm">
      <div><dt className="text-muted-foreground">Signed in as</dt><dd className="break-words">{email ?? "Your account"}</dd></div>
      <div><dt className="text-muted-foreground">Return address</dt><dd className="break-all">{details.redirect_uri}</dd></div>
    </dl>
    <ul className="mt-5 space-y-2 text-sm">
      {scopes.map(s => <li key={s}>{s === "openid" ? "Identify your account" : s === "email" ? "Share your email address" : s === "profile" ? "Share your basic profile" : `Additional permission requested: ${s}`}</li>)}
      <li>Read your accessible worlds, lore and map details.</li>
      <li>Regular accounts are read-only. Administrators can create and edit lore, relationships, map details, manuscripts, chapters, calendars and events only in worlds they own.</li>
      <li>Administrators can view saved lore covers and map images and upload approved artwork (up to 4 MB) in their own worlds. Existing map images can only be replaced in the app.</li>
      <li>No deletion, publishing or Spark coin spending.</li>
    </ul>
    <p className="mt-5 text-sm text-muted-foreground">Your world permissions still apply. Hidden body sections and file locations are not included. Image access is restricted to administrators in their own worlds.</p>
    {error && <p role="alert" className="mt-4 text-sm text-destructive">{error}</p>}
    <div className="mt-7 flex flex-wrap gap-3"><Button disabled={busy} onClick={() => decide(true)}>{busy ? "Please wait…" : "Approve connection"}</Button><Button variant="outline" disabled={busy} onClick={() => decide(false)}>Cancel connection</Button></div>
    <Button variant="link" className="mt-3 px-0" disabled={busy} onClick={async () => { await supabase.auth.signOut(); window.location.reload(); }}>Use another account</Button>
  </ConsentFrame>;
}
