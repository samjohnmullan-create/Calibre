// @vitest-environment node
import {describe,it,expect} from "vitest";
import {cleanReviewExtras,applyReviewExtras,extraReviewContext,readableReviewValue,reviewAreaAllowsTarget,speciesSectionReviewArea,type ReviewExtrasOutput} from "@/lib/ek/review-extras";
import {describeReviewTargets,applySpecialistChanges,type SpecialistSubject} from "@/lib/ek/specialist-review";
import {speciesBloodlineTemplates,writeSpeciesBloodlineTemplates,BLOODLINE_TEMPLATE_KEY,type BloodlineTemplate} from "@/lib/ek/bloodline";
import {loreFact} from "@/lib/ek/visual-lore";
import {setSpeciesRule} from "@/lib/ek/species-questionnaire";
import {reviewSnapshot} from "@/lib/ek/review-queue";
const species:SpecialistSubject={name:"Stormkin",type:"species",summary:"Cliff-dwelling people with inherited storm magic.",properties:[]};
const empty:ReviewExtrasOutput={tags:[],customFields:[],inheritance:[]};
const rule:BloodlineTemplate={key:"Magical abilities",variant:"Storm magic",baseline:"No storm magic",mode:"recessive",mutationRate:0};
const evidence=(value:string,creative:boolean)=>value==="Recorded source"||creative&&value.startsWith("Suggested");
describe("Spark supplemental review areas",()=>{
 it("uses the exact six species Details fields in the editor",()=>{
  const fields=describeReviewTargets(species);
  for(const key of ["Homeland","Population & range","Origins","Abilities","Relations with other peoples","Notable members"]){
   const target=fields.find(f=>f.id==="field:"+key);
   expect(target?.area,key).toBe("Details / Blueprint");
  }
  const home=fields.find(f=>f.id==="field:Homeland")!;
  expect(loreFact(applySpecialistChanges(species,{},[{id:home.id,area:home.area,label:home.label,before:home.before,value:"Cliff coast",evidence:"Recorded source"}]),"Homeland")).toBe("Cliff coast");
 });
 it("adds normalized checked tags, leaves unchecked tags and authored tags intact",()=>{
  const p={...empty,tags:[{tag:"#Long lived",evidence:"Recorded source"},{tag:"long-lived",evidence:"Recorded source"},{tag:"Existing",evidence:"Recorded source"},{tag:"unsupported",evidence:"Suggested — guess"}]};
  const changes=cleanReviewExtras(species,{},["Existing"],p,"all",true,true,evidence);
  expect(changes.map(c=>c.id)).toEqual(["tag:long-lived"]);
  const next=applyReviewExtras(species,{},species.properties,["Existing"],changes);
  expect(next.tags).toEqual(["Existing","long-lived"]);expect(next.properties).toEqual([]);
 });
 it("offers new entry-specific custom fields without duplicating native fields, aliases or saved templates",()=>{
  const p={...empty,customFields:[{key:"Iris color",value:"Blue",evidence:"Recorded source"},{key:"Native world",value:"Aster",evidence:"Recorded source"},{key:"Cliff resonance signature",value:"Three echoes",evidence:"Recorded source"},{key:"Local rite",value:"A",evidence:"Recorded source"},{key:"_canon_state",value:"secret",evidence:"Recorded source"}]};
  const ctx={template:["Local rite"]};
  const changes=cleanReviewExtras(species,ctx,[],p,"all",true,true,evidence);
  expect(changes.map(c=>c.label)).toEqual(["Cliff resonance signature"]);
  const next=applyReviewExtras(species,ctx,[],[],changes);
  expect(loreFact(next.properties,"Cliff resonance signature")).toBe("Three echoes");
  expect(()=>applyReviewExtras({...species,properties:next.properties},ctx,next.properties,[],changes)).toThrow(/already recorded/);
 });
 it("creates only selected fictional inheritance templates, never individual genotypes",()=>{
  const p={...empty,inheritance:[{...rule,evidence:"Suggested — possible fictional inheritance"}]};
  const changes=cleanReviewExtras(species,{},[],p,"inheritance",true,true,evidence);
  expect(changes).toHaveLength(1);
  expect(readableReviewValue(changes[0]!,changes[0]!.value)).toContain("Variant A: Storm magic");
  const next=applyReviewExtras(species,{},[],[],changes);
  expect(speciesBloodlineTemplates(next.properties)).toEqual([rule]);
  expect(JSON.stringify(next.properties)).not.toContain("genotype");
  expect(speciesBloodlineTemplates(applyReviewExtras(species,{},[],[],[]).properties)).toEqual([]);
 });
 it("preserves existing templates and detects stale and incompatible changes",()=>{
  const properties=writeSpeciesBloodlineTemplates([],[rule]);
  const s={...species,properties};
  const p={...empty,inheritance:[{...rule,mode:"dominant" as const,evidence:"Recorded source"}]};
  const changes=cleanReviewExtras(s,{},[],p,"all",true,true,evidence);
  expect(changes).toHaveLength(1);
  expect(speciesBloodlineTemplates(applyReviewExtras(s,{},properties,[],changes).properties)[0]?.mode).toBe("dominant");
  expect(cleanReviewExtras(s,{},[],p,"all",false,true,evidence)).toEqual([]);
  expect(()=>applyReviewExtras(species,{},[],[],changes)).toThrow(/changed/);
  expect(cleanReviewExtras({...species,properties:[{key:BLOODLINE_TEMPLATE_KEY,value:"invalid"}]}, {},[],p,"all",true,true,evidence)).toEqual([]);
 });
 it("respects variable appearance rules and does not invent simplified human genetics",()=>{
  const eye={key:"Eye colour" as const,variant:"Blue",baseline:"Green",mode:"dominant" as const,mutationRate:0,evidence:"Recorded source"};
  const p={...empty,inheritance:[eye]};
  expect(cleanReviewExtras({...species,name:"Human"}, {},[],p,"all",true,true,evidence)).toEqual([]);
  const fixed={...species,properties:[{key:"Eyes",value:"Blue"}]};
  expect(cleanReviewExtras(fixed,{},[],p,"all",true,true,evidence)).toEqual([]);
  const variable={...species,properties:setSpeciesRule([],"Eyes",{mode:"choice",options:["Blue","Green"],defaultValue:"Blue"})};
  expect(cleanReviewExtras(variable,{},[],p,"all",true,true,evidence)).toHaveLength(1);
  expect(cleanReviewExtras(variable,{},[],{...empty,inheritance:[{...eye,baseline:"Purple"}]},"all",true,true,evidence)).toEqual([]);
 });
 it("keeps focused reviews limited to the chosen area and includes saved tags in the snapshot",async()=>{
  const p={...empty,tags:[{tag:"coastal",evidence:"Recorded source"}],inheritance:[{...rule,evidence:"Recorded source"}]};
  expect(cleanReviewExtras(species,{},[],p,"tags",true,true,evidence).map(c=>c.area)).toEqual(["Tags"]);
  expect(extraReviewContext(species,{},["coastal"],["coastal","storm-born"]).tagCandidates).toContain("storm-born");
  const s={...species,summary:"",body:null,tags:[]};
  expect(await reviewSnapshot(s)).not.toBe(await reviewSnapshot({...s,tags:["coastal"]}));
 });
});

describe("focused Species Spark",()=>{
 it("restricts biological review to the requested questionnaire section and species entries",()=>{
  const anatomy={id:"field:Arm count",area:"Species · Anatomy & proportions"};
  const unrelated={id:"field:Skin colour",area:"Species · Skin & external covering"};
  const scope=speciesSectionReviewArea("anatomy");
  expect(reviewAreaAllowsTarget(scope,"species",anatomy)).toBe(true);
  expect(reviewAreaAllowsTarget(scope,"species",unrelated)).toBe(false);
  expect(reviewAreaAllowsTarget(scope,"character",anatomy)).toBe(false);
  expect(reviewAreaAllowsTarget("species-biology","species",anatomy)).toBe(true);
 });
 it("separates populations and deep dive from the species questionnaire",()=>{
  const group={id:"race:group-id:description",area:"Species · Cliff dwellers"};
  const deep={id:"field:Deep dive · physiology · example",area:"Deep Dive · Physiology"};
  expect(reviewAreaAllowsTarget("species-lineages","species",group)).toBe(true);
  expect(reviewAreaAllowsTarget("species-biology","species",group)).toBe(false);
  expect(reviewAreaAllowsTarget("species-deep-dive","species",deep)).toBe(true);
  expect(reviewAreaAllowsTarget("species-deep-dive","species",group)).toBe(false);
 });
});
