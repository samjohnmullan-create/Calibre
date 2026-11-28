import { openCookieSettings } from "@/components/ek/CookieBanner";
import { GUIDES } from "@/lib/ek/guides";
import { createFileRoute, Link } from "@tanstack/react-router";
import { ArrowDown, ArrowRight, BookOpen, Check, ChevronDown, Compass, Globe2, Layers, Map, Network, ShieldCheck, Users, WandSparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Brand } from "@/components/ek/Brand";
import titleArtwork from "@/assets/brand/wordmark_white.svg.asset.json";
import { SparkIcon } from "@/components/ek/SparkIcon";
import { Founding50Invitation } from "@/components/ek/Founding50";
import { ArtFigure, Comparison, Showcase } from "@/components/ek/LandingExtras";
import { COIN_PACKS } from "@/lib/ek/coin-packs";
import { PLANS } from "@/lib/ek/plans";
import heroImg from "@/assets/market_city_dusk.webp";
const heroAsset = { url: heroImg };
import moonImg from "@/assets/blood_moon_stones.webp";
const moonAsset = { url: moonImg };
import archerImg from "@/assets/forest_archer.webp";
const archerAsset = { url: archerImg };
import knightImg from "@/assets/burning_knight.webp";
const knightAsset = { url: knightImg };
const hero = heroAsset.url;
import atlas from "@/assets/hero-atlas.webp";

export const Route = createFileRoute("/")({
  staticData: { sitemap: true },
  head: () => ({ meta: [
    { title: "Worldbuilding Tool & Lore Builder | Forge & Ink" },
    { name: "description", content: "Forge & Ink is a worldbuilding tool and lore builder for writers and game masters. Connect characters, maps, timelines and stories. Start building for free." },
    { property: "og:title", content: "Worldbuilding Tool & Lore Builder | Forge & Ink" },
    { property: "og:description", content: "Forge & Ink is a worldbuilding tool and lore builder for writers and game masters. Connect characters, maps, timelines and stories. Start building for free." },
    { property: "og:url", content: "https://forgeandink.com/" },
    { property: "og:type", content: "website" },
    { name: "twitter:card", content: "summary_large_image" },
  ], links: [{ rel: "canonical", href: "https://forgeandink.com/" }, { rel: "preload", as: "image", href: hero, fetchPriority: "high" }, { rel: "preload", as: "image", href: titleArtwork.url }] }),
  component: Landing,
});

const pillars = [
  { icon: BookOpen, title: "Lore that belongs together", text: "People, places, beliefs and artifacts. Create them once, connect them everywhere, and keep your world true to itself." },
  { icon: Users, title: "People worth remembering", text: "Shape characters and cultures, from their customs and appearance to the clothing they wear. Give every people a story." },
  { icon: Map, title: "A world beyond the horizon", text: "Import or generate maps. Journey from whole worlds to tiny settlements, with living borders, routes and layers." },
  { icon: Network, title: "History with consequences", text: "Trace alliances, rivalries and turning points. Build your own calendar and see your world unfold through the ages." },
];

const faqs = [
  { q: "Who is Forge & Ink for?", a: "Novelists, tabletop game masters, worldbuilders, and anyone with an imagined world to explore. Start with a character, a place, a culture or a moment in history — there is no required order." },
  { q: "Do I need to use AI?", a: "Not at all. Spark is optional. Write your own lore, import your own maps and build your world by hand. When you do ask Spark for help, you review its suggestions before they become part of your world." },
  { q: "Can I bring my existing maps?", a: "Yes. Import your maps and link them to your lore. Nest regional and settlement maps inside larger maps, then add places, borders and routes in separate layers." },
  { q: "Can I take my world with me?", a: "Your project settings include a JSON export for your world’s data. Generated figures, clothing and banners also have artwork downloads." },
];

function Landing() {
  return <div className="landing-night min-h-screen bg-night text-night-text">
    <section className="night-hero relative isolate overflow-hidden">
      <img src={hero} alt="A bustling fantasy market at dusk beneath a white castle, with dwarves, elves and travellers on a balcony" width={1672} height={941} fetchPriority="high" className="absolute inset-0 -z-10 h-full w-full object-cover" />
      <header className="relative z-10 mx-auto flex max-w-7xl items-center justify-between gap-4 px-5 py-5 md:px-10 md:py-7">
        <Link to="/" aria-label="Forge & Ink home"><Brand night /></Link>
        <nav aria-label="Main navigation" className="hidden items-center gap-7 text-sm text-night-text/85 md:flex">
          <a href="#possibilities" className="transition-colors hover:text-starlight">Discover</a>
          <a href="#compare" className="transition-colors hover:text-starlight">Why us</a>
          <a href="#spark" className="transition-colors hover:text-starlight">Meet Spark</a>
          <a href="#pricing" className="transition-colors hover:text-starlight">Pricing</a>
          <a href="#questions" className="transition-colors hover:text-starlight">Questions</a>
          <Link to="/roadmap" className="transition-colors hover:text-starlight">Roadmap</Link>
        </nav>
        <div className="flex items-center gap-2 md:gap-4">
          <Button asChild variant="ghost" className="text-night-text"><Link to="/auth">Sign in</Link></Button>
          <Button asChild variant="outline" className="hidden border-starlight/50 bg-night/25 text-starlight sm:inline-flex"><Link to="/auth">Begin your world <ArrowRight /></Link></Button>
        </div>
      </header>
      <div className="hero-copy relative z-10 mx-auto flex h-[calc(100%-100px)] max-w-7xl flex-col justify-center px-6 pb-14 md:px-10">
        <p className="mb-4 flex items-center gap-2.5 text-xs font-medium uppercase text-starlight"><span className="h-px w-8 bg-starlight/60" />Where worlds are struck from steel, stone &amp; ink</p>
        <h1 className="w-full max-w-[640px]">
          <span className="sr-only">Forge &amp; Ink</span>
          <img src={titleArtwork.url} alt="" width={527.6324} height={151.1254} className="block h-auto w-full object-contain" />
        </h1>
        <p className="mt-3 max-w-xl font-display text-[32px] leading-[1.15] text-night-text sm:text-[44px]">Forge the world.<br className="hidden sm:block" /> Ink the story.</p>
        <p className="mt-5 max-w-[440px] text-[15px] leading-relaxed text-night-text/80 sm:text-base">Lore, maps, history and your manuscript — linked in one living world. Change a name once and it changes everywhere. No more scattered documents.</p>
        <div className="mt-7 flex flex-wrap items-center gap-4">
          <Button asChild size="lg"><Link to="/auth">Begin your world <ArrowRight /></Link></Button>
          <Button asChild size="lg" variant="ghost" className="px-1 text-night-text"><a href="#possibilities">Explore the possibilities <ArrowDown /></a></Button>
        </div>
        <p className="mt-5 text-xs text-night-text/65">Free to start · For novelists, worldbuilders & game masters</p>
      </div>
      <div className="absolute bottom-5 right-6 z-10 hidden items-center gap-2 text-xs text-night-text/60 sm:flex"><Compass className="h-3.5 w-3.5" />Let your imagination wander.</div>
    </section>

    <main>
      <Founding50Invitation />
      <div className="border-b border-night-border/60 bg-night">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-center gap-x-8 gap-y-3 px-6 py-6 text-xs text-night-muted md:justify-between md:text-sm">
          <span className="flex items-center gap-2"><Globe2 className="h-4 w-4 text-starlight" />Worlds without limits</span>
          <span className="flex items-center gap-2"><Network className="h-4 w-4 text-starlight" />Everything connected</span>
          <span className="flex items-center gap-2"><SparkIcon className="h-4 w-4 text-starlight" />AI when you want it</span>
          <span className="flex items-center gap-2"><ShieldCheck className="h-4 w-4 text-starlight" />Your world, your canon</span>
        </div>
      </div>

      <section id="possibilities" className="mx-auto max-w-6xl px-6 py-20 md:py-28">
        <div className="flex flex-col justify-between gap-5 md:flex-row md:items-end">
          <div><p className="text-xs uppercase text-starlight">Room for every kind of imagination</p><h2 className="mt-3 max-w-xl font-display text-4xl leading-tight md:text-5xl">Not just a collection of notes.<br />A world that feels alive.</h2></div>
          <p className="max-w-sm text-sm leading-relaxed text-night-muted">Give your ideas a place to belong. Every detail becomes part of a bigger story — without getting lost in scattered documents.</p>
        </div>
        <div className="mt-12 grid gap-x-10 gap-y-10 sm:grid-cols-2 lg:grid-cols-4">
          {pillars.map(p => <article key={p.title} className="border-t border-night-border pt-6">
            <p.icon strokeWidth={1.3} className="h-7 w-7 text-starlight" />
            <h3 className="mt-5 font-display text-[26px] leading-tight">{p.title}</h3>
            <p className="mt-3 text-sm leading-relaxed text-night-muted">{p.text}</p>
          </article>)}
        </div>
      </section>

      <Showcase />

      <section aria-label="Worlds made in Forge & Ink" className="mx-auto max-w-6xl px-6 pb-20 md:pb-28">
        <p className="text-xs uppercase text-starlight">Every genre has a home here</p>
        <h2 className="mt-3 max-w-xl font-display text-4xl leading-tight md:text-5xl">Grim, hopeful, wild.<br />Whatever you forge.</h2>
        <div className="mt-10 grid gap-5 md:grid-cols-3">
          {[
            { src: moonAsset.url, alt: "A hooded sorcerer beside glowing rune stones beneath a blood-red moon", label: "Dark fantasy & ritual" },
            { src: archerAsset.url, alt: "An elven archer crouched in a sunlit forest canopy above waterfalls", label: "Characters & cultures" },
            { src: knightAsset.url, alt: "An armoured knight standing over a burning battlefield under a stormy sky", label: "Wars & history" },
          ].map(g => <ArtFigure key={g.label} {...g} />)}
        </div>
      </section>

      <section className="border-y border-night-border bg-night-surface">
        <div className="mx-auto grid max-w-6xl gap-10 px-6 py-16 md:grid-cols-[1.2fr_1fr] md:items-center md:gap-16 md:py-20">
          <figure className="relative overflow-hidden rounded-lg border border-night-border">
            <img src={atlas} alt="An illustrated fantasy world map, illuminated by candlelight" width={1536} height={1024} loading="lazy" className="aspect-[4/3] w-full object-cover" />
            <figcaption className="absolute bottom-4 left-4 flex items-center gap-2 rounded-md border border-night-border bg-night/90 px-3 py-2 text-xs text-night-text"><Layers className="h-4 w-4 text-starlight" />A place for every story</figcaption>
          </figure>
          <div>
            <p className="text-xs uppercase text-starlight">From the smallest detail to the whole world</p>
            <h2 className="mt-3 font-display text-4xl leading-tight md:text-5xl">Follow the thread.<br />Find the story.</h2>
            <p className="mt-5 text-sm leading-relaxed text-night-muted">A village belongs to a kingdom. A character belongs to a culture. An ancient conflict shapes them both. Forge & Ink keeps those connections close, so your next idea has somewhere to grow.</p>
            <ul className="mt-6 space-y-3 text-sm text-night-text/90">
              {["One identity for every person, place and faction", "Maps that connect to the lore behind them", "Calendars and timelines built for your world"].map(t => <li key={t} className="flex gap-3"><Check className="h-4 w-4 shrink-0 text-starlight" />{t}</li>)}
            </ul>
            <Button asChild variant="link" className="mt-6 h-auto px-0 text-starlight"><Link to="/auth">Make something extraordinary <ArrowRight /></Link></Button>
          </div>
        </div>
      </section>

      <Comparison />

      <section id="spark" className="mx-auto grid max-w-6xl gap-10 px-6 py-20 md:grid-cols-[0.65fr_1fr] md:items-center md:py-28">
        <div className="flex flex-col items-center justify-center gap-5 border-b border-night-border pb-10 md:border-b-0 md:border-r md:pb-0 md:pr-12">
          <SparkIcon className="h-24 w-24 text-starlight" strokeWidth={0.8} />
          <p className="font-display text-5xl">Meet Spark.</p>
          <span className="text-xs text-night-muted">A little kindling for your imagination.</span>
        </div>
        <div>
          <p className="text-xs uppercase text-starlight">Your imagination leads. Spark follows.</p>
          <h2 className="mt-3 font-display text-4xl leading-tight md:text-5xl">Sometimes, all you need<br />is a little spark.</h2>
          <p className="mt-5 max-w-xl text-sm leading-relaxed text-night-muted">Turn your lore into a map. Imagine a culture’s clothing. Create a character figure or a faction’s banner. Spark draws inspiration from your world, not a blank page.</p>
          <div className="mt-6 flex items-start gap-3 border-l-2 border-starlight/50 pl-4 text-sm leading-relaxed text-night-text/85"><WandSparkles className="mt-0.5 h-4 w-4 shrink-0 text-starlight" /><p>Always optional. Always yours to review.<br /><span className="text-night-muted">Nothing becomes part of your world until you choose it.</span></p></div>
          <Button asChild variant="spark" className="mt-7"><Link to="/auth"><SparkIcon />Find your spark <ArrowRight /></Link></Button>
        </div>
      </section>

      <section id="pricing" className="border-y border-night-border bg-night-surface">
        <div className="mx-auto max-w-6xl px-6 py-20 md:py-24">
          <div className="flex flex-col justify-between gap-5 md:flex-row md:items-end">
            <div><p className="text-xs uppercase text-starlight">Simple, honest pricing</p><h2 className="mt-3 max-w-xl font-display text-4xl leading-tight md:text-5xl">Start free.<br />Grow with a plan.</h2></div>
            <p className="max-w-sm text-sm leading-relaxed text-night-muted">Plans add worlds, editors and monthly Spark coins; yearly saves 25%. Need more Spark? Top up with one-time coin packs.</p>
          </div>
          <div className="mt-12 grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
            {PLANS.map(p => <article key={p.key} className="flex flex-col rounded-lg border border-night-border bg-night p-6">
              <h3 className="font-display text-2xl">{p.label}</h3>
              <p className="mt-3 font-display text-5xl tabular-nums">{p.monthly}<span className="text-base text-night-muted">/mo</span></p>
              <p className="mt-1 text-xs text-night-muted">{p.tier ? `or ${p.yearly} a year` : "Free forever"}</p>
              <ul className="mt-4 space-y-1 text-xs leading-relaxed text-night-muted">{p.perks.map(x => <li key={x}>· {x}</li>)}</ul>
            </article>)}
          </div>
          <h3 className="mt-14 font-display text-3xl">Spark coin packs</h3>
          <div className="mt-6 grid gap-6 sm:grid-cols-3">
            {COIN_PACKS.map(p => <article key={p.priceId} className="rounded-lg border border-night-border bg-night p-6">
              <h3 className="font-display text-2xl">{p.label}</h3>
              <p className="mt-3 font-display text-5xl tabular-nums">{p.price}</p>
              <p className="mt-1 text-sm text-night-muted">{p.coins.toLocaleString()} coins</p>
              <p className="mt-4 text-xs leading-relaxed text-night-muted">{p.coins === 120 ? "A taste of Spark — a few maps, images and ideas." : p.coins === 300 ? "Room to experiment across a whole world." : "A deep reserve for heavy worldbuilding."}</p>
            </article>)}
          </div>
          <p className="mt-8 max-w-2xl text-xs leading-relaxed text-night-muted">Prices in USD; taxes may apply at checkout. Spark shows the cost before you generate, with Lite and Thinking choices beside its buttons. Covers and portraits remain 8 coins in either mode. See <Link to="/pricing" className="text-starlight underline underline-offset-2">Spark pricing</Link> for details. If Spark fails, your coins are returned. Every pack is covered by our <Link to="/refund" className="text-starlight underline underline-offset-2">30-day money-back guarantee</Link>. Payments are processed securely by Stripe.</p>
        </div>
      </section>

      <section aria-labelledby="guides-heading" className="border-b border-night-border bg-night">
        <div className="mx-auto max-w-6xl px-6 py-16 md:py-20">
          <p className="text-xs uppercase text-starlight">Guides</p>
          <h2 id="guides-heading" className="mt-3 font-display text-4xl md:text-5xl">Learn the craft.</h2>
          <div className="mt-8 grid gap-4 md:grid-cols-3">
            {GUIDES.map(g => <Link key={g.slug} to={`/guides/${g.slug}`} className="rounded-lg border border-night-border p-5 transition-colors hover:border-starlight"><h3 className="font-display text-xl">{g.title}</h3><p className="mt-2 text-sm text-night-muted">{g.description}</p></Link>)}<Link to="/compare/world-anvil-alternative" className="rounded-lg border border-night-border p-5 transition-colors hover:border-starlight"><h3 className="font-display text-xl">Looking for a World Anvil alternative?</h3><p className="mt-2 text-sm text-night-muted">An honest comparison of popular worldbuilding apps and where Forge &amp; Ink fits.</p></Link>
          </div>
        </div>
      </section>

      <section id="questions" className="border-b border-night-border bg-night">
        <div className="mx-auto grid max-w-6xl gap-10 px-6 py-16 md:grid-cols-[0.65fr_1fr] md:gap-16 md:py-20">
          <div><p className="text-xs uppercase text-starlight">Before you begin</p><h2 className="mt-3 font-display text-4xl md:text-5xl">A few things<br />you might wonder.</h2></div>
          <div>{faqs.map(f => <details key={f.q} className="group border-b border-night-border py-5 first:pt-0"><summary className="flex cursor-pointer list-none items-center justify-between gap-5 text-sm font-medium [&::-webkit-details-marker]:hidden">{f.q}<ChevronDown className="h-4 w-4 shrink-0 text-starlight transition-transform group-open:rotate-180" /></summary><p className="mt-3 max-w-xl pr-6 text-sm leading-relaxed text-night-muted">{f.a}</p></details>)}</div>
        </div>
      </section>

      <section className="mx-auto max-w-4xl px-6 py-20 text-center md:py-24">
        <SparkIcon className="mx-auto h-8 w-8 text-starlight" />
        <h2 className="mt-5 font-display text-5xl leading-tight md:text-6xl">Somewhere, a world<br />is waiting for you.</h2>
        <p className="mt-5 text-sm text-night-muted">Start with a name. A character. A place. A spark.</p>
        <Button asChild size="lg" className="mt-7"><Link to="/auth">Begin your world <ArrowRight /></Link></Button>
      </section>
    </main>
    <footer className="border-t border-night-border"><div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-5 px-6 py-7 md:px-10"><Link to="/"><Brand night /></Link><nav aria-label="Legal" className="flex flex-wrap gap-x-5 gap-y-1 text-xs text-night-muted"><Link to="/pricing" className="hover:text-starlight">Pricing</Link><Link to="/guides/build-a-fantasy-world" className="hover:text-starlight">Build a world</Link><Link to="/guides/map-a-fantasy-kingdom" className="hover:text-starlight">Map a kingdom</Link><Link to="/guides/organise-lore" className="hover:text-starlight">Organise lore</Link><Link to="/compare/world-anvil-alternative" className="hover:text-starlight">Compare apps</Link><Link to="/updates" className="hover:text-starlight">What's new</Link><Link to="/roadmap" className="hover:text-starlight">Roadmap</Link><Link to="/terms" className="hover:text-starlight">Terms</Link><Link to="/refund" className="hover:text-starlight">Refunds</Link><Link to="/privacy" className="hover:text-starlight">Privacy</Link><button type="button" onClick={openCookieSettings} className="hover:text-starlight">Cookie settings</button></nav><p className="text-xs text-night-muted">Every world begins with a spark.</p><Button asChild variant="ghost" size="sm"><Link to="/auth">Step inside <ArrowRight /></Link></Button></div></footer>
  </div>;
}