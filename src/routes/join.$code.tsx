import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { Brand } from "@/components/ek/Brand";
import { Button } from "@/components/ui/button";
import { JOIN_KEY } from "@/lib/ek/collaborators";
import { toast } from "sonner";

export const Route = createFileRoute("/join/$code")({
  staticData: { sitemap: false },
  head: () => ({ meta: [
    { title: "Join a world — Forge & Ink" }, { name: "description", content: "You've been invited to collaborate on a world in Forge & Ink." },
    { property: "og:title", content: "Join a world — Forge & Ink" }, { property: "og:description", content: "You've been invited to collaborate on a world in Forge & Ink." },
    { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary" },
  ] }),
  component: JoinPage,
});

type Preview = { project_id: string; project_name: string; role: string; valid: boolean };

function JoinPage() {
  const { code } = Route.useParams();
  const navigate = useNavigate(); const qc = useQueryClient();
  const [state, setState] = useState<"loading" | "signedOut" | "ready" | "invalid">("loading");
  const [preview, setPreview] = useState<Preview>();
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    (async () => {
      const { data } = await supabase.auth.getSession();
      if (!data.session) { localStorage.setItem(JOIN_KEY, code); return setState("signedOut"); }
      const { data: rows } = await supabase.rpc("preview_project_invite", { _code: code });
      const p = (rows as Preview[] | null)?.[0];
      setPreview(p); setState(p ? "ready" : "invalid");
    })();
  }, [code]);

  async function accept() {
    setBusy(true);
    const { data, error } = await supabase.rpc("accept_project_invite", { _code: code });
    setBusy(false);
    if (error) return toast.error(error.message);
    localStorage.removeItem(JOIN_KEY);
    await qc.invalidateQueries();
    toast.success(`Welcome to ${preview?.project_name ?? "the world"}`);
    navigate({ to: "/p/$projectId", params: { projectId: data as string } });
  }

  return (
    <main className="flex min-h-[100dvh] flex-col items-center justify-center gap-8 bg-background px-6 text-center">
      <Link to="/"><Brand /></Link>
      <div className="w-full max-w-md rounded-xl border bg-card/80 p-8 backdrop-blur">
        {state === "loading" && <p className="text-muted-foreground">Checking your invite…</p>}
        {state === "signedOut" && <>
          <h1 className="text-2xl font-semibold">You've been invited to a world</h1>
          <p className="mt-2 text-sm text-muted-foreground">Sign in or create an account, and you'll come straight back here to join.</p>
          <Button asChild className="mt-6 h-11 w-full"><Link to="/auth">Sign in to join</Link></Button>
        </>}
        {state === "invalid" && <><h1 className="text-2xl font-semibold">Invite not found</h1><p className="mt-2 text-sm text-muted-foreground">Ask the world owner for a new link.</p><Button asChild variant="secondary" className="mt-6"><Link to="/projects">Go to my worlds</Link></Button></>}
        {state === "ready" && preview && <>
          <p className="eyebrow">Invitation</p>
          <h1 className="mt-1 text-2xl font-semibold">{preview.project_name}</h1>
          <p className="mt-2 text-sm text-muted-foreground">{preview.role === "editor" ? "You'll be able to edit lore, maps and chapters." : "You'll be able to read everything in this world."}</p>
          {preview.valid
            ? <Button className="mt-6 h-11 w-full" disabled={busy} onClick={accept}>{busy ? "Joining…" : `Join as ${preview.role}`}</Button>
            : <p className="mt-6 text-sm text-destructive">This invite has expired or was already used. Ask the owner for a new link.</p>}
          {!preview.valid && <Button asChild variant="secondary" className="mt-4"><Link to="/projects">Go to my worlds</Link></Button>}
        </>}
      </div>
    </main>
  );
}
