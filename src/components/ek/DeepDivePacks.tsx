import { useState } from "react";
import { EntrySection } from "@/components/ek/LoreDossier";
import { ChevronDown, Plus, RotateCcw, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Checkbox } from "@/components/ui/checkbox";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import type { Property } from "@/lib/ek/api";
import { propValue, setProp } from "@/lib/ek/blueprints";
import { selectedSpeciesId, setSpeciesLink } from "@/lib/ek/visual-lore";
import { personalityEditorOwnsDeepField } from "@/lib/ek/character-personality";
import { characterMeasurementForDeepField } from "@/lib/ek/character-measurements";
import { markingEditorOwnsDeepField } from "@/lib/ek/character-identity";
import {
  activePacks, applicableFields, CULTURE_KEY, deepKey, enablePack, fieldsFor, isIndividual, packProgress, packsFor,
  readsUnderage, resolveDeepField, savedInPack, sexCharacteristics, SPECIES_KEY, type DeepEntry, type DeepPack,
} from "@/lib/ek/deep-dive";

/** Optional boxes of descriptive detail. Values are ordinary lore facts; folding or hiding a box never deletes them. */
export function DeepDivePacks({ type, properties, entries, onChange, readOnly }: {
  type: string; properties: Property[]; entries: DeepEntry[]; onChange: (props: Property[]) => void; readOnly: boolean;
}) {
  const [here, setHere] = useState<Record<string, boolean>>({});
  const available = packsFor(type);
  const active = activePacks(properties, type);
  const individual = isIndividual(type);
  const editableFields = (pack: DeepPack) => applicableFields(properties, pack, type, entries).filter(f => !personalityEditorOwnsDeepField(type, pack.id, f.id) && !characterMeasurementForDeepField(type,pack.id,f.id) && !markingEditorOwnsDeepField(type,pack.id,f.id));
  const progress = (pack: DeepPack) => {
    if (!individual) return packProgress(properties, pack, type, entries);
    const fields = editableFields(pack);
    return { filled: fields.filter(f => resolveDeepField(properties, pack, f, entries, individual).value).length, total: fields.length };
  };
  const shown = available.filter(p => active.includes(p.id) && (!readOnly || progress(p).filled > 0));
  const offered = available.filter(p => !active.includes(p.id));
  if (!available.length || (readOnly && !shown.length)) return null;

  const isOpen = (pack: DeepPack) => !!here[pack.id];
  const setOpen = (id: string, open: boolean) => { setHere(old => ({ ...old, [id]: open })); };
  const baselineSelect = (key: string, targetType: string, label: string) => {
    const value = propValue(properties, key);
    const options = entries.filter(e => e.type === targetType);
    return <div className="min-w-0"><p className="mb-1 text-sm font-medium">{label}</p>
      <Select value={value || "none"} onValueChange={id => onChange(setProp(properties, key, id === "none" ? "" : id))}>
        <SelectTrigger aria-label={label}><SelectValue /></SelectTrigger>
        <SelectContent><SelectItem value="none">No baseline</SelectItem>
          {value && !options.some(e => e.id === value) && <SelectItem value={value} disabled>Unavailable baseline</SelectItem>}
          {options.map(e => <SelectItem key={e.id} value={e.id}>{e.name}</SelectItem>)}
        </SelectContent>
      </Select></div>;
  };
  const wantsSpecies = shown.some(p => p.baseline === "species");
  const wantsCulture = shown.some(p => p.baseline === "culture");
  const linkedSpeciesId = selectedSpeciesId(properties);
  const oldSpeciesId = propValue(properties, SPECIES_KEY);
  const legacySpecies = entries.find(e => e.type === "species" && e.id === oldSpeciesId);
  const linkedSpecies = entries.find(e => e.type === "species" && e.id === linkedSpeciesId);
  const legacyConflict = !!oldSpeciesId && oldSpeciesId !== linkedSpeciesId;

  return <EntrySection id="deep-dive" title="Deep dive">
    <h2 className="font-display text-2xl">Deep-dive packs</h2>
    {!readOnly && <p className="mt-1 text-sm text-muted-foreground">Optional boxes of extra detail. Open one, fill in what matters and fold it away. Hiding a box keeps what you wrote.</p>}
    {!readOnly && individual && (wantsSpecies || wantsCulture) && <div className="mt-4 grid gap-3 sm:grid-cols-2">
      {wantsSpecies && <div className="min-w-0 space-y-2 rounded-md border p-3">
        <p className="text-sm font-medium">Species baseline</p>
        {legacyConflict ? <>
          <p className="text-xs text-muted-foreground">This older record has a separate saved baseline: {legacySpecies?.name ?? "Unavailable species"}. It is retained until you choose to reconcile it.</p>
          {linkedSpeciesId ? <Button type="button" size="sm" variant="outline" onClick={() => onChange(setProp(properties, SPECIES_KEY, ""))}>Use linked species{linkedSpecies ? ": " + linkedSpecies.name : ""}</Button> : <>
            {legacySpecies && <Button type="button" size="sm" variant="outline" onClick={() => onChange(setSpeciesLink(properties, legacySpecies))}>Link this species to character</Button>}
            <Button type="button" size="sm" variant="ghost" onClick={() => onChange(setProp(properties, SPECIES_KEY, ""))}>Remove old baseline</Button>
          </>}
        </> : <p className="text-xs text-muted-foreground">{linkedSpecies ? "Inherited from " + linkedSpecies.name : linkedSpeciesId ? "Linked species unavailable" : "No linked species yet."}</p>}
        <a href="#species-lineage" className="text-xs text-primary underline">Manage species in Biology &amp; DNA</a>
      </div>}
      {wantsCulture && baselineSelect(CULTURE_KEY, "civilisation", "Cultural baseline")}
    </div>}
    <div className="mt-4 space-y-3">
      {shown.map(pack => {
        const open = isOpen(pack);
        const { filled, total } = progress(pack);
        return <div key={pack.id} className="rounded-lg border bg-card">
          <div className="flex items-center gap-1 pl-1 pr-1 sm:pl-2">
            <Button variant="ghost" className="h-auto min-h-11 min-w-0 flex-1 justify-start gap-2 whitespace-normal px-2 py-2 text-left" aria-expanded={open} aria-controls={`pack-${pack.id}`} onClick={() => setOpen(pack.id, !open)}>
              <ChevronDown className={`h-4 w-4 shrink-0 text-muted-foreground transition-transform ${open ? "rotate-180" : ""}`} />
              <span className="min-w-0 flex-1 font-medium">{pack.label}</span>
              <span className="shrink-0 text-xs font-normal tabular-nums text-muted-foreground" aria-label={readOnly ? `${filled} details` : `${filled} of ${total} filled in`}>{readOnly ? filled : `${filled} of ${total}`}</span>
            </Button>
            {!readOnly && <Button variant="ghost" size="icon" className="shrink-0 text-muted-foreground" aria-label={`Hide ${pack.label} pack (keep saved facts)`} title="Hide box; keep what you wrote" onClick={() => onChange(enablePack(properties, pack.id, false, type))}><X /></Button>}
          </div>
          {open && <div id={`pack-${pack.id}`} className="grid gap-x-5 gap-y-5 border-t px-3 py-4 sm:grid-cols-2 sm:px-4">
            {!readOnly && fieldsFor(pack, type).some(f => f.adult) && <p className="text-xs text-muted-foreground sm:col-span-2">For adult characters only (18+). {readsUnderage(properties) ? "Hidden because Age or Apparent age reads under 18." : fieldsFor(pack, type).some(f => f.sex) && !sexCharacteristics(properties, entries, type).length ? "Set Sex characteristics in Physiology & bonds to show these details." : ""}</p>}
            {individual && pack.id === "psychology" && <p className="text-xs text-muted-foreground sm:col-span-2">Temperament, values, empathy, moral compass, humour and character growth are edited once in <a href="#character-personality" className="text-primary underline">Personality &amp; knowledge</a>. The additional details below remain available.</p>}
            {individual && pack.id === "vitals" && <p className="text-xs text-muted-foreground sm:col-span-2">Height, weight and apparent age are recorded in <a href="#species-lineage" className="text-primary underline">Biology &amp; DNA</a>. Record scars and injury history in <a href="#anatomical-markings" className="text-primary underline">Anatomical markings</a>. Other measurements and notes remain here.</p>}
            {editableFields(pack).map(field => {
              const key = deepKey(pack.id, field.id);
              const id = `deep-${pack.id}-${field.id}`;
              const resolved = resolveDeepField(properties, pack, field, entries, individual);
              const own = propValue(properties, key);
              if (readOnly && !resolved.value) return null;
              const selected = resolved.value.split(", ").filter(Boolean);
              const set = (value: string) => onChange(setProp(properties, key, value));
              return <div key={key} className="min-w-0">
                <div className="mb-1 flex min-h-7 flex-wrap items-center justify-between gap-1">
                  <label htmlFor={id} className="text-sm font-medium">{field.label}</label>
                  {!readOnly && individual && pack.baseline && own && !field.personal && !field.individual && <Button variant="ghost" size="icon" className="h-7 w-7" aria-label={`Use baseline for ${field.label}`} title="Use baseline" onClick={() => set("")}><RotateCcw className="h-3.5 w-3.5" /></Button>}
                </div>
                {resolved.inherited && <p className="mb-2 text-xs text-muted-foreground">From {resolved.source}</p>}
                {readOnly ? <p className="whitespace-pre-wrap break-words text-sm text-muted-foreground">{resolved.value}</p> : <>
                  {field.options && <div className="mb-2 flex flex-wrap gap-x-4 gap-y-2">{field.options.map(option => <label key={option} className="flex min-h-6 items-center gap-2 text-sm"><Checkbox checked={selected.includes(option)} onCheckedChange={checked => set((checked ? [...selected, option] : selected.filter(v => v !== option)).join(", "))} />{option}</label>)}</div>}
                  {field.short
                    ? <Input id={id} aria-label={field.label} value={resolved.value} placeholder={field.hint} onChange={e => set(e.target.value)} />
                    : <Textarea id={id} aria-label={field.label} value={resolved.value} rows={3} placeholder={field.hint} onChange={e => set(e.target.value)} />}
                </>}
              </div>;
            })}
          </div>}
        </div>;
      })}
    </div>
    {!readOnly && offered.length > 0 && <div className="mt-5">
      <p className="eyebrow">Add a box</p>
      <div className="mt-2 flex flex-wrap gap-2">
        {offered.map(pack => {
          const saved = savedInPack(properties, pack);
          return <Button key={pack.id} variant="outline" size="sm" className="h-auto min-h-10 max-w-full whitespace-normal py-1.5 text-left" aria-label={`Add ${pack.label}`} onClick={() => { onChange(enablePack(properties, pack.id, true, type)); setOpen(pack.id, true); }}>
            <Plus className="h-4 w-4 shrink-0" /><span className="min-w-0">{pack.label}</span>
            {saved > 0 && <span className="shrink-0 text-xs font-normal text-muted-foreground">{saved} saved</span>}
          </Button>;
        })}
      </div>
    </div>}
  </EntrySection>;
}
