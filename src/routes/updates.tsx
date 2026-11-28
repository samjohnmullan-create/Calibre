import { createFileRoute } from "@tanstack/react-router";
import { LegalPage } from "@/components/ek/LegalPage";
import { UPDATES } from "@/lib/ek/updates";

const DESC = "See what's new in Forge & Ink: recent features, improvements and fixes for worldbuilders and storytellers.";

export const Route = createFileRoute("/updates")({
  staticData: { sitemap: true },
  head: () => ({ meta: [
    { title: "What's new — Forge & Ink" },
    { name: "description", content: DESC },
    { property: "og:title", content: "What's new — Forge & Ink" },
    { property: "og:description", content: DESC },
    { property: "og:type", content: "website" },
    { name: "twitter:card", content: "summary" },
  ] }),
  component: Updates,
});

function Updates() {
  return (
    <LegalPage title="What's new" updated={UPDATES[0].date}>
      <ol className="space-y-8 border-l border-night-border pl-6">
        {UPDATES.map((u) => (
          <li key={`${u.date}-${u.title}`} className="relative">
            <span aria-hidden className="absolute -left-[29px] top-1.5 h-2.5 w-2.5 rounded-full bg-primary" />
            <p className="text-xs uppercase tracking-wide text-night-muted">{u.date}</p>
            <h2 className="mt-1 font-display text-xl text-night-text">{u.title}</h2>
            <ul className="mt-2 space-y-1 text-sm leading-relaxed text-night-text/80">{u.items.map((x) => <li key={x}>· {x}</li>)}</ul>
          </li>
        ))}
      </ol>
    </LegalPage>
  );
}
