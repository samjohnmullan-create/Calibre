import { useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { Check, Loader2, X } from "lucide-react";
import { toast } from "sonner";
import { BIOME_KEYS, BIOME_NATURES, FANTASY_BIOMES, NATURAL_BIOMES, applyBiome, applyBiomeProfile, biomeColorOf, biomeFact, biomeKindOf, biomeProfileGaps, catalogBiome, isHexColor, loreBiome, type BiomeProfile } from "@/lib/ek/climate";
import { suggestBiomeProfile } from "@/lib/ek/ai/biome.functions";
import { FILL_ACTION } from "@/lib/ek/artwork-generation";
import { setProp } from "@/lib/ek/blueprints";
import type { Property } from "@/lib/ek/api";
import { SparkButton } from "@/components/ek/SparkButton";
import { SparkIcon } from "@/components/ek/SparkIcon";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { cn } from "@/lib/utils";

const TEXT_FIELDS: { key: string; hint: string }[] = [
  { key: BIOME_KEYS.climate, hint: "What the weather and seasons are like" },
  { key: BIOME_KEYS.origin, hint: "How it came to be, if that matters" },
  { key: BIOME_KEYS.hazard, hint: "What makes it dangerous" },
  { key: BIOME_KEYS.resources, hint: "What can be gathered or mined" },
  { key: BIOME_KEYS.travel, hint: "What travellers need to cross it" },
];

/**
 * Biome profile: any kind of land the author can name, with the colour and climate maps use for it.
 * Catalog kinds are one-tap starting points; a kind of the author's own is just as valid. Spark can
 * propose the missing details from the entry's lore, and only reviewed, empty fields are ever filled.
 */
export function BiomePicker({ entryId, name, summary, properties, onChange, onBeforeSpark }: {
  entryId: string; name: string; summary?: string | null; properties: Property[]; onChange: (p: Property[]) => void; onBeforeSpark?: () => Promise<unknown> | void;
}) {
  const suggest = useServerFn(suggestBiomeProfile);
  const [busy, setBusy] = useState(false);
  const [proposal, setProposal] = useState<BiomeProfile | null>(null);
  const kind = biomeKindOf(properties);
  const known = catalogBiome(kind);
  const colour = biomeColorOf(properties);
  const ownColour = isHexColor(biomeFact(properties, "color"));
  const described = loreBiome({ id: entryId, name, summary, properties });
  const nature = biomeFact(properties, "nature");
  const set = (key: string, value: string) => onChange(setProp(properties, key, value));
  const gaps = proposal ? biomeProfileGaps(properties, proposal) : [];
  const complete = [BIOME_KEYS.kind, BIOME_KEYS.nature, BIOME_KEYS.color, BIOME_KEYS.climate, BIOME_KEYS.hazard, BIOME_KEYS.resources, BIOME_KEYS.travel].every((k) => properties.some((p) => p.key === k && p.value.trim()));

  async function ask() {
    setBusy(true);
    try {
      await onBeforeSpark?.();
      const r = await suggest({ data: { entryId } });
      if (!r.ok) throw new Error(r.error);
      if (!biomeProfileGaps(properties, r.profile).length) { toast.message("Spark had nothing to add — this profile is already filled in."); return; }
      setProposal(r.profile);
    } catch (e) { toast.error((e as Error).message); } finally { setBusy(false); }
  }
  const chip = (b: { id: string; label: string; color: string }) => (
    <button type="button" key={b.id} aria-pressed={known?.id === b.id} onClick={() => onChange(applyBiome(properties, b.id))}
      className={cn("inline-flex min-h-9 items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs transition", known?.id === b.id ? "border-primary bg-primary/10" : "hover:bg-accent")}>
      <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: b.color }} />{b.label}</button>);

  return <section aria-label="Biome profile" className="rounded-lg border p-4">
    <p className="eyebrow">Biome profile</p>
    <p className="mt-1 text-xs text-muted-foreground">Name any kind of land. Maps colour areas linked to this entry, new world maps plan a place for it, and its climate drives the live weather.</p>

    <div className="mt-4 grid gap-3 sm:grid-cols-2">
      <label className="sm:col-span-2"><span className="text-sm font-medium">{BIOME_KEYS.kind}</span>
        <Input value={kind} onChange={(e) => set(BIOME_KEYS.kind, e.target.value)} placeholder="Your own, such as Glasswood — or pick one below" className="mt-1" />
        <span className="mt-1 block text-xs text-muted-foreground">{!kind ? `Until you name one, maps use “${name || "this entry"}”.` : known ? `A catalog ${known.fantasy ? "fantasy" : "natural"} biome.` : "Your own kind — taken from this entry's lore."}</span>
      </label>
      <div>
        <span className="text-sm font-medium">{BIOME_KEYS.color}</span>
        <div className="mt-1 flex items-center gap-2">
          <input type="color" aria-label={BIOME_KEYS.color} value={colour ?? described.color} onChange={(e) => set(BIOME_KEYS.color, e.target.value)} className="h-10 w-14 shrink-0 cursor-pointer rounded-md border bg-transparent" />
          <span className="min-w-0 flex-1 text-xs text-muted-foreground">{ownColour ? "Your colour" : known ? "Catalog colour" : "Chosen automatically"}</span>
          {ownColour && <Button type="button" size="sm" variant="ghost" onClick={() => set(BIOME_KEYS.color, "")}>Reset</Button>}
        </div>
      </div>
      <div>
        <span className="text-sm font-medium">{BIOME_KEYS.nature}</span>
        <div role="group" aria-label={BIOME_KEYS.nature} className="mt-1 grid grid-cols-2 gap-1">
          {BIOME_NATURES.map((n) => { const on = nature ? nature === n : described.fantasy === (n === "Fantasy anomaly");
            return <button key={n} type="button" aria-pressed={on} onClick={() => set(BIOME_KEYS.nature, n)} className={cn("min-h-10 rounded-md border px-2 text-xs transition", on ? "border-primary bg-primary/10" : "hover:bg-accent", !nature && on && "border-dashed")}>{n}</button>; })}
        </div>
        <span className="mt-1 block text-xs text-muted-foreground">{nature ? "Anomalies override the natural climate where they are drawn." : "Read from the lore until you choose."}</span>
      </div>
      <label className="sm:col-span-2"><span className="text-sm font-medium">{BIOME_KEYS.analogue}</span>
        <Select value={catalogBiome(biomeFact(properties, "analogue"))?.label ?? "none"} onValueChange={(v) => set(BIOME_KEYS.analogue, v === "none" ? "" : v)}>
          <SelectTrigger aria-label={BIOME_KEYS.analogue} className="mt-1"><SelectValue /></SelectTrigger>
          <SelectContent><SelectItem value="none">None — unlike anything natural</SelectItem>{NATURAL_BIOMES.map((b) => <SelectItem key={b.id} value={b.label}>{b.label}</SelectItem>)}</SelectContent>
        </Select>
        <span className="mt-1 block text-xs text-muted-foreground">Helps place creatures by habitat and checks that the biome suits its latitude.</span>
      </label>
      {TEXT_FIELDS.map((f) => <label key={f.key}><span className="text-sm font-medium">{f.key}</span>
        <Input value={properties.find((p) => p.key === f.key)?.value ?? ""} onChange={(e) => set(f.key, e.target.value)} placeholder={f.hint} className="mt-1" /></label>)}
    </div>

    {proposal && gaps.length > 0 ? (
      <div role="region" aria-label="Spark's suggested profile" className="mt-4 rounded-md border border-primary/50 bg-primary/5 p-3">
        <p className="flex items-center gap-1.5 text-sm font-medium"><SparkIcon className="h-4 w-4 text-primary" />Suggested from this entry's lore</p>
        <p className="mt-1 text-xs text-muted-foreground">Only the empty fields below would be filled. Everything you wrote stays as it is.</p>
        <dl className="mt-2 grid gap-x-4 gap-y-2 text-sm sm:grid-cols-2">{gaps.map((g) => <div key={g.key} className="min-w-0"><dt className="text-xs text-muted-foreground">{g.key}</dt>
          <dd className="flex items-center gap-1.5 break-words">{g.key === BIOME_KEYS.color && <span className="h-3.5 w-3.5 shrink-0 rounded-sm border" style={{ background: g.value }} />}{g.value}</dd></div>)}</dl>
        <div className="mt-3 flex flex-wrap gap-2">
          <Button type="button" size="sm" onClick={() => { onChange(applyBiomeProfile(properties, proposal)); setProposal(null); toast.success("Profile filled in — your own words were kept."); }}><Check />Use these</Button>
          <Button type="button" size="sm" variant="ghost" onClick={() => setProposal(null)}><X />Discard</Button>
        </div>
      </div>
    ) : (
      <SparkButton type="button" actions={[FILL_ACTION]} size="sm" className="mt-4" disabled={busy || complete} onClick={() => void ask()}>
        {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <SparkIcon className="h-4 w-4" />}{complete ? "Profile is complete" : busy ? "Reading the lore…" : "Fill the gaps from this entry's lore"}
      </SparkButton>
    )}

    <details className="mt-4 border-t pt-3">
      <summary className="cursor-pointer text-sm font-medium">Start from a catalog biome</summary>
      <p className="mt-1 text-xs text-muted-foreground">Picking one sets the kind and fills only empty details.</p>
      <p className="mt-3 text-xs font-medium">Fantasy</p>
      <div className="mt-1.5 flex flex-wrap gap-1.5">{FANTASY_BIOMES.map(chip)}</div>
      <p className="mt-3 text-xs font-medium">Natural</p>
      <div className="mt-1.5 flex flex-wrap gap-1.5">{NATURAL_BIOMES.map(chip)}</div>
    </details>
  </section>;
}
