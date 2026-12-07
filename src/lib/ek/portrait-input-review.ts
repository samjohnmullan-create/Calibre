import type {PromptBudgetInfo} from "./ai/image-prompt-budget";
type Fact = { key: string; value: string };
export type VisualLoreCoverage = { label: string; sourceChars: number; includedChars: number; extracted: boolean };
export type VisualProfileReview = {
  subject: string;
  appearance: Fact[];
  species?: string;
  lineage?: string;
  inherited: Fact[];
  lockedTraits: Fact[];
  excludedTraits: string[];
  lockConflicts: { key: string; locked: string; current: string }[];
  markings: { type: string; region: string; side: string; location: string; locked: boolean }[];
  loreCoverage: VisualLoreCoverage[];
};

export type PortraitInputReview = VisualProfileReview & {
  model: string;
  style?: string;
  output?: string;
  delivery: "background" | "foreground";
  outfit: string;
  composition: string;
  direction: string;
  references: { label: string; role: string }[];
  connectedLore: { name: string; type: string; relationships: string[]; retainedChars: number; sourceChars: number; eligibleFacts?:number; includedFacts?:number; omittedFacts?:number }[];
  prompt: string;
  promptBudget?:PromptBudgetInfo;
};

type Extraction = { sourceChars: number; retainedChars: number };
type Compiled = {
  subject: { name: string; facts: Fact[]; lore: string };
  species: { name: string; race?: { name: string } | null; lore: string; inheritedDefaults: Fact[]; excludedTraits: string[] } | null;
  lockedTraits?: Fact[];
  anatomicalMarkings?: VisualProfileReview["markings"];
  loreExtraction?: { subject?: Extraction; species?: Extraction | null };
};

/** Summarise the actual compiled profile, rather than separately counting raw
 * properties (which can include facts the image pipeline deliberately excludes). */
export function summarizeVisualProfile(canonicalProfile: string): VisualProfileReview {
  const p = JSON.parse(canonicalProfile.slice(canonicalProfile.indexOf("\n") + 1)) as Compiled;
  const inherited = p.species?.inheritedDefaults ?? [];
  const lockedTraits = p.lockedTraits ?? [];
  const norm = (key: string) => key.trim().toLowerCase();
  const effective = new Map([...inherited, ...p.subject.facts].map(f => [norm(f.key), f.value]));
  const lockConflicts = lockedTraits.flatMap(f => {
    const current = effective.get(norm(f.key)) ?? "";
    return current === f.value ? [] : [{ key: f.key, locked: f.value, current }];
  });
  function coverage(label: string, lore: string, extraction?: Extraction | null): VisualLoreCoverage {
    return { label, sourceChars: extraction?.sourceChars ?? lore.length, includedChars: extraction?.retainedChars ?? lore.length, extracted: !!extraction };
  }
  return {
    subject: p.subject.name, appearance: p.subject.facts, species: p.species?.name,
    lineage: p.species?.race?.name, inherited, lockedTraits,
    excludedTraits: p.species?.excludedTraits ?? [], lockConflicts,
    // Explicitly project display fields: no internal storage paths, IDs or coordinates.
    markings: (p.anatomicalMarkings ?? []).map(m => ({ type: m.type, region: m.region, side: m.side, location: m.location, locked: m.locked })),
    loreCoverage: [
      coverage("Entry", p.subject.lore, p.loreExtraction?.subject),
      ...(p.species ? [coverage("Linked species", p.species.lore, p.loreExtraction?.species)] : []),
    ],
  };
}
