import { useState, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { SpeciesQuestionnaire } from "@/components/ek/SpeciesQuestionnaire";
import { SpeciesRaceManager, TraitVisibility } from "@/components/ek/SpeciesRaceManager";
import type { Property } from "@/lib/ek/api";

export function SpeciesCreator({properties,onChange,readOnly=false,references,scientificView,inheritedFrom=[]}:{
  properties: Property[];
  /** Traits inherited live from the parent species when this species is a variant. */
  inheritedFrom?: (Property & { source: string })[];
  onChange: (properties: Property[]) => void;
  readOnly?: boolean;
  references: ReactNode;
  scientificView: ReactNode;
}) {
  const [section,setSection]=useState<"species"|"lineages"|"references"|"science">("species");
  return (
    <section className="space-y-3" aria-label="Species editor">
      <div className="flex w-fit flex-wrap gap-1 rounded-lg border bg-card p-1" role="group" aria-label="Species editor sections">
        <Button type="button" variant={section==="species"?"secondary":"ghost"} aria-pressed={section==="species"} onClick={()=>setSection("species")}>Species traits</Button>
        <Button type="button" variant={section==="lineages"?"secondary":"ghost"} aria-pressed={section==="lineages"} onClick={()=>setSection("lineages")}>Races & subspecies</Button>
        <Button type="button" variant={section==="references"?"secondary":"ghost"} aria-pressed={section==="references"} onClick={()=>setSection("references")}>References</Button>
        <Button type="button" variant={section==="science"?"secondary":"ghost"} aria-pressed={section==="science"} onClick={()=>setSection("science")}>Scientific View</Button>
      </div>
      {section==="species" ? <>
        <SpeciesQuestionnaire properties={properties} onChange={onChange} readOnly={readOnly} inheritedFrom={inheritedFrom}/>
        <TraitVisibility properties={properties} onChange={onChange} readOnly={readOnly}/>
      </> : section==="lineages" ? <SpeciesRaceManager properties={properties} onChange={onChange} readOnly={readOnly}/> : section==="references" ? references : scientificView}
    </section>
  );
}
