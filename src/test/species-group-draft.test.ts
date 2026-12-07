// @vitest-environment node
import {describe,it,expect} from "vitest";
import {applyGroupPlan,applyOpenPopulation,cleanGroupPlan,populationCandidates,groupDraftInput,type GroupDraftOutput} from "@/lib/ek/species-group-draft";
import {setSpeciesRule,readSpeciesRules} from "@/lib/ek/species-questionnaire";
import {setRace,readRaces,saveRace,allowedSpeciesOptions,speciesGroupAccess,setSpeciesTraitScope} from "@/lib/ek/species-races";
import {inheritedSpeciesFacts,loreFact} from "@/lib/ek/visual-lore";
import {proposeIndividual} from "@/lib/ek/generate-individual";
import {setVisualDNALock} from "@/lib/ek/visual-dna";
const trait=(key:string,value:string,options:string[]=[],mode:"open"|"choices"|"fixed"|"range"=options.length?"choices":"open")=>({key,value,variation:{mode,options,min:null,max:null,unit:""},reason:"Population variation"});
const base=[{key:"Body plan",value:"Humanoid"},{key:"Arm count",value:"2"},{key:"Skin tone",value:"Fair"},{key:"Eyes",value:"Green"}];
const group=(name:string,traits:ReturnType<typeof trait>[])=>({name,kind:"race" as const,description:"A regional population with overlapping ancestry.",traits});
const output=(groups:GroupDraftOutput["groups"],parentVariations:GroupDraftOutput["parentVariations"]=[]):GroupDraftOutput=>({groups,parentVariations,assumptions:[]});
describe("population-based species and Spark groups",()=>{
 it("removes an inherited appearance without changing authored species descriptions or shared anatomy",()=>{
  const old=setSpeciesRule(base,"Eyes",{mode:"choice",options:["Green","Brown"],defaultValue:"Green"});
  expect(populationCandidates(old).map(t=>t.key)).toContain("Eyes");
  const next=applyOpenPopulation(old,["Skin tone","Eyes"]);
  expect(loreFact(next,"Skin tone")).toBe("Fair");expect(readSpeciesRules(next)["Skin tone"]).toEqual({mode:"choice",options:["Fair"]});
  expect(readSpeciesRules(next).Eyes).toEqual({mode:"choice",options:["Green","Brown"]});
  const species={name:"Folk",properties:next};
  expect(inheritedSpeciesFacts([],species)).toContainEqual({key:"Arm count",value:"2"});
  expect(inheritedSpeciesFacts([],species).some(p=>p.key==="Skin tone"||p.key==="Eyes")).toBe(false);
  expect(allowedSpeciesOptions("Skin tone",next,[])).toEqual(["Fair"]);
  expect(allowedSpeciesOptions("Eyes",next,[])).toEqual(["Green","Brown"]);
  expect(proposeIndividual([],species,false,()=>.99)).toContainEqual({key:"Eyes",value:"Brown",previous:""});
 });
 it("creates a new regional group with variable appearance and preserves existing groups",()=>{
  const old=saveRace(setSpeciesRule(base,"Skin tone",{mode:"choice",options:["Fair","Pale","Tan"],defaultValue:"Fair"}),{id:"old",name:"Existing",kind:"race",description:"Original",properties:[]});
  const plan=cleanGroupPlan(old,"Folk",output([group("Coastal",[trait("Skin tone","Pale and tan",["Pale","Tan"]),trait("Arm count","4",[],"fixed")])]),1,"race");
  expect(plan.groups[0]!.traits.map(t=>t.key)).toEqual(["Skin tone"]);
  const next=applyGroupPlan(old,plan,[],[plan.groups[0]!.id],()=>"new");
  const race=readRaces(next).find(r=>r.id==="new")!;
  expect(readRaces(next).find(r=>r.id==="old")?.description).toBe("Original");
  expect(readSpeciesRules(race.properties)["Skin tone"]).toEqual({mode:"choice",options:["Pale","Tan"]});
  expect(inheritedSpeciesFacts(setRace([] ,race),{name:"Folk",properties:next}).some(p=>p.key==="Skin tone")).toBe(false);
  expect(allowedSpeciesOptions("Skin tone",next,setRace([],race))).toEqual(["Pale","Tan"]);
  expect(loreFact(next,"Skin tone")).toBe("Fair");
 });
 it("requires separate parent approval for undefined population traits",()=>{
  const plan=cleanGroupPlan(base,"Folk",output([group("Hill",[trait("Hair texture","Varied",["Wavy","Curly"])])]),1,"race");
  expect(plan.parentVariations.map(p=>p.key)).toContain("Hair texture");
  expect(plan.groups[0]!.traits[0]!.requiresParent).toBe("Hair texture");
  expect(()=>applyGroupPlan(base,plan,[],["group:0"],()=>"new")).toThrow(/requires approval/);
  const next=applyGroupPlan(base,plan,["Hair texture"],["group:0"],()=>"new");
  expect(loreFact(next,"Hair texture")).toBe("");expect(speciesGroupAccess(next).canAddDifference("Hair texture","race")).toBe(true);
  expect(allowedSpeciesOptions("Hair texture",next,setRace([],readRaces(next)[0]!))).toEqual(["Wavy","Curly"]);
 });
 it("preserves explicitly bounded choices and locks, and skips duplicate names",()=>{
  let parent=setSpeciesRule(base,"Eyes",{mode:"choice",options:["Green","Brown"]});
  parent=setVisualDNALock(parent,"Skin tone","Fair");
  parent=setSpeciesTraitScope(parent,"Build","species");
  const plan=cleanGroupPlan(parent,"Folk",output([group("Folk",[]),group("Hill",[trait("Eyes","Blue",["Blue","Gold"]),trait("Skin tone","Tan",["Tan","Brown"]),trait("Build","Heavyset",["Heavyset","Lithe"])])]),2,"race");
  expect(plan.groups.map(g=>g.name)).toEqual(["Hill"]);expect(plan.groups[0]!.traits).toEqual([]);
 });
 it("supports every offered review model and bounds requests",()=>{
  const data={projectId:"00000000-0000-4000-8000-000000000001",entryId:"00000000-0000-4000-8000-000000000002",count:3,kind:"mixed",brief:"",basis:"a".repeat(64)};
  for(const model of ["auto","deepseek/deepseek-v4.1-flash","minimax/minimax-m3.1-flash","z-ai/glm-5.3-flash","moonshotai/kimi-k3.1-pro"])expect(groupDraftInput.safeParse({...data,model}).success).toBe(true);
  expect(groupDraftInput.safeParse({...data,model:"unknown"}).success).toBe(false);
 });
});
