import { createFileRoute } from "@tanstack/react-router";
import { LegalPage, LegalSection } from "@/components/ek/LegalPage";

export const Route = createFileRoute("/terms")({
  staticData: { sitemap: true },
  head: () => ({ meta: [
    { title: "Terms & Conditions — Forge & Ink" },
    { name: "description", content: "The terms that govern your use of Forge & Ink, the worldbuilding and creative-writing platform by The Recollection Room." },
    { property: "og:title", content: "Terms & Conditions — Forge & Ink" },
    { property: "og:description", content: "The terms that govern your use of Forge & Ink." },
    { property: "og:type", content: "website" },
    { name: "twitter:card", content: "summary" },
  ] }),
  component: Terms,
});

function Terms() {
  return (
    <LegalPage title="Terms & Conditions" updated="16 November 2026">
      <LegalSection title="1. Who you are contracting with">
        <p>Forge & Ink is operated by The Recollection Room ("we", "us", "the seller"). By creating an account or continuing to use Forge & Ink, you agree to these Terms & Conditions and enter a contract with The Recollection Room. You confirm that you are of legal age in your jurisdiction, or that you have authority to bind the organisation you represent.</p>
      </LegalSection>

      <LegalSection title="2. The service">
        <p>Forge & Ink is a worldbuilding and creative-writing platform. It lets you create and connect lore entries, characters, cultures, histories, calendars and interactive maps, and offers an optional AI assistant, "Spark", which can draft suggestions and generate artwork. AI features are paid for with coins purchased in packs; the rest of the platform is available under your membership.</p>
        <p>We grant you a limited, non-exclusive, non-transferable right to use Forge & Ink within your plan. We do not guarantee uninterrupted or error-free performance, and the service is provided "as is" without implied warranties of merchantability or fitness for a particular purpose, to the fullest extent permitted by law.</p>
      </LegalSection>

      <LegalSection title="3. Your account">
        <p>You must provide accurate information and keep it up to date. You are responsible for keeping your account credentials confidential and for all activity under your account.</p>
      </LegalSection>

      <LegalSection title="4. Acceptable use">
        <p>You must not misuse Forge & Ink. This includes, without limitation:</p>
        <ul className="list-disc space-y-1 pl-5">
          <li>Using the service for unlawful purposes, fraud or spam.</li>
          <li>Infringing the intellectual property rights of others.</li>
          <li>Interfering with the security or operation of the service, including introducing malware, probing vulnerabilities, or scraping the service.</li>
          <li>Reverse engineering, reselling or redistributing the service, or circumventing technical limits.</li>
        </ul>
        <p>When using Spark, you must not generate illegal content, hate speech, malware instructions, or deceptive deepfakes of real people, and you must not attempt to bypass the assistant's safety controls. You are responsible for your prompts, for how you use the outputs, for verifying their accuracy, and for ensuring you have the rights to any content you provide as input. AI outputs may be inaccurate and are not a substitute for professional advice.</p>
      </LegalSection>

      <LegalSection title="5. Intellectual property">
        <p>We retain all ownership of Forge & Ink itself, including its software, documentation and branding. You retain ownership of the worlds, lore, writing and other content you create. You grant us a limited licence to host and process your content solely to provide the service to you. Where Spark generates artwork or text at your request, you may use those outputs within your projects; if you believe generated content infringes your rights, contact us and we will review and remove it where appropriate. Repeated infringement by a user may lead to suspension.</p>
      </LegalSection>

      <LegalSection title="6. Payments, coins and subscriptions">
        <p>Payments are processed securely by Stripe. Stripe may handle tax calculation, collection and transaction-level support for your purchase on our behalf.</p>
        <p>Coin packs are one-time purchases charged in USD at the price shown at checkout, including any applicable taxes. Refunds follow our Refund Policy. Coins are a virtual balance used to pay for AI features inside Forge & Ink; they have no cash value, are not transferable, and are consumed as described at the point of use. Unused coins remain available while your account is active.</p>
      </LegalSection>

      <LegalSection title="7. Content moderation">
        <p>We may remove or restrict content, refuse or filter AI outputs, and suspend accounts where content or behaviour breaches these terms or creates risk for other users or the service.</p>
      </LegalSection>

      <LegalSection title="8. Suspension and termination">
        <p>We may suspend or terminate your access for material breach of these terms, non-payment, security or fraud risk, or repeated or serious policy violations. When access ends, you may request an export of your world data within 30 days, after which it may be deleted.</p>
      </LegalSection>

      <LegalSection title="9. Liability">
        <p>To the fullest extent permitted by law, we exclude liability for indirect, consequential or special damages, including loss of profits, data or goodwill. Our aggregate liability to you is capped at the fees you paid in the 12 months before the claim. Nothing in these terms excludes liability for fraud, death or personal injury where the law does not allow it.</p>
      </LegalSection>

      <LegalSection title="10. General">
        <p>You may not assign these terms without our consent; we may assign them in connection with a merger or acquisition. We are not liable for failures caused by events beyond our reasonable control. These terms are governed by the laws of New South Wales, Australia, and the courts of New South Wales have exclusive jurisdiction, except where consumer law gives you other rights.</p>
      </LegalSection>
    </LegalPage>
  );
}
