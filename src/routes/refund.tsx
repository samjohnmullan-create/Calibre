import { createFileRoute } from "@tanstack/react-router";
import { LegalPage, LegalSection } from "@/components/ek/LegalPage";

export const Route = createFileRoute("/refund")({
  staticData: { sitemap: true },
  head: () => ({ meta: [
    { title: "Refund Policy — Forge & Ink" },
    { name: "description", content: "Forge & Ink offers a 30-day money-back guarantee on coin pack purchases." },
    { property: "og:title", content: "Refund Policy — Forge & Ink" },
    { property: "og:description", content: "Forge & Ink offers a 30-day money-back guarantee on coin pack purchases." },
    { property: "og:type", content: "website" },
    { name: "twitter:card", content: "summary" },
  ] }),
  component: Refund,
});

function Refund() {
  return (
    <LegalPage title="Refund Policy" updated="16 November 2026">
      <LegalSection title="30-day money-back guarantee">
        <p>We offer a 30-day money-back guarantee. If you're not satisfied with your purchase of an Forge & Ink coin pack, you can request a full refund within 30 days of your order date.</p>
      </LegalSection>

      <LegalSection title="How to request a refund">
        <p>Refunds are processed through our payment provider, Stripe, back to your original payment method. To request a refund, reply to your purchase receipt email or contact our support team and we'll help you through the process.</p>
        <p>Where a refund is approved for a coin pack, any remaining coins from that pack are removed from your balance. Coins already spent on AI features may be deducted from the refunded amount where permitted by law.</p>
      </LegalSection>

      <LegalSection title="Questions">
        <p>If anything about a charge looks wrong, reach out to us first — we're happy to help.</p>
      </LegalSection>
    </LegalPage>
  );
}
