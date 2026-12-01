import { z } from "zod";
import type { Property } from "./api";
import { SPECIES_DRAFT_MODELS } from "./species-draft";
import { isVisualDNAKey } from "./visual-dna";
import { loreFact, setLoreFact } from "./visual-lore";

export const offspringInput = z.object({
 projectId:z.string().uuid(),
 parentIds:z.array(z.string().uuid()).length(2).refine(ids=>ids[0]!==ids[1],"Choose two distinct parents"),
 model:z.enum(SPECIES_DRAFT_MODELS.map(m=>m.id)),
 brief:z.string().trim().max(6000),
 name:z.string().trim().max(120),
});
export const offspringOutput = z.strictObject({
 name:z.string(),summary:z.string(),lore:z.array(z.string()),
 traits:z.array(z.strictObject({key:z.string(),value:z.string()})),
 assumptions:z.array(z.string()),
});
export type OffspringDraft=z.infer<typeof offspringOutput>;
export type OffspringInput=z.infer<typeof offspringInput>;
export type OffspringResult={ok:true;draft:OffspringDraft}|{ok:false;error:string};
const allowed=/^(species|ancestry|pronouns|occupation|personality|temperament|abilities|magical abilities|inherited weaknesses|heritage|background|goals|strengths|weaknesses|story hooks|allegiance|home|distinctive features)$/i;
export function cleanOffspringTraits(traits:Property[]):Property[]{
 const seen=new Set<string>();
 return traits.slice(0,100).flatMap(p=>{
  const key=p.key.trim(),value=p.value.trim().slice(0,1200),id=key.toLowerCase();
  if(!key||key.startsWith("_")||!value||seen.has(id)||(!isVisualDNAKey(key)&&!allowed.test(key)))return [];
  if(/^(https?:\/\/|data:)/i.test(value))return [];
  seen.add(id);return [{key,value}];
 });
}
export function cleanOffspringDraft(draft:OffspringDraft):OffspringDraft {
 const name=draft.name.trim().slice(0,120),summary=draft.summary.trim().slice(0,2400);
 const lore=draft.lore.map(p=>p.trim().slice(0,3000)).filter(Boolean).slice(0,8);
 if(!name||!summary||!lore.length)throw new Error("The model returned an incomplete offspring draft.");
 return {name,summary,lore,traits:cleanOffspringTraits(draft.traits),assumptions:draft.assumptions.map(p=>p.trim().slice(0,700)).filter(Boolean).slice(0,12)};
}
/** Existing shared species/race and explicitly selected parental traits win over draft guesses. */
export function mergeOffspringTraits(base:Property[],traits:Property[]):Property[]{
 let out=base;
 for(const p of cleanOffspringTraits(traits))if(!loreFact(out,p.key).trim())out=setLoreFact(out,p.key,p.value);
 return out;
}
