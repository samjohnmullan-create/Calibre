import { createFileRoute, Link } from "@tanstack/react-router";
import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, Copy } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { pricesQuery, useIsAdmin } from "@/lib/ek/beta";
import { Brand } from "@/components/ek/Brand";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { toast } from "sonner";

export const Route = createFileRoute("/_authenticated/admin")({
  staticData: { sitemap: false },
  head: () => ({ meta: [
    { title: "Beta admin — Forge & Ink" }, { name: "description", content: "Manage Forge & Ink beta invites, coins and prices." },
    { property: "og:title", content: "Beta admin — Forge & Ink" }, { property: "og:description", content: "Manage Forge & Ink beta invites, coins and prices." },
    { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary" },
  ] }),
  component: AdminPage,
});

function AdminPage() {
  const { data: isAdmin, isLoading } = useIsAdmin();
  const qc = useQueryClient();
  const invites = useQuery({ queryKey: ["admin", "invites"], enabled: !!isAdmin, queryFn: async () => (await supabase.from("invite_codes").select("*").order("created_at", { ascending: false }).limit(300)).data ?? [] });
  const feedback = useQuery({ queryKey: ["admin", "feedback"], enabled: !!isAdmin, queryFn: async () => (await supabase.from("beta_feedback").select("*").order("created_at", { ascending: false }).limit(200)).data ?? [] });
  const { data: prices } = useQuery(pricesQuery);
  const [count, setCount] = useState(5); const [note, setNote] = useState("");
  const [email, setEmail] = useState(""); const [amount, setAmount] = useState(100);

  if (isLoading) return null;
  if (!isAdmin) return <div className="grid min-h-screen place-items-center text-muted-foreground">This page is only for the beta admin.</div>;

  async function create() {
    const { data, error } = await supabase.rpc("admin_create_invites", { _count: count, _note: note });
    if (error) return toast.error(error.message);
    await navigator.clipboard?.writeText((data ?? []).join("\n")).catch(() => {});
    toast.success(`${data?.length ?? 0} codes created and copied`); setNote(""); invites.refetch();
  }
  async function grant() {
    const { data, error } = await supabase.rpc("admin_grant_coins", { _email: email, _amount: amount });
    if (error) return toast.error(error.message);
    toast.success(`Granted. New balance: ${data}`); setEmail(""); qc.invalidateQueries({ queryKey: ["coins"] });
  }
  async function setPrice(action: string, coins: number) {
    const { error } = await supabase.from("coin_prices").update({ coins }).eq("action", action);
    if (error) return toast.error(error.message);
    toast.success("Price saved"); qc.invalidateQueries({ queryKey: ["coins", "prices"] });
  }
  async function revoke(code: string) { await supabase.rpc("admin_revoke_invite", { _code: code }); invites.refetch(); }

  const rows = invites.data ?? [];
  return (
    <div className="min-h-screen bg-background">
      <header className="mx-auto flex max-w-4xl items-center justify-between px-5 py-5"><Link to="/projects" aria-label="Forge & Ink home"><Brand /></Link><Link to="/projects" className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"><ArrowLeft className="h-4 w-4" />Your worlds</Link></header>
      <main className="mx-auto max-w-4xl space-y-8 px-5 pb-20">
        <h1 className="text-3xl font-semibold">Beta admin</h1>
        <section className="rounded-xl border bg-card p-5">
          <h2 className="text-lg font-semibold">Create invite codes</h2>
          <div className="mt-3 flex flex-wrap items-end gap-3">
            <div className="space-y-1"><Label htmlFor="n">How many</Label><Input id="n" type="number" min={1} max={100} value={count} onChange={(e) => setCount(Number(e.target.value))} className="w-24" /></div>
            <div className="min-w-48 flex-1 space-y-1"><Label htmlFor="note">Who for (optional)</Label><Input id="note" value={note} onChange={(e) => setNote(e.target.value)} /></div>
            <Button onClick={create}>Create</Button>
          </div>
          <p className="mt-2 text-xs text-muted-foreground">{rows.filter((r) => !r.used_by && !r.revoked).length} unused · {rows.filter((r) => r.used_by).length} used</p>
          <ul className="mt-3 max-h-80 divide-y overflow-auto rounded-md border text-sm">
            {rows.map((r) => (
              <li key={r.code} className="flex items-center justify-between gap-2 px-3 py-2">
                <span className="font-mono">{r.code}<span className="ml-2 font-sans text-muted-foreground">{r.note}</span></span>
                <span className="flex items-center gap-1">
                  {r.used_by ? <span className="text-muted-foreground">Used {r.used_at ? new Date(r.used_at).toLocaleDateString() : ""}</span> : r.revoked ? <span className="text-muted-foreground">Revoked</span> : <>
                    <Button size="icon" variant="ghost" aria-label="Copy code" onClick={() => navigator.clipboard?.writeText(r.code)}><Copy className="h-4 w-4" /></Button>
                    <Button size="sm" variant="ghost" onClick={() => revoke(r.code)}>Revoke</Button></>}
                </span>
              </li>
            ))}
          </ul>
        </section>
        <section className="rounded-xl border bg-card p-5">
          <h2 className="text-lg font-semibold">Gift coins</h2>
          <div className="mt-3 flex flex-wrap items-end gap-3">
            <div className="min-w-48 flex-1 space-y-1"><Label htmlFor="em">Member email</Label><Input id="em" type="email" value={email} onChange={(e) => setEmail(e.target.value)} /></div>
            <div className="space-y-1"><Label htmlFor="amt">Coins</Label><Input id="amt" type="number" min={1} value={amount} onChange={(e) => setAmount(Number(e.target.value))} className="w-28" /></div>
            <Button onClick={grant} disabled={!email || amount < 1}>Gift</Button>
          </div>
        </section>
        <section className="rounded-xl border bg-card p-5">
          <h2 className="text-lg font-semibold">Member feedback</h2>
          <p className="mt-1 text-xs text-muted-foreground">{feedback.data?.length ?? 0} notes from the suggestions box</p>
          <ul className="mt-3 max-h-96 divide-y overflow-auto rounded-md border text-sm">
            {(feedback.data ?? []).map((f) => (
              <li key={f.id} className="space-y-1 px-3 py-2">
                <p className="whitespace-pre-wrap">{f.message}</p>
                <p className="text-xs text-muted-foreground">{f.page_url} · {new Date(f.created_at).toLocaleString()}</p>
              </li>
            ))}
            {feedback.data?.length === 0 && <li className="px-3 py-4 text-muted-foreground">No feedback yet.</li>}
          </ul>
        </section>
        <section className="rounded-xl border bg-card p-5">
          <h2 className="text-lg font-semibold">Coin prices</h2>
          <ul className="mt-3 space-y-2">
            {prices?.map((p) => <PriceRow key={p.action} label={p.label} coins={p.coins} onSave={(c) => setPrice(p.action, c)} />)}
          </ul>
        </section>
      </main>
    </div>
  );
}

function PriceRow({ label, coins, onSave }: { label: string; coins: number; onSave: (c: number) => void }) {
  const [v, setV] = useState(coins);
  return (
    <li className="flex items-center justify-between gap-3 text-sm"><span>{label}</span>
      <span className="flex items-center gap-2"><Input type="number" min={0} value={v} onChange={(e) => setV(Number(e.target.value))} className="w-24" aria-label={`${label} price`} /><Button size="sm" variant="outline" disabled={v === coins || v < 0} onClick={() => onSave(v)}>Save</Button></span>
    </li>
  );
}
