import { createFileRoute } from "@tanstack/react-router";
import { LegalPage, LegalSection } from "@/components/ek/LegalPage";

export const Route = createFileRoute("/privacy")({
  staticData: { sitemap: true },
  head: () => ({ meta: [
    { title: "Privacy Notice — Forge & Ink" },
    { name: "description", content: "How Forge & Ink, operated by The Recollection Room, collects, uses and protects your personal data." },
    { property: "og:title", content: "Privacy Notice — Forge & Ink" },
    { property: "og:description", content: "How Forge & Ink collects, uses and protects your personal data." },
    { property: "og:type", content: "website" },
    { name: "twitter:card", content: "summary" },
  ] }),
  component: Privacy,
});

function Privacy() {
  return (
    <LegalPage title="Privacy Notice" updated="16 November 2026">
      <LegalSection title="1. Who we are">
        <p>Forge & Ink is operated by The Recollection Room, who is the data controller for the personal data described in this notice. This means we decide how and why your personal data is processed when you use Forge & Ink.</p>
      </LegalSection>

      <LegalSection title="2. What we collect and why">
        <ul className="list-disc space-y-1 pl-5">
          <li><strong>Account data</strong> — your name, email address and login credentials, used to create and secure your account (legal basis: contract performance).</li>
          <li><strong>Content you create</strong> — the worlds, lore, writing, maps and images you make, stored to provide the service (legal basis: contract performance).</li>
          <li><strong>Support messages</strong> — anything you send us when asking for help, used to respond and resolve issues (legal basis: legitimate interests).</li>
          <li><strong>Usage and device data</strong> — telemetry about how the app is used, device identifiers and IP address, used for security, fraud prevention and product improvement (legal basis: legitimate interests).</li>
        </ul>
        <p>Card and payment details are collected and processed by Stripe, our payment processor, and are not stored by us.</p>
      </LegalSection>

      <LegalSection title="3. Who we share data with">
        <ul className="list-disc space-y-1 pl-5">
          <li><strong>Service providers</strong> — hosting, database, analytics and support tooling providers who process data on our behalf.</li>
          <li><strong>Stripe</strong> — our payment processor, for coin pack payments, fraud prevention, tax compliance and receipts.</li>
          <li><strong>Professional advisers</strong> — legal and accounting advisers where needed.</li>
          <li><strong>Authorities</strong> — where we are required to do so by law.</li>
        </ul>
      </LegalSection>

      <LegalSection title="4. Retention">
        <p>We keep your personal data for as long as your account is active and as needed to provide the service, meet legal obligations and resolve disputes. When data is no longer needed, it is deleted or anonymised.</p>
      </LegalSection>

      <LegalSection title="5. Your rights">
        <p>Depending on where you live, you may have the right to access, correct or delete your personal data, to restrict or object to processing, to data portability, and to withdraw consent where processing is based on consent. You can export your world data from your project settings at any time. To exercise any right, contact us and we will respond within one month. You also have the right to complain to your local data protection authority.</p>
      </LegalSection>

      <LegalSection title="6. Security">
        <p>We use appropriate technical and organisational measures to protect your data, including encryption in transit, access controls and row-level security isolating each project’s data.</p>
      </LegalSection>

      <LegalSection title="7. Cookies">
        <p>Forge & Ink uses essential cookies and local storage to keep you signed in and remember your preferences. If you accept advertising, we use Google Ads cookies to measure whether our ads lead people to claim a founding place; in the UK, EU and similar regions this happens only after you agree, and you can change your answer any time with the Cookie settings link. You can clear cookies and site data through your browser settings, though signing in requires the essential ones.</p>
      </LegalSection>

      <LegalSection title="8. International transfers">
        <p>Your data may be processed in countries outside your own, including where our hosting and service providers operate. Where data leaves the UK or EEA, we rely on appropriate safeguards such as standard contractual clauses or adequacy decisions.</p>
      </LegalSection>

      <LegalSection title="9. Contact">
        <p>For any privacy question or request, contact The Recollection Room through the support channel listed in the app.</p>
      </LegalSection>
    </LegalPage>
  );
}
