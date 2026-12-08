// @vitest-environment node
import {describe,it,expect} from "vitest";
import {describeReviewTargets,applySpecialistChanges,cleanSpecialistChanges,specialistReviewContext,type ReviewChange,type SpecialistSubject} from "@/lib/ek/specialist-review";
import {deepKey,activePacks,packsFor} from "@/lib/ek/deep-dive";
import {setVisualDNALock} from "@/lib/ek/visual-dna";
import {loreFact} from "@/lib/ek/visual-lore";
import {saveRace,readRaces} from "@/lib/ek/species-races";
import {setSpeciesRule,readSpeciesRules} from "@/lib/ek/species-questionnaire";
import {writeIngredientProfile,readIngredientProfile,emptyIngredient} from "@/lib/ek/ingredient-profile";
import {readLexicon} from "@/lib/ek/language-forge";
import {writeMemories,readMemories} from "@/lib/ek/character-memories";
const subject=(type:string,properties:SpecialistSubject["properties"]=[]):SpecialistSubject=>({name:"Example",type,properties});
const change=(s:SpecialistSubject,id:string,value:string,ctx:Parameters<typeof describeReviewTargets>[1]={}):ReviewChange=>{
 const t=describeReviewTargets(s,ctx).find(x=>x.id===id);if(!t)throw Error("Target not found: "+id);return {id:t.id,label:t.label,area:t.area,before:t.before,value,evidence:"Recorded source"};
};
describe("specialist review destinations",()=>{
 it("offers questionnaire, personality, Deep Dive and project template fields through their existing keys",()=>{
  const species=describeReviewTargets(subject("species"));
  expect(species.some(t=>t.id==="field:Build")).toBe(true);
  const person=subject("character"),ctx={template:["Custom hobby"]};
  const targets=describeReviewTargets(person,ctx);
  expect(targets.some(t=>t.id==="field:Custom hobby")).toBe(true);
  const pack=packsFor("character").find(p=>p.id==="abilities")!,key=deepKey(pack.id,"skills");
  const next=applySpecialistChanges(person,ctx,[change(person,"field:"+key,"Woodcarving",ctx)]);
  expect(loreFact(next,key)).toBe("Woodcarving");expect(activePacks(next,"character")).toContain(pack.id);
  expect(targets.some(t=>t.id==="field:"+deepKey("psychology","values"))).toBe(true);
 });
 it("protects locked and inherited values, including an inherited deep-dive field",()=>{
  const key=deepKey("vitals","voice");
  const species={id:"species",name:"Elf",type:"species",properties:[{key,value:"Resonant"}]};
  const s=subject("character",setVisualDNALock([{key:"_species_entry_id",value:"species"}],"Hair colour","Black"));
  const targets=describeReviewTargets(s,{species,baselines:[species]});
  expect(targets.some(t=>t.id==="field:Hair colour")).toBe(false);
  expect(targets.some(t=>t.id==="field:"+key)).toBe(false);
 });
 it("writes approved lineage differences and allowed rule defaults, not arbitrary keys",()=>{
  const id="coastal",base=setSpeciesRule([{key:"Eyes",value:"Blue"},{key:"Build",value:"Average, Lithe, Athletic"}],"Eyes",{mode:"choice",options:["Blue","Green"],defaultValue:"Blue"});
  const s=subject("species",saveRace(base,{id,name:"Coastal",kind:"race",description:"Old",properties:[{key:"Build",value:"Lithe"}]}));
  const next=applySpecialistChanges(s,{},[change(s,"race:"+id+":trait:Build","Athletic"),change(s,"rule:Eyes:default","Green")]);
  expect(loreFact(readRaces(next)[0]!.properties,"Build")).toBe("Athletic");expect(readSpeciesRules(next).Eyes).toMatchObject({defaultValue:"Green"});
  expect(()=>applySpecialistChanges(s,{},[change(s,"rule:Eyes:default","Purple")])).toThrow();
  expect(()=>applySpecialistChanges(s,{},[{id:"field:_canon_status",label:"bad",area:"bad",before:"",value:"canon",evidence:"x"}])).toThrow();
 // This existing large lineage fixture has repeatedly exceeded 5s on loaded CI runners.
 },15000);
 it("updates numerical fictional scores and preserves derived scores",()=>{
  const p=writeIngredientProfile([], {...emptyIngredient(),attributes:[{label:"Healing",value:20}]}),s=subject("flora",p);
  const next=applySpecialistChanges(s,{},[change(s,"ingredient:healing","35")]);
  expect(readIngredientProfile(next)?.attributes).toContainEqual({label:"Healing",value:35});
  expect(()=>applySpecialistChanges(s,{},[change(s,"ingredient:healing","101")])).toThrow();
  expect(describeReviewTargets(subject("artefact",[...p,{key:"_fictional_product_snapshot",value:"{}"}])).some(t=>t.id==="ingredient:healing")).toBe(false);
 });
 it("changes a dictionary meaning without replacing unrelated lines",()=>{
  const s=subject("language",[{key:"Lexicon",value:"a = first\n# author note\nb = second"}]);
  const next=applySpecialistChanges(s,{},[change(s,"lexicon:2","next")]);
  expect(readLexicon(next).map(w=>w.meaning)).toEqual(["first","next"]);
  expect(loreFact(next,"Lexicon")).toContain("# author note");
 });
 it("keeps private memories and their text out of the review and preserves unselected records",()=>{
  const a={id:"00000000-0000-4000-8000-000000000001",title:"Public",kind:"Personal memory" as const,account:"Saved account",emotion:"Fear",effect:"",private:false};
  const b={...a,id:"00000000-0000-4000-8000-000000000002",title:"Private",account:"PRIVATE ONLY",private:true};
  const s=subject("character",writeMemories([], [a,b]));
  const targets=describeReviewTargets(s);
  expect(JSON.stringify(targets)).not.toContain("PRIVATE ONLY");
  expect(JSON.stringify(specialistReviewContext(s.properties))).not.toContain("PRIVATE ONLY");
  const next=applySpecialistChanges(s,{},[change(s,"_character_memories:"+a.id+":emotion","Joy")]);
  expect(readMemories(next).find(m=>m.id===b.id)).toEqual(b);
 });
 it("rejects stale values and filters invented suggestions for evidence-only fields",()=>{
  const s=subject("species",[{key:"Build",value:"Lithe"}]);
  const selected=change(s,"field:Build","Athletic");
  expect(()=>applySpecialistChanges(subject("species",[{key:"Build",value:"Stocky"}]),{},[selected])).toThrow(/changed/);
  const targets=describeReviewTargets(subject("species"));
  expect(cleanSpecialistChanges([{id:"field:Typical adult height",value:"180 cm",evidence:"Suggested — typical size"}],targets,true)).toEqual([]);
 });
});
