import { useEffect,useState, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { PopulationVariationPanel,SpeciesGroupSpark } from "./SpeciesGroupSpark";
import { SpeciesQuestionnaire } from "@/components/ek/SpeciesQuestionnaire";
import { SpeciesRaceManager, TraitVisibility } from "@/components/ek/SpeciesRaceManager";
import type { Property } from "@/lib/ek/api";
import type {PopulationArtworkContext} from "./SpeciesGroupArtwork";
import type { ReviewArea } from "@/lib/ek/review-extras";
import { SparkIcon } from "./SparkIcon";

export function SpeciesCreator({properties,onChange,readOnly=false,references,scientificView,toolRequest,groupSpark,onReview,populationArtwork}:{
  populationArtwork?:PopulationArtworkContext;
  onReview?:(area:ReviewArea,scope:"facts"|"revise")=>void;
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
      {!readOnly&&onReview&&<section className="space-y-3 rounded-xl border border-primary/25 bg-card p-3" aria-label="Species Spark">
        <h2 className="flex items-center gap-2 font-display text-lg"><SparkIcon className="size-5 text-primary"/>Species Spark</h2>
        <p className="text-xs text-muted-foreground">Develop biology and population diversity using saved lore. Review and approve changes before applying; biology reviews can continue in the background.</p>
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          <Button type="button" variant="outline" className="min-h-11 h-auto whitespace-normal" onClick={()=>onReview("species-biology","facts")}>Fill missing biological traits</Button>
          <Button type="button" variant="outline" className="min-h-11 h-auto whitespace-normal" onClick={()=>onReview("species-biology","revise")}>Biological review</Button>
          <Button type="button" variant="outline" className="min-h-11 h-auto whitespace-normal" onClick={()=>onReview("species-classification","revise")}>Evolution &amp; origins</Button>
          <Button type="button" variant="outline" className="min-h-11 h-auto whitespace-normal" onClick={()=>onReview("species-deep-dive","revise")}>Deep dive</Button>
          <Button type="button" variant="outline" className="min-h-11 h-auto whitespace-normal" onClick={()=>onReview("inheritance","revise")}>Inheritance review</Button>
          <Button type="button" variant="outline" className="min-h-11 h-auto whitespace-normal" onClick={()=>onReview("species-lineages","revise")}>Review existing populations</Button>
          <Button type="button" variant="outline" className="min-h-11 h-auto whitespace-normal" onClick={()=>setSection("references")}>Reference images</Button>
          <Button type="button" variant="outline" className="min-h-11 h-auto whitespace-normal" onClick={()=>setSection("science")}>Scientific View</Button>
        </div>
        {groupSpark&&section!=="lineages"&&<SpeciesGroupSpark {...groupSpark} properties={properties}/> }
      </section>}
      <div className="grid min-w-0 grid-cols-2 gap-1 rounded-lg border bg-card p-1 xl:grid-cols-4" role="group" aria-label="Species editor sections">
        <Button type="button" className="h-auto min-h-11 min-w-0 whitespace-normal px-2 text-xs sm:text-sm" variant={section==="species"?"secondary":"ghost"} aria-pressed={section==="species"} onClick={()=>setSection("species")}>Species traits</Button>
        <Button type="button" className="h-auto min-h-11 min-w-0 whitespace-normal px-2 text-xs sm:text-sm" variant={section==="lineages"?"secondary":"ghost"} aria-pressed={section==="lineages"} onClick={()=>setSection("lineages")}>Races & subspecies</Button>
        <Button type="button" className="h-auto min-h-11 min-w-0 whitespace-normal px-2 text-xs sm:text-sm" variant={section==="references"?"secondary":"ghost"} aria-pressed={section==="references"} onClick={()=>setSection("references")}>References</Button>
        <Button type="button" className="h-auto min-h-11 min-w-0 whitespace-normal px-2 text-xs sm:text-sm" variant={section==="science"?"secondary":"ghost"} aria-pressed={section==="science"} onClick={()=>setSection("science")}>Scientific View</Button>
      </div>
      {section==="species" ? <>
        <PopulationVariationPanel properties={properties} onChange={onChange} readOnly={readOnly}/>
        <SpeciesQuestionnaire properties={properties} onChange={onChange} readOnly={readOnly} onReviewSection={onReview?area=>onReview(area,"revise"):undefined}/>
        <TraitVisibility properties={properties} onChange={onChange} readOnly={readOnly}/>
      </> : section==="lineages" ? <SpeciesRaceManager artwork={populationArtwork} properties={properties} onChange={onChange} readOnly={readOnly} spark={!readOnly&&groupSpark?<SpeciesGroupSpark {...groupSpark} properties={properties}/>:undefined}/> : section==="references" ? references : scientificView}
    </section>
  );
}
