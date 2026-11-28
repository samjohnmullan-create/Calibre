import { createFileRoute, Link } from "@tanstack/react-router";
import { useState } from "react";
import { ArrowRight } from "lucide-react";
import { Brand } from "@/components/ek/Brand";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { ROADMAP, ROADMAP_TAGS, ROADMAP_UPDATED, type RoadmapTag } from "@/lib/ek/roadmap";
import hero from "@/assets/roadmap_hero.webp";

const DESC = "See where Forge & Ink is heading: smoother creation, shareable worlds, creator guilds and living, evolving universes.";

export const Route = createFileRoute("/roadmap")({
  staticData: { sitemap: true },
  head: () => ({ meta: [
    { title: "Roadmap — The Road Ahead | Forge & Ink" },
    { name: "description", content: DESC },
    { property: "og:title", content: "The Road Ahead — Forge & Ink roadmap" },
    { property: "og:description", content: DESC },
    { property: "og:type", content: "website" },
    { name: "twitter:card", content: "summary_large_image" },
  ] }),
  component: RoadmapPage,
});

function RoadmapPage() {
  const [tag, setTag] = useState<RoadmapTag | "all">("all");
  return <div className="landing-night min-h-screen bg-night text-night-text">
    <section className="relative isolate overflow-hidden">
      <img src={hero} alt="" width={1600} height={819} className="absolute inset-0 -z-10 h-full w-full object-cover opacity-40" />
      <div className="absolute inset-0 -z-10 bg-linear-to-b from-night/40 via-night/70 to-night" />
      <header className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-5 py-5 md:px-10">
        <Link to="/" aria-label="Forge & Ink home"><Brand night /></Link>
        <nav className="flex items-center gap-1"><Button asChild variant="ghost" className="text-night-text"><Link to="/pricing">Pricing</Link></Button><Button asChild variant="ghost" className="text-night-text"><Link to="/auth">Sign in</Link></Button></nav>
      </header>
      <div className="mx-auto max-w-4xl px-6 pb-16 pt-10 text-center md:pt-16">
        <p className="text-xs font-medium uppercase tracking-widest text-starlight">The road ahead</p>
        <h1 className="mt-3 font-display text-5xl leading-tight sm:text-6xl">A world worth building together</h1>
        <p className="mx-auto mt-5 max-w-2xl text-base leading-relaxed text-night-text/85">Forge &amp; Ink is growing into a home for connected lore, maps, manuscripts and imagination. Here's the direction we're shaping — from a smoother first experience to worlds you can share, explore and bring to life.</p>
        <p className="mt-4 text-xs text-night-muted">Our priorities can change as the community grows. No release dates are promised.</p>
      </div>
    </section>
    <main className="mx-auto max-w-6xl px-5 pb-20 md:px-10">
      <div role="group" aria-label="Filter roadmap" className="flex flex-wrap justify-center gap-2">
        {ROADMAP_TAGS.map((t) => <button key={t.key} type="button" aria-pressed={tag === t.key} onClick={() => setTag(t.key)}
          className={cn("min-h-10 rounded-full border px-4 text-sm transition-colors", tag === t.key ? "border-starlight bg-starlight/15 text-starlight" : "border-night-border text-night-muted hover:text-night-text")}>{t.label}</button>)}
      </div>
      <ol className="mt-10 grid gap-6 md:grid-cols-2 lg:grid-cols-4">
        {ROADMAP.map((era) => {
          const items = era.items.filter((i) => tag === "all" || i.tag === tag);
          return <li key={era.step} className="flex flex-col rounded-xl border border-night-border bg-night-surface/80 p-5">
            <p className="font-display text-3xl text-starlight">{era.step}</p>
            <p className="mt-1 text-[11px] font-medium uppercase tracking-widest text-night-muted">{era.status}</p>
            <h2 className="mt-2 font-display text-2xl">{era.title}</h2>
            <p className="mt-1 text-sm text-night-text/75">{era.intro}</p>
            <ul className="mt-4 space-y-3 border-t border-night-border pt-4">
              {items.map((i) => <li key={i.title}>
                <h3 className="text-sm font-semibold">{i.link ? <a href={i.link} className="underline-offset-4 hover:text-starlight hover:underline">{i.title}</a> : i.title}</h3>
                <p className="text-sm leading-relaxed text-night-muted">{i.text}</p>
              </li>)}
              {items.length === 0 && <li className="text-sm text-night-muted">No features in that category yet.</li>}
            </ul>
          </li>;
        })}
      </ol>
      <section className="mx-auto mt-16 max-w-2xl text-center">
        <h2 className="font-display text-3xl">Help shape what comes next</h2>
        <p className="mt-3 text-sm leading-relaxed text-night-text/80">We're starting with a small group of founding creators. Once you're signed in, use <strong>Send feedback</strong> in your account menu to tell us what you'd love to see.</p>
        <Button asChild size="lg" className="mt-6"><Link to="/auth">Begin your world <ArrowRight /></Link></Button>
        <p className="mt-6 text-xs text-night-muted">Planned features are proposals, not announcements of shipped functionality. Last updated {ROADMAP_UPDATED}.</p>
      </section>
    </main>
  </div>;
}
