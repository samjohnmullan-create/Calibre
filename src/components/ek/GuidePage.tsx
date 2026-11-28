import { Link } from "@tanstack/react-router";
import { ArrowRight } from "lucide-react";
import { Brand } from "@/components/ek/Brand";
import { Button } from "@/components/ui/button";
import { GUIDES, type Guide } from "@/lib/ek/guides";

const SITE = "https://forgeandink.com";

export function guideHead(g: Guide) {
  const url = `${SITE}/guides/${g.slug}`;
  return {
    meta: [
      { title: g.seoTitle },
      { name: "description", content: g.description },
      { property: "og:title", content: g.seoTitle },
      { property: "og:description", content: g.description },
      { property: "og:type", content: "article" },
      { property: "og:url", content: url },
      { name: "twitter:card", content: "summary" },
    ],
    links: [{ rel: "canonical", href: url }],
    scripts: [{
      type: "application/ld+json",
      children: JSON.stringify({
        "@context": "https://schema.org",
        "@type": "HowTo",
        name: g.title,
        description: g.description,
        step: g.steps.map((s, i) => ({ "@type": "HowToStep", position: i + 1, name: s.title, text: s.body })),
      }),
    }],
  };
}

export function GuidePage({ guide }: { guide: Guide }) {
  const others = GUIDES.filter((g) => g.slug !== guide.slug);
  return (
    <div className="landing-night min-h-screen bg-night text-night-text">
      <header className="mx-auto flex max-w-3xl items-center justify-between px-6 py-6">
        <Link to="/" aria-label="Forge & Ink home"><Brand /></Link>
        <Link to="/auth" className="text-sm text-night-text/80 transition-colors hover:text-starlight">Sign in</Link>
      </header>
      <main className="mx-auto max-w-3xl px-6 pb-20 pt-6">
        <p className="text-xs uppercase tracking-wide text-starlight">Worldbuilding guide</p>
        <h1 className="mt-3 font-display text-4xl leading-tight md:text-5xl">{guide.title}</h1>
        <p className="mt-5 text-base leading-relaxed text-night-text/80">{guide.intro}</p>
        <ol className="mt-10 space-y-8">
          {guide.steps.map((s, i) => (
            <li key={s.title} className="border-l border-night-border pl-5">
              <h2 className="font-display text-2xl">{i + 1}. {s.title}</h2>
              <p className="mt-2 text-sm leading-relaxed text-night-text/80">{s.body}</p>
            </li>
          ))}
        </ol>
        <div className="mt-12 rounded-lg border border-night-border p-6 text-center">
          <p className="font-display text-2xl">Try it in your own world</p>
          <p className="mt-2 text-sm text-night-muted">Forge & Ink is free to start, with welcome coins for Spark.</p>
          <Button asChild className="mt-5"><Link to="/auth">Begin your world <ArrowRight /></Link></Button>
        </div>
        <nav aria-label="More guides" className="mt-12 border-t border-night-border pt-6">
          <p className="text-xs uppercase tracking-wide text-night-muted">More guides</p>
          <ul className="mt-3 space-y-2 text-sm">
            {others.map((g) => (
              <li key={g.slug}><Link to={`/guides/${g.slug}`} className="text-starlight hover:underline">{g.title}</Link></li>
            ))}
            <li><Link to="/compare/world-anvil-alternative" className="text-starlight hover:underline">Compare worldbuilding apps: a World Anvil alternative</Link></li>
          </ul>
        </nav>
      </main>
    </div>
  );
}
