import { createFileRoute, Link } from "@tanstack/react-router";
import { LegalPage, LegalSection } from "@/components/ek/LegalPage";
import { COIN_PACKS } from "@/lib/ek/coin-packs";
import { PLANS } from "@/lib/ek/plans";

const DESC = "Forge & Ink plans: Free, Smith $8/month, Master Smith $15/month, Guildhall $35/month, each with monthly Spark coins. Coin packs from $5.";

export const Route = createFileRoute("/pricing")({
  staticData: { sitemap: true },
  head: () => ({ meta: [
    { title: "Pricing — Forge & Ink" },
    { name: "description", content: DESC },
    { property: "og:title", content: "Pricing — Forge & Ink" },
    { property: "og:description", content: DESC },
    { property: "og:type", content: "website" },
    { name: "twitter:card", content: "summary" },
  ] }),
  component: Pricing,
});

function Pricing() {
  return (
    <LegalPage title="Pricing" updated="17 November 2026">
      <LegalSection title="Plans">
        <p>Start free, or subscribe for more worlds, editors and monthly Spark coins. Yearly plans save 25%. Cancel any time; your plan lasts until the paid period ends.</p>
        <ul className="grid gap-3 sm:grid-cols-2">
          {PLANS.map((p) => (
            <li key={p.key} className="rounded-lg border border-night-border p-4">
              <p className="font-semibold">{p.label}</p>
              <p className="text-2xl font-semibold tabular-nums">{p.monthly}<span className="text-sm font-normal">/month</span></p>
              {p.tier > 0 && <p className="text-sm">or {p.yearly}/year</p>}
              <ul className="mt-2 text-sm">{p.perks.map((x) => <li key={x}>· {x}</li>)}</ul>
            </li>
          ))}
        </ul>
        <p>Monthly plan coins roll over up to two months' worth; coins bought in packs never expire.</p>
      </LegalSection>
      <LegalSection title="Spark coin packs">
        <p>Spark, the optional AI assistant, is paid for with coins. Coin packs are one-time purchases (prices in USD; taxes may apply at checkout):</p>
        <ul className="grid gap-3 sm:grid-cols-3">
          {COIN_PACKS.map((p) => (
            <li key={p.priceId} className="rounded-lg border border-night-border p-4">
              <p className="font-semibold">{p.label}</p>
              <p className="text-2xl font-semibold tabular-nums">{p.price}</p>
              <p className="text-sm">{p.coins.toLocaleString()} coins</p>
            </li>
          ))}
        </ul>
        <p>Spark has two modes. Lite uses a fast, capable model; Thinking uses the strongest model for each task. Typical costs in Lite / Thinking: a quick tag suggestion 2 / 4 coins, writing help 5 / 18, reading a map 10 / 18, a map token 4 / 8, a banner or figure 6 / 8, a cover or portrait 8, a map 8 / 12, and a high-resolution map 12 / 20. If Spark fails, your coins are returned. Every pack is covered by our <Link to="/refund" className="text-starlight underline underline-offset-2">30-day money-back guarantee</Link>.</p>
      </LegalSection>
      <LegalSection title="Payments">
        <p>Payments are processed securely by Stripe. See our <Link to="/terms" className="text-starlight underline underline-offset-2">Terms</Link> for details.</p>
      </LegalSection>
    </LegalPage>
  );
}
