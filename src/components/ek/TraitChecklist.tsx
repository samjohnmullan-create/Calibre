import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { BookmarkPlus, Check, Plus } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import type { Property } from "@/lib/ek/api";
import { setSpeciesTraitOverride } from "@/lib/ek/visual-lore";
import { TRAIT_GROUPS, groupOptions, savedOptions, selected, toggleTrait, traitTemplate, type TraitGroup } from "@/lib/ek/traits";
import { typeDef } from "@/lib/ek/lore-types";
import { EntrySection } from "@/components/ek/LoreDossier";
import { useTemplate } from "@/components/ek/TypeBlueprint";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { toast } from "sonner";
import { cn } from "@/lib/utils";

/** Type-specific checkbox traits (flora, fauna…). Stored as ordinary lore properties. */
export function TraitChecklist({ projectId, type, properties, inherited = [], visible = () => true, allowedOptions = () => undefined, singleChoice = () => false, onChange, groups: given, title }: {
  projectId: string; type: string; properties: Property[]; inherited?: Property[]; visible?: (key:string)=>boolean; allowedOptions?: (key:string)=>string[]|undefined; singleChoice?: (key:string)=>boolean; onChange: (p: Property[]) => void;
  /** Groups for this entry (body form aware); defaults to the type's own groups. */
  groups?: TraitGroup[]; title?: string;
}) {
  const effective=[...properties,...inherited];
  function updateField(key:string,option:string){onChange(setSpeciesTraitOverride(properties,key,singleChoice(key)?(selected(effective,key).includes(option)?"":option):selected(toggleTrait(effective,key,option),key).join(", ")));}
  const groups = (given ?? TRAIT_GROUPS[type])?.filter(g=>visible(g.key));
  const qc = useQueryClient();
  const { data: saved = [] } = useTemplate(projectId, type);
  const [adding, setAdding] = useState<Record<string, string>>({});
  if (!groups?.length) return null;
  const T = typeDef(type);

  async function keepForWorld(group: string, option: string) {
    const next = [...new Set([...saved, traitTemplate(group, option)])];
    const { error } = await supabase.from("lore_types").upsert({ project_id: projectId, key: type, label: T.label, category: "template", fields: next }, { onConflict: "project_id,key" });
    if (error) return toast.error(error.message);
    qc.invalidateQueries({ queryKey: ["lore-template", projectId, type] });
    toast.success(`“${option}” is now offered on every ${T.label.toLowerCase()}`);
  }

  return (
    <section aria-label={`${T.label} traits`} className="rounded-xl border bg-card p-5 lg:col-start-1">
      <p className="eyebrow">Attributes</p>
      <h2 className="font-display text-2xl">{title ?? `${T.label} at a glance`}</h2>
      <div className="mt-4 space-y-5">
        {groups.map((g) => {
          const on = selected(effective, g.key).map((s) => s.toLowerCase());
          const worldOpts = savedOptions(saved, g.key).map((s) => s.toLowerCase());
          const custom = adding[g.key] ?? "";const allowed=allowedOptions(g.key);const options=allowed?[...new Set([...allowed,...selected(effective,g.key)])]:groupOptions(g,effective,saved);
          return (
            <EntrySection key={g.key} title={g.label + (inherited.some(p => p.key === g.key) ? " · Inherited" : "")}>
              <p className="text-xs text-muted-foreground">{g.hint}</p>
              <div className="mt-2 flex flex-wrap gap-1.5">
                {options.map((o) => { const active = on.includes(o.toLowerCase()); const isCustom = !g.options.includes(o);
                  return <span key={o} className="inline-flex items-center">
                    <button type="button" role="checkbox" aria-checked={active} onClick={() => updateField(g.key,o)}
                      className={cn("inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-xs transition", active ? "border-primary bg-primary/15 text-foreground" : "text-muted-foreground hover:border-primary")}>
                      <span className={cn("grid h-3.5 w-3.5 place-items-center rounded-sm border", active && "border-primary bg-primary text-primary-foreground")}>{active && <Check className="h-2.5 w-2.5" />}</span>{o}{allowed&&!allowed.includes(o)?" (exception)":""}
                    </button>
                    {!allowed&&isCustom && !worldOpts.includes(o.toLowerCase()) && <button type="button" aria-label={`Offer ${o} on every ${T.label}`} title="Offer on every entry of this type" onClick={() => keepForWorld(g.key, o)} className="ml-0.5 p-1 text-muted-foreground hover:text-foreground"><BookmarkPlus className="h-3.5 w-3.5" /></button>}
                  </span>; })}
              </div>
              {!allowed&&<form className="mt-2 flex gap-1.5" onSubmit={(e) => { e.preventDefault(); const v = custom.trim(); if (!v) return; if (!on.includes(v.toLowerCase())) updateField(g.key,v); setAdding((a) => ({ ...a, [g.key]: "" })); }}>
                <Input value={custom} onChange={(e) => setAdding((a) => ({ ...a, [g.key]: e.target.value }))} placeholder={`Your own ${g.label.toLowerCase()}…`} aria-label={`Add your own ${g.label}`} className="h-8 max-w-xs text-xs" />
                <Button type="submit" size="sm" variant="ghost" disabled={!custom.trim()}><Plus />Add</Button>
              </form>}
              {g.economy && <p className="mt-1 text-xs text-muted-foreground">Places linked to this entry show these on the map's Economy & trade view.</p>}
            </EntrySection>
          );
        })}
      </div>
    </section>
  );
}
