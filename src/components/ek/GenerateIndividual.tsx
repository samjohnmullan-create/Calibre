import { useState } from "react";
import type { Property } from "@/lib/ek/api";
import { proposeIndividual, rerollIndividual, applyReviewedIndividual, type IndividualProposal } from "@/lib/ek/generate-individual";
import { inheritedSpeciesFacts, type VisualLoreEntry } from "@/lib/ek/visual-lore";
import { isVisualDNAKey } from "@/lib/ek/visual-dna";
import { Button } from "@/components/ui/button";
import { Shuffle, Lock, LockOpen } from "lucide-react";

type Candidate = {
  basis: string;
  items: IndividualProposal[];
  selected: string[];
  kept: string[];
  locked: string[];
};
const toggle = (keys: string[], key: string) => keys.includes(key) ? keys.filter(k => k !== key) : [...keys, key];

export function GenerateIndividual({ properties, species, onChange }: {
  properties: Property[];
  species: VisualLoreEntry;
  onChange: (p: Property[]) => void;
}) {
  const [reroll, setReroll] = useState(false);
  const [preview, setPreview] = useState<Candidate | null>(null);
  const [error, setError] = useState("");
  const basis = JSON.stringify([properties, species.name, species.properties, reroll]);
  const stale = !!preview && preview.basis !== basis;
  const current = stale ? null : preview;
  const items = current?.items ?? [];
  const included = items.filter(p => current?.selected.includes(p.key));
  let inherited: Property[] = [];
  let selectionError = "";
  if (included.length) {
    try {
      const next = applyReviewedIndividual(properties, species, included);
      inherited = inheritedSpeciesFacts(next, species);
    } catch (e) {
      selectionError = e instanceof Error ? e.message : "Check the selected traits.";
    }
  }

  function generate() {
    setError("");
    try {
      const items = current
        ? rerollIndividual(properties, species, current.items, current.kept, reroll)
        : proposeIndividual(properties, species, reroll);
      const keys = items.map(p => p.key);
      const retained = new Set(current?.kept ?? []);
      setPreview({
        basis,
        items,
        selected: keys.filter(key => !current?.items.some(p => p.key === key) || current.selected.includes(key)),
        kept: keys.filter(key => retained.has(key)),
        locked: keys.filter(key => retained.has(key) && current?.locked.includes(key)),
      });
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not generate individual.");
    }
  }

  function apply() {
    if (!current || current.basis !== basis || !included.length || selectionError) return;
    try {
      onChange(applyReviewedIndividual(properties, species, included, current.locked));
      setPreview(null);
      setError("");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not apply the candidate.");
    }
  }

  return <details className="rounded-lg border p-3 space-y-3">
    <summary className="cursor-pointer text-sm font-medium">Generate individual · Free</summary>
    <p className="text-xs text-muted-foreground">Roll permitted choices and measurements from this species and race, then review the result. Fixed and conditional traits remain inherited. Nothing is saved until you apply the candidate. No AI request is made.</p>
    <label className="flex min-h-10 items-center gap-2 text-xs">
      <input type="checkbox" checked={reroll} onChange={e => { setReroll(e.target.checked); setPreview(null); setError(""); }} />
      Include existing variable traits in reroll
    </label>
    <Button type="button" variant="outline" size="sm" className="min-h-11" disabled={!!current && !!items.length && current.kept.length === items.length} onClick={generate}>
      <Shuffle className="mr-1 h-4 w-4" />
      {current ? "Reroll unkept traits" : "Generate candidate"}
    </Button>
    {error && <p role="alert" className="text-xs text-destructive">{error}</p>}
    {stale && <p className="text-xs text-muted-foreground">The profile changed. Generate a fresh candidate before applying.</p>}
    {current && !items.length && <p className="text-xs text-muted-foreground">No eligible changes in this roll. Add variable or range rules to the species, enable reroll for existing choices, or roll again.</p>}
    {!!items.length && current && <div className="rounded border p-3 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm font-medium">{included.length} of {items.length} proposed traits selected</p>
        <Button type="button" size="sm" variant="ghost" className="min-h-10" onClick={() => setPreview({ ...current, selected: included.length === items.length ? [] : items.map(p => p.key) })}>{included.length === items.length ? "Deselect all" : "Select all"}</Button>
      </div>
      <p className="text-xs text-muted-foreground">Keep preserves a preview value on the next roll. Lock DNA saves an approved visual value to the existing character DNA locks when applied.</p>
      <div className="space-y-2">
        {items.map(p => {
          const selected = current.selected.includes(p.key);
          const kept = current.kept.includes(p.key);
          const locked = current.locked.includes(p.key);
          return <div key={p.key} className="rounded-md border p-2 space-y-2">
            <label className="flex min-h-10 items-center gap-2 text-sm">
              <input type="checkbox" aria-label={"Include " + p.key} checked={selected} onChange={() => setPreview({ ...current, selected: toggle(current.selected, p.key) })} />
              <span className="min-w-0 flex-1 font-medium">{p.key}</span>
              <span className="min-w-0 break-words text-right">{p.previous && <span className="mr-1 text-xs line-through text-muted-foreground">{p.previous}</span>}{p.value}</span>
            </label>
            <div className="flex flex-wrap gap-1.5">
              <Button type="button" size="sm" variant={kept ? "secondary" : "outline"} className="min-h-10" aria-label={"Keep " + p.key + " on reroll"} aria-pressed={kept} onClick={() => setPreview({ ...current, kept: toggle(current.kept, p.key), locked: kept ? current.locked.filter(k => k !== p.key) : current.locked })}>{kept ? "Kept" : "Keep"}</Button>
              {isVisualDNAKey(p.key) && <Button type="button" size="sm" variant={locked ? "secondary" : "outline"} className="min-h-10" aria-label={"Lock " + p.key + " DNA when applied"} aria-pressed={locked} disabled={!selected} onClick={() => setPreview({ ...current, locked: toggle(current.locked, p.key), kept: !locked && !kept ? [...current.kept, p.key] : current.kept })}>{locked ? <Lock className="size-3.5" /> : <LockOpen className="size-3.5" />}{locked ? "DNA lock selected" : "Lock DNA"}</Button>}
            </div>
          </div>;
        })}
      </div>
      {selectionError && <p role="alert" className="text-xs text-destructive">{selectionError}</p>}
      {!!inherited.length && <details><summary className="cursor-pointer text-xs">Resolved inherited traits ({inherited.length})</summary><dl className="mt-1 space-y-1">{inherited.map(p => <div key={p.key} className="flex justify-between gap-2 text-xs"><dt>{p.key}</dt><dd className="break-words text-right">{p.value}</dd></div>)}</dl></details>}
      <div className="flex flex-wrap gap-2">
        <Button type="button" size="sm" className="min-h-11" disabled={!included.length || !!selectionError} onClick={apply}>Apply {included.length} selected</Button>
        <Button type="button" size="sm" variant="ghost" className="min-h-11" onClick={() => { setPreview(null); setError(""); }}>Discard</Button>
      </div>
    </div>}
  </details>;
}
