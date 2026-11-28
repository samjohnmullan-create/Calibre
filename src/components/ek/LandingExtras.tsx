import { useState } from "react";
import { Check, Minus, Maximize2, Map, BookOpen, PenLine, Bot } from "lucide-react";
import { Dialog, DialogContent, DialogTitle, DialogDescription } from "@/components/ui/dialog";

/** Clickable artwork that opens an uncropped full view, so art reads on phone and desktop. */
export function ArtFigure({ src, alt, label, className = "aspect-[4/5]" }: { src: string; alt: string; label: string; className?: string }) {
  const [open, setOpen] = useState(false);
  return <>
    <button type="button" onClick={() => setOpen(true)} aria-label={`View ${label} artwork full size`} className="group relative block w-full overflow-hidden rounded-lg border border-night-border text-left">
      <img src={src} alt={alt} loading="lazy" className={`${className} w-full object-cover transition-transform duration-700 group-hover:scale-105`} />
      <span className="absolute right-3 top-3 rounded-full border border-night-border bg-night/80 p-2 text-night-text"><Maximize2 className="h-4 w-4" /></span>
      <span className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-night via-night/70 to-transparent px-4 pb-4 pt-12 font-display text-2xl">{label}</span>
    </button>
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogContent className="landing-night max-w-[96vw] border-night-border bg-night p-2 text-night-text sm:max-w-5xl sm:p-3">
        <DialogTitle className="px-2 pt-1 font-display text-2xl font-normal">{label}</DialogTitle>
        <DialogDescription className="sr-only">{alt}</DialogDescription>
        <img src={src} alt={alt} className="max-h-[80svh] w-full rounded-md object-contain" />
      </DialogContent>
    </Dialog>
  </>;
}

const showcase = [
  { icon: Map, title: "A living atlas", points: ["Zoom from world to kingdom to town with nested maps", "Real distances and walking times on every road", "Borders, climate, biomes and elevation layers", "Fog of war and hidden pins for game masters"] },
  { icon: BookOpen, title: "Lore that never drifts", points: ["Create a place or person once, link it anywhere with @", "Rename it and every map, chapter and family tree follows", "Relationship webs, family trees and custom calendars", "Cultures, clothing and banners made for each people"] },
  { icon: PenLine, title: "A writing studio built in", points: ["Books and chapters beside the world they live in", "Point-of-view, setting and year linked to real lore", "Word counts and progress at a glance", "Export your manuscript whenever you like"] },
  { icon: Bot, title: "Help that asks first", points: ["Spark drafts maps, art and ideas from your own lore", "Nothing joins your world until you approve it", "Clear coin prices, refunded if anything fails", "Connect your favourite AI assistant to read your world"] },
];

export function Showcase() {
  return <section id="features" className="border-y border-night-border bg-night-surface">
    <div className="mx-auto max-w-6xl px-6 py-20 md:py-24">
      <p className="text-xs uppercase text-starlight">Everything in one forge</p>
      <h2 className="mt-3 max-w-2xl font-display text-4xl leading-tight md:text-5xl">Four tools you'd normally juggle.<br />One world that holds them.</h2>
      <div className="mt-12 grid gap-6 md:grid-cols-2">
        {showcase.map(s => <article key={s.title} className="rounded-lg border border-night-border bg-night p-6 md:p-8">
          <s.icon strokeWidth={1.3} className="h-8 w-8 text-starlight" />
          <h3 className="mt-4 font-display text-3xl">{s.title}</h3>
          <ul className="mt-4 space-y-2.5 text-sm text-night-text/85">{s.points.map(p => <li key={p} className="flex gap-3"><Check className="mt-0.5 h-4 w-4 shrink-0 text-starlight" />{p}</li>)}</ul>
        </article>)}
      </div>
    </div>
  </section>;
}

type Mark = "yes" | "part" | "no";
const rivals = ["Forge & Ink", "World Anvil", "Campfire", "LegendKeeper", "Notion / Obsidian"];
const rows: { label: string; v: Mark[] }[] = [
  { label: "Lore, maps, timeline & writing in one place", v: ["yes", "yes", "yes", "part", "no"] },
  { label: "Nested maps with real distances & travel times", v: ["yes", "part", "no", "part", "no"] },
  { label: "Rename once, updates everywhere", v: ["yes", "part", "part", "yes", "part"] },
  { label: "Climate, biomes & elevation layers", v: ["yes", "no", "no", "no", "no"] },
  { label: "Hidden secrets for players & readers", v: ["yes", "yes", "no", "yes", "no"] },
  { label: "AI that only drafts — you approve", v: ["yes", "no", "no", "no", "part"] },
  { label: "Full export, nothing locked in", v: ["yes", "part", "part", "yes", "yes"] },
  { label: "Clean, modern, uncluttered", v: ["yes", "no", "yes", "yes", "part"] },
];
const icon = (m: Mark) => m === "yes" ? <Check className="mx-auto h-5 w-5 text-starlight" aria-label="Yes" /> : m === "part" ? <span className="text-xs text-night-muted">Partly</span> : <Minus className="mx-auto h-4 w-4 text-night-muted/60" aria-label="No" />;

const reasons = [
  { t: "vs World Anvil", d: "All the depth, none of the clutter. Type @ to link — no codes to learn — and your maps actually know your lore." },
  { t: "vs Campfire", d: "Maps that measure real distance, seasons of climate, and towns that appear on the world map the moment you add them." },
  { t: "vs LegendKeeper", d: "A full writing studio, cultures and clothing, custom calendars and banners — beyond a wiki and an atlas." },
  { t: "vs Notion & Obsidian", d: "Built for worlds from day one. No plugins, templates or duct tape — and a real interactive map." },
];

export function Comparison() {
  return <section id="compare" className="mx-auto max-w-6xl px-6 py-20 md:py-28">
    <p className="text-xs uppercase text-starlight">Why storytellers switch</p>
    <h2 className="mt-3 max-w-2xl font-display text-4xl leading-tight md:text-5xl">Other tools store your notes.<br />Forge & Ink keeps your world true.</h2>
    <div className="mt-10 grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
      {reasons.map(r => <article key={r.t} className="border-t border-starlight/40 pt-5"><h3 className="font-display text-2xl">{r.t}</h3><p className="mt-2 text-sm leading-relaxed text-night-muted">{r.d}</p></article>)}
    </div>
    <div className="mt-12 overflow-x-auto rounded-lg border border-night-border">
      <table className="w-full min-w-[640px] text-sm">
        <thead><tr className="border-b border-night-border bg-night-surface">
          <th className="p-4 text-left font-normal text-night-muted">Feature</th>
          {rivals.map((r, i) => <th key={r} className={`p-4 text-center font-display text-lg font-normal ${i === 0 ? "text-starlight" : ""}`}>{r}</th>)}
        </tr></thead>
        <tbody>{rows.map(row => <tr key={row.label} className="border-b border-night-border/60 last:border-0">
          <td className="p-4 text-night-text/90">{row.label}</td>
          {row.v.map((m, i) => <td key={i} className={`p-4 text-center ${i === 0 ? "bg-starlight/5" : ""}`}>{icon(m)}</td>)}
        </tr>)}</tbody>
      </table>
    </div>
    <p className="mt-3 text-xs text-night-muted">Based on publicly listed features, late 2026. Swipe the table sideways on phones.</p>
  </section>;
}
