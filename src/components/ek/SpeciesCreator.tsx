import { useEffect,useState, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { PopulationVariationPanel,SpeciesGroupSpark } from "./SpeciesGroupSpark";
import { SpeciesQuestionnaire } from "@/components/ek/SpeciesQuestionnaire";
import { SpeciesRaceManager, TraitVisibility } from "@/components/ek/SpeciesRaceManager";
import type { Property } from "@/lib/ek/api";

export function SpeciesCreator({properties,onChange,readOnly=false,references,scientificView,toolRequest,groupSpark}:{
  toolRequest?:{section:"references"|"science";sequence:number};
  groupSpark?:{projectId:string;entryId:string;beforeReview:()=>Promise<void>;onApply:(p:Property[],checked:{basis:string;updatedAt:string})=>Promise<void>};
  properties: Property[];
  onChange: (properties: Property[]) => void;
  readOnly?: boolean;
  references: ReactNode;
  scientificView: ReactNode;
}) {
  const [section,setSection]=useState<"species"|"lineages"|"references"|"science">("species");
  useEffect(()=>{if(toolRequest)setSection(toolRequest.section);},[toolRequest]);
  return (
    <section className="min-w-0 space-y-3" aria-label="Species editor">
      <div className="grid min-w-0 grid-cols-2 gap-1 rounded-lg border bg-card p-1 xl:grid-cols-4" role="group" aria-label="Species editor sections">
        <Button type="button" className="h-auto min-h-11 min-w-0 whitespace-normal px-2 text-xs sm:text-sm" variant={section==="species"?"secondary":"ghost"} aria-pressed={section==="species"} onClick={()=>setSection("species")}>Species traits</Button>
        <Button type="button" className="h-auto min-h-11 min-w-0 whitespace-normal px-2 text-xs sm:text-sm" variant={section==="lineages"?"secondary":"ghost"} aria-pressed={section==="lineages"} onClick={()=>setSection("lineages")}>Races & subspecies</Button>
        <Button type="button" className="h-auto min-h-11 min-w-0 whitespace-normal px-2 text-xs sm:text-sm" variant={section==="references"?"secondary":"ghost"} aria-pressed={section==="references"} onClick={()=>setSection("references")}>References</Button>
        <Button type="button" className="h-auto min-h-11 min-w-0 whitespace-normal px-2 text-xs sm:text-sm" variant={section==="science"?"secondary":"ghost"} aria-pressed={section==="science"} onClick={()=>setSection("science")}>Scientific View</Button>
      </div>
      {section==="species" ? <>
        <PopulationVariationPanel properties={properties} onChange={onChange} readOnly={readOnly}/>
        <SpeciesQuestionnaire properties={properties} onChange={onChange} readOnly={readOnly}/>
        <TraitVisibility properties={properties} onChange={onChange} readOnly={readOnly}/>
      </> : section==="lineages" ? <SpeciesRaceManager properties={properties} onChange={onChange} readOnly={readOnly} spark={!readOnly&&groupSpark?<SpeciesGroupSpark {...groupSpark} properties={properties}/>:undefined}/> : section==="references" ? references : scientificView}
    </section>
  );
}
