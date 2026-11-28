import { SYMBOL_SETS } from "@/lib/ek/lenses";
import type { Property } from "@/lib/ek/api";

/** Economic facts live only in lore properties; the map reads them, never stores its own copy. */
export const EXPORTS_KEY = "Exports";
export const RESOURCES = SYMBOL_SETS.resources.symbols;

const ALIASES: Record<string, string> = {
  grain: "grain", wheat: "grain", barley: "grain", farm: "grain", farmland: "grain", farming: "grain",
  timber: "timber", wood: "timber", lumber: "timber", logging: "timber",
  ore: "ore", iron: "ore", silver: "ore", copper: "ore", mine: "ore", mining: "ore", gold: "ore",
  gems: "gems", gem: "gems", jewels: "gems", crystal: "gems",
  fish: "fishery", fishery: "fishery", fishing: "fishery",
  wine: "vineyard", vineyard: "vineyard", vineyards: "vineyard", grapes: "vineyard",
  market: "market", trade: "market", markets: "market",
  herbs: "grain", berries: "grain", fruit: "grain", spices: "market", tea: "grain", fibre: "craft", oil: "market",
  resin: "timber", dyes: "craft", pelts: "craft", leather: "craft", scales: "craft", bone: "craft",
  ivory: "gems", feathers: "craft", venom: "market", milk: "grain", wool: "craft", silk: "craft", game: "grain", meat: "grain",
  craft: "craft", forge: "craft", smithing: "craft", crafts: "craft",
};

/** Resource symbol ids named in an entry's export / resource properties (deduped, stable order). */
export function resourcesOf(properties: Property[] | null | undefined): string[] {
  const out: string[] = [];
  for (const p of properties ?? []) {
    if (!/export|resource|industry|harvested/i.test(p.key)) continue;
    for (const raw of p.value.split(/[,;/]|\band\b/i)) {
      const words = raw.trim().toLowerCase().split(/\s+/);
      const id = words.map((w) => ALIASES[w.replace(/[^a-z]/g, "")]).find(Boolean);
      if (id && !out.includes(id)) out.push(id);
    }
  }
  return out;
}

const labelOf = (id: string) => RESOURCES.find((r) => r.id === id)?.label.split(" /")[0] ?? id;

/** Add or remove one resource on the entry's Exports property, keeping any free text the user wrote. */
export function toggleResource(properties: Property[], id: string): Property[] {
  const has = resourcesOf(properties).includes(id);
  const i = properties.findIndex((p) => p.key.toLowerCase() === EXPORTS_KEY.toLowerCase());
  const parts = i >= 0 ? properties[i].value.split(",").map((s) => s.trim()).filter(Boolean) : [];
  const next = has ? parts.filter((s) => resourcesOf([{ key: EXPORTS_KEY, value: s }])[0] !== id) : [...parts, labelOf(id)];
  const prop = { key: EXPORTS_KEY, value: next.join(", ") };
  if (i >= 0) return properties.map((p, j) => (j === i ? prop : p));
  return [...properties, prop];
}
