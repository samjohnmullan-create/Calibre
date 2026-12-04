import {IngredientProfileEditor} from "./IngredientProfileEditor";
import {IngredientReactionsEditor} from "./IngredientReactionsEditor";
import {HarvestPartsEditor} from "./HarvestPartsEditor";
import {IngredientLoreSummary} from "./IngredientLoreSummary";
import {IngredientPreparationUses} from "./IngredientPreparationUses";
import {ingredientCatalogue} from "@/lib/ek/ingredient-catalogue";
import type {LoreEntry,Property} from "@/lib/ek/api";

type Props={projectId:string;entryId:string;properties:Property[];entries:LoreEntry[];readOnly:boolean;onChange:(p:Property[])=>void};
/** Whole-ingredient controls shared by Herbalist, Alchemist and creature lore. */
export function IngredientProfileTools({projectId,entryId,properties,entries,readOnly,onChange}:Props){
 const currentEntries=entries.map(e=>e.id===entryId&&e.project_id===projectId?{...e,properties:properties as unknown as LoreEntry["properties"]}:e);
 const labels=ingredientCatalogue(currentEntries,projectId).map(a=>a.label);
 return <div className="space-y-3"><IngredientProfileEditor attributeLabels={labels} properties={properties} readOnly={readOnly} onChange={onChange}/><IngredientReactionsEditor projectId={projectId} entryId={entryId} entries={currentEntries} properties={properties} readOnly={readOnly} onChange={onChange}/></div>;
}
export function CreatureMaterials({projectId,entryId,properties,entries,readOnly,onChange}:Props){
 return <div className="space-y-4 min-w-0">
  <p className="text-xs text-muted-foreground">Record imaginary usable creature materials once, in their source lore. Alchemist reads these profiles and component identities directly. Map resource categories describe trade groups, and Cadaver records observations of specimens; neither creates ingredient scores automatically.</p>
  {readOnly?<IngredientLoreSummary properties={properties}/>:<>
   <details className="rounded border p-2"><summary className="cursor-pointer text-sm font-medium">Whole-creature fictional properties</summary><div className="mt-2"><IngredientProfileTools projectId={projectId} entryId={entryId} properties={properties} entries={entries} readOnly={readOnly} onChange={onChange}/></div></details>
   <HarvestPartsEditor projectId={projectId} entryId={entryId} properties={properties} entries={entries} readOnly={readOnly} onChange={onChange}/>
  </>}
  <IngredientPreparationUses projectId={projectId} entryId={entryId} properties={properties} entries={entries}/>
  <p className="text-xs text-muted-foreground"><a href="#specimen-catalogue" className="text-primary underline">View specimen observations and scientific anatomy</a></p>
 </div>;
}
