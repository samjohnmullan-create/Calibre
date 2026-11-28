import { createFileRoute, Link } from "@tanstack/react-router";
import { ArrowRight } from "lucide-react";
import { Brand } from "@/components/ek/Brand";
import { Button } from "@/components/ui/button";
import { GUIDES } from "@/lib/ek/guides";

const URL = "https://forgeandink.com/compare/world-anvil-alternative";
const TITLE = "World Anvil Alternative: Worldbuilding App Compared | Forge & Ink";
const DESC = "Looking for a World Anvil alternative? Compare Forge & Ink with World Anvil, LegendKeeper, Campfire, Kanka, Obsidian and Inkarnate for lore, maps and writing.";

const TOOLS = [
  { name: "World Anvil", best: "Detailed public world encyclopedias with many article templates", note: "Has said AI features are outside its scope. Reviewers often mention a learning curve." },
  { name: "LegendKeeper", best: "Map-led wikis for game masters", note: "Strong atlas and secrets for players; less focused on drafting a manuscript." },
  { name: "Campfire", best: "Novelists who like separate writing and worldbuilding modules", note: "Modular setup takes some time to plan." },
  { name: "Kanka", best: "Free tabletop campaign organisation", note: "A more utilitarian campaign interface." },
  { name: "Obsidian", best: "Notes kept as local files you fully control", note: "Maps, timelines and relationships need plugins you assemble yourself." },
  { name: "Inkarnate", best: "Painting polished fantasy maps", note: "A map illustration tool, not a lore or wiki platform." },
];

const STRENGTHS = [
  { title: "Lore, maps and writing in one canon", body: "Every character, place and event is one lore entry. Map pins, timelines and chapters point to it, so a rename updates everywhere." },
  { title: "Nested interactive maps", body: "Import your own map art, then zoom from world to region to town. Places added on a detailed map also appear in the right spot on the wider map." },
  { title: "Spark, an optional AI assistant", body: "Spark can suggest places, fill empty culture traits or review lore for gaps. Suggestions stay drafts until you approve them; nothing becomes canon on its own." },
  { title: "History that changes over time", body: "Custom calendars, eras and relationships with start and end years let alliances, borders and rulers change without losing the past." },
  { title: "Secrets and collaborators", body: "Invite editors or viewers and hide secret entries or markers from players and readers." },
  { title: "Free to start", body: "Create worlds on the free plan, with welcome coins to try Spark. Your world can be exported as JSON or a Markdown codex." },
];

export const Route = createFileRoute("/compare/world-anvil-alternative")({
  staticData: { sitemap: true },
  head: () => ({
    meta: [
      { title: TITLE },
      { name: "description", content: DESC },
      { property: "og:title", content: TITLE },
      { property: "og:description", content: DESC },
      { property: "og:type", content: "article" },
      { property: "og:url", content: URL },
      { name: "twitter:card", content: "summary" },
    ],
    links: [{ rel: "canonical", href: URL }],
  }),
  component: ComparePage,
});

function ComparePage() {
  return (
    <div className="landing-night min-h-screen bg-night text-night-text">
      <header className="mx-auto flex max-w-4xl items-center justify-between px-6 py-6">
        <Link to="/" aria-label="Forge & Ink home"><Brand /></Link>
        <Link to="/auth" className="text-sm text-night-text/80 transition-colors hover:text-starlight">Sign in</Link>
      </header>
      <main className="mx-auto max-w-4xl px-6 pb-20 pt-6">
        <p className="text-xs uppercase tracking-wide text-starlight">Compare worldbuilding apps</p>
        <h1 className="mt-3 font-display text-4xl leading-tight md:text-5xl">A World Anvil alternative for lore, maps and stories</h1>
        <p className="mt-5 text-base leading-relaxed text-night-text/80">Every worldbuilding app makes different trade-offs. This page sets out honestly what each popular tool is best at, and where Forge & Ink fits, so you can pick the one that suits how you work.</p>

        <h2 className="mt-12 font-display text-3xl">Where Forge & Ink fits</h2>
        <div className="mt-6 grid gap-4 sm:grid-cols-2">
          {STRENGTHS.map((s) => (
            <div key={s.title} className="rounded-lg border border-night-border p-5">
              <h3 className="font-display text-xl">{s.title}</h3>
              <p className="mt-2 text-sm leading-relaxed text-night-text/80">{s.body}</p>
            </div>
          ))}
        </div>

        <h2 className="mt-14 font-display text-3xl">Other worldbuilding tools at a glance</h2>
        <p className="mt-3 text-sm text-night-muted">Based on each tool's public descriptions and independent reviews, November 2026. Features and prices change, so check their own sites.</p>
        <div className="mt-6 overflow-x-auto rounded-lg border border-night-border">
          <table className="w-full min-w-[560px] text-left text-sm">
            <thead className="border-b border-night-border text-night-muted">
              <tr><th className="p-4 font-medium">Tool</th><th className="p-4 font-medium">Best for</th><th className="p-4 font-medium">Worth knowing</th></tr>
            </thead>
            <tbody>
              {TOOLS.map((t) => (
                <tr key={t.name} className="border-b border-night-border last:border-0">
                  <th scope="row" className="p-4 font-display text-lg font-normal">{t.name}</th>
                  <td className="p-4 text-night-text/80">{t.best}</td>
                  <td className="p-4 text-night-text/80">{t.note}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <h2 className="mt-14 font-display text-3xl">Who should choose Forge & Ink?</h2>
        <p className="mt-3 text-sm leading-relaxed text-night-text/80">Choose Forge & Ink if you want one connected world where lore, nested maps, history and your manuscript share the same facts, with optional AI help you stay in control of. If you mainly want a public encyclopedia, a local notes vault or a map painter, one of the tools above may suit you better.</p>

        <div className="mt-12 rounded-lg border border-night-border p-6 text-center">
          <p className="font-display text-2xl">Try it with your own world</p>
          <p className="mt-2 text-sm text-night-muted">Free to start, with welcome coins for Spark.</p>
          <Button asChild className="mt-5"><Link to="/auth">Begin your world <ArrowRight /></Link></Button>
        </div>

        <nav aria-label="Guides" className="mt-12 border-t border-night-border pt-6">
          <p className="text-xs uppercase tracking-wide text-night-muted">Worldbuilding guides</p>
          <ul className="mt-3 space-y-2 text-sm">
            {GUIDES.map((g) => (
              <li key={g.slug}><Link to={`/guides/${g.slug}`} className="text-starlight hover:underline">{g.title}</Link></li>
            ))}
          </ul>
        </nav>
      </main>
    </div>
  );
}
