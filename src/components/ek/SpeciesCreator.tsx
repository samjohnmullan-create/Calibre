import { useState } from "react";
import { Button } from "@/components/ui/button";
import { SpeciesQuestionnaire } from "@/components/ek/SpeciesQuestionnaire";
import { SpeciesRaceManager, TraitVisibility } from "@/components/ek/SpeciesRaceManager";
import type { Property } from "@/lib/ek/api";

export function SpeciesCreator({properties,onChange,readOnly=false}:{
  properties: Property[];
  onChange: (properties: Property[]) => void;
  readOnly?: boolean;
}) {
  const [section,setSection]=useState<"species"|"lineages">("species");
  return (
    <section className="space-y-3" aria-label="Species editor">
      <div className="flex w-fit flex-wrap gap-1 rounded-lg border bg-card p-1" role="group" aria-label="Species editor sections">
        <Button type="button" variant={section==="species"?"secondary":"ghost"} aria-pressed={section==="species"} onClick={()=>setSection("species")}>Species traits</Button>
        <Button type="button" variant={section==="lineages"?"secondary":"ghost"} aria-pressed={section==="lineages"} onClick={()=>setSection("lineages")}>Races & subspecies</Button>
      </div>
      {section==="species" ? <>
        <SpeciesQuestionnaire properties={properties} onChange={onChange} readOnly={readOnly}/>
        <TraitVisibility properties={properties} onChange={onChange} readOnly={readOnly}/>
      </> : <SpeciesRaceManager properties={properties} onChange={onChange} readOnly={readOnly}/>}
    </section>
  );
}
