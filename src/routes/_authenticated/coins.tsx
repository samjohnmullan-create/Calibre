import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { ArrowLeft, Coins } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { SparkModeSwitch } from "@/components/ek/SparkModeSwitch";
import { pricesQuery, requireBeta, useCoinAccess, useWallet } from "@/lib/ek/beta";
import { Brand } from "@/components/ek/Brand";
import { useEffect, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { toast } from "sonner";
import { COIN_PACKS } from "@/lib/ek/coin-packs";
import { EmbeddedCheckoutProvider, EmbeddedCheckout } from "@stripe/react-stripe-js";
import { getStripe, getStripeEnvironment } from "@/lib/stripe";
import { createCheckoutSession, createPortalSession } from "@/utils/payments.functions";
import { PLANS, planFor, tierForPrice } from "@/lib/ek/plans";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { PaymentTestModeBanner } from "@/components/PaymentTestModeBanner";
import { getRouteApi } from "@tanstack/react-router";

export const Route = createFileRoute("/_authenticated/coins")({
  staticData: { sitemap: false },
  beforeLoad: requireBeta,
  head: () => ({ meta: [
    { title: "Spark coins — Forge & Ink" }, { name: "description", content: "Your Spark coin balance, prices and history." },
    { property: "og:title", content: "Spark coins — Forge & Ink" }, { property: "og:description", content: "Your Spark coin balance, prices and history." },
    { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary" },
  ] }),
  component: CoinsPage,
});

const KIND: Record<string, string> = { grant: "Gift", purchase: "Purchase", spend: "Spent", refund: "Refund" };

function CoinsPage() {
  const { user } = getRouteApi("/_authenticated").useRouteContext();
  const { data: accessTier } = useQuery({
    queryKey: ["me", "feature-tier", user.id], staleTime: 60_000,
    queryFn: async () => {
      const { data, error } = await supabase.rpc("user_tier", { _user: user.id });
      if (error) throw error;
      return data;
    },
  });
  const { data: balance } = useWallet();
  const { data: unlimited } = useCoinAccess();
  const { data: prices } = useQuery(pricesQuery);
  const { data: ledger } = useQuery({ queryKey: ["coins", "ledger"], queryFn: async () => (await supabase.from("coin_ledger").select("id,delta,kind,action,created_at").order("created_at", { ascending: false }).limit(100)).data ?? [] });
  const qc = useQueryClient();
  const [buying, setBuying] = useState<string | null>(null);
  useEffect(() => {
    if (new URLSearchParams(window.location.search).get("checkout") !== "success") return;
    toast.success("Thanks! Your purchase will appear in a moment.");
    const t = [3000, 8000, 15000].map((ms) => setTimeout(() => qc.invalidateQueries({ queryKey: ["coins"] }), ms));
    return () => t.forEach(clearTimeout);
  }, [qc]);
  async function buy(priceId: string) {
    try { getStripeEnvironment(); setBuying(priceId); }
    catch (e) { toast.error((e as Error).message); }
  }
  const fetchClientSecret = async () => {
    const r = await createCheckoutSession({ data: { priceId: buying!, environment: getStripeEnvironment(), returnUrl: `${window.location.origin}/coins?checkout=success&session_id={CHECKOUT_SESSION_ID}` } });
    if ("error" in r) { toast.error(r.error); throw new Error(r.error); }
    return r.clientSecret;
  };
  const { data: sub } = useQuery({ queryKey: ["coins", "subscription"], queryFn: async () => {
    let env: "sandbox" | "live"; try { env = getStripeEnvironment(); } catch { return null; }
    return (await supabase.from("subscriptions").select("price_id,status,current_period_end,cancel_at_period_end").eq("environment", env).order("created_at", { ascending: false }).limit(1).maybeSingle()).data;
  } });
  const live = sub && (["active", "trialing", "past_due"].includes(sub.status) || sub.status === "canceled") && (!sub.current_period_end || new Date(sub.current_period_end) > new Date());
  const current = live ? tierForPrice(sub.price_id) : 0;
  const complimentary = (accessTier ?? 0) > current;
  const [yearly, setYearly] = useState(false);
  async function manage() {
    try {
      const r = await createPortalSession({ data: { environment: getStripeEnvironment(), returnUrl: `${window.location.origin}/coins` } });
      if ("error" in r) throw new Error(r.error);
      window.open(r.url, "_blank");
    } catch (e) { toast.error((e as Error).message); }
  }
  const label = (a: string | null) => prices?.find((p) => p.action === a)?.label ?? "";
  return (
    <div className="min-h-screen bg-background">
      <PaymentTestModeBanner />
      <header className="mx-auto flex max-w-3xl items-center justify-between px-5 py-5"><Link to="/projects" aria-label="Forge & Ink home"><Brand /></Link><Link to="/projects" onClick={(e) => { if (window.history.length > 1 && document.referrer.startsWith(window.location.origin)) { e.preventDefault(); window.history.back(); } }} className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"><ArrowLeft className="h-4 w-4" />Back</Link></header>
      <main className="mx-auto max-w-3xl space-y-8 px-5 pb-20">
        <section className="rounded-xl border bg-card p-6">
          <p className="eyebrow">Spark coins</p>
          <p className="mt-2 flex items-center gap-2 text-4xl font-semibold tabular-nums"><Coins className="h-8 w-8 text-primary" />{unlimited ? "Unlimited" : balance ?? "…"}</p>
          <p className="mt-2 text-sm text-muted-foreground">{unlimited ? "Spark usage on this account does not deduct coins." : "Coins pay for Spark's AI. If Spark fails or is refused, your coins come straight back."}</p>
          {!unlimited && <div className="mt-5 grid gap-3 sm:grid-cols-3">
            {COIN_PACKS.map((p) => (
              <div key={p.priceId} className="rounded-lg border bg-background p-4">
                <p className="eyebrow">{p.label}</p>
                <p className="mt-1 text-2xl font-semibold tabular-nums">{p.coins.toLocaleString()} <span className="text-sm font-normal text-muted-foreground">coins</span></p>
                <Button className="mt-3 w-full" disabled={!!buying} onClick={() => buy(p.priceId)}>{`Buy for ${p.price}`}</Button>
              </div>
            ))}
          </div>}
        </section>
        <section className="rounded-xl border bg-card p-6">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div>
              <p className="eyebrow">Your plan</p>
              <p className="mt-1 text-2xl font-semibold">{complimentary ? `${planFor(accessTier ?? 0).label} feature access` : live ? planFor(current).label : "Free"}</p>
              {live && sub?.current_period_end && <p className="text-sm text-muted-foreground">{sub.cancel_at_period_end || sub.status === "canceled" ? "Ends" : "Renews"} {new Date(sub.current_period_end).toLocaleDateString()}{sub.status === "past_due" ? " · payment failed, please update your card" : ""}</p>}
              {complimentary ? <p className="text-sm text-muted-foreground">{unlimited ? "Complimentary features · Unlimited Spark coins. No subscription added." : "Complimentary features · Spark still uses coins. No subscription added."}</p> : !live && <p className="text-sm text-muted-foreground">Beta members get Smith features free until launch.</p>}
            </div>
            <div className="flex gap-2">
              <Button variant={yearly ? "outline" : "default"} size="sm" onClick={() => setYearly(false)}>Monthly</Button>
              <Button variant={yearly ? "default" : "outline"} size="sm" onClick={() => setYearly(true)}>Yearly · save 25%</Button>
              {live && <Button variant="outline" size="sm" onClick={manage}>Manage billing</Button>}
            </div>
          </div>
          <div className="mt-5 grid gap-3 md:grid-cols-3">
            {PLANS.filter((p) => p.tier > 0).map((p) => (
              <div key={p.key} className={`flex flex-col rounded-lg border bg-background p-4 ${current === p.tier ? "border-primary" : ""}`}>
                <p className="eyebrow">{p.label}</p>
                <p className="mt-1 text-2xl font-semibold tabular-nums">{yearly ? p.yearly : p.monthly}<span className="text-sm font-normal text-muted-foreground">/{yearly ? "year" : "month"}</span></p>
                <ul className="mt-3 flex-1 space-y-1 text-sm text-muted-foreground">{p.perks.map((x) => <li key={x}>· {x}</li>)}</ul>
                <Button className="mt-4 w-full" disabled={!!buying || current === p.tier} onClick={() => (live ? manage() : buy((yearly ? p.yearlyId : p.monthlyId)!))}>{current === p.tier ? "Current plan" : live ? "Switch plan" : `Choose ${p.label}`}</Button>
              </div>
            ))}
          </div>
          <p className="mt-3 text-xs text-muted-foreground">Monthly plan coins roll over up to two months' worth. Coins you buy never expire. Cancel any time and keep your plan until the period ends.</p>
        </section>
        <section className="rounded-xl border bg-card p-6">
          <p className="eyebrow">Spark mode</p>
          <p className="mt-1 text-sm text-muted-foreground">Both modes use the same instructions, lore and reference art. Only the model and price change. Your choice applies to every Spark button.</p>
          <SparkModeSwitch className="mt-4 max-w-sm" />
        </section>
        <section>
          <h2 className="text-xl font-semibold">What things cost</h2>
          <ul className="mt-3 divide-y rounded-xl border bg-card">
            {prices?.filter((p) => p.action !== "welcome").map((p) => <li key={p.action} className="flex justify-between px-4 py-3 text-sm"><span>{p.label}</span><span className="font-medium tabular-nums">{unlimited ? "Included" : `${p.coins} coins`}</span></li>)}
          </ul>
        </section>
        <section>
          <h2 className="text-xl font-semibold">History</h2>
          {ledger?.length ? (
            <ul className="mt-3 divide-y rounded-xl border bg-card">
              {ledger.map((r) => <li key={r.id} className="flex justify-between gap-3 px-4 py-3 text-sm"><span>{KIND[r.kind]}{r.action ? ` · ${label(r.action)}` : ""}<span className="ml-2 text-muted-foreground">{new Date(r.created_at).toLocaleString()}</span></span><span className={r.delta > 0 ? "font-medium text-primary tabular-nums" : "tabular-nums"}>{r.delta > 0 ? "+" : ""}{r.delta}</span></li>)}
            </ul>
          ) : <p className="mt-3 text-sm text-muted-foreground">No coin activity yet.</p>}
        </section>
      </main>
      <Dialog open={!!buying} onOpenChange={(o) => { if (!o) setBuying(null); }}>
        <DialogContent className="max-h-[90vh] max-w-lg overflow-y-auto">
          <DialogHeader><DialogTitle>{COIN_PACKS.find((p) => p.priceId === buying)?.label ?? PLANS.find((p) => p.monthlyId === buying || p.yearlyId === buying)?.label} — checkout</DialogTitle></DialogHeader>
          {buying && <EmbeddedCheckoutProvider key={buying} stripe={getStripe()} options={{ fetchClientSecret }}><EmbeddedCheckout /></EmbeddedCheckoutProvider>}
        </DialogContent>
      </Dialog>
    </div>
  );
}
