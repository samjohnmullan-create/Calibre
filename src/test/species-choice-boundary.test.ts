// @vitest-environment node
import {describe,it,expect} from "vitest";
import {speciesQuestion,speciesChoiceEnvelope,setSpeciesButtonChoices,setGroupButtonChoices,saveRace,readRaces,setRace,raceResolvedProperties,allowedSpeciesOptions,groupTraitIssue,groupTraitRuleAllowed,groupTraitValueAllowed} from "@/lib/ek/species-races";
import {readSpeciesRules,setSpeciesRule} from "@/lib/ek/species-questionnaire";
import {inheritedSpeciesFacts,loreFact} from "@/lib/ek/visual-lore";
import {proposeIndividual,applyReviewedIndividual} from "@/lib/ek/generate-individual";
import {describeReviewTargets,applySpecialistChanges} from "@/lib/ek/specialist-review";
import {cleanGroupPlan} from "@/lib/ek/species-group-draft";
const eye=speciesQuestion("Eyes")!,build=speciesQuestion("Build")!;
const colours=["Brown","Blue","Green","Amber","Grey","Violet","Silver","Gold"];
const parent=setSpeciesButtonChoices([],eye,colours.join(", "));
const group={id:"coastal",name:"Coastal",kind:"race" as const,description:"Coastal population",properties:[]};
describe("Species > population > individual choice boundaries",()=>{
 it("saves a species button palette and selects only a subset on the race",()=>{
  expect(readSpeciesRules(parent).Eyes).toEqual({mode:"choice",options:colours});
  const selected=setGroupButtonChoices(parent,[],eye,"Green, Violet, Silver"),species=saveRace(parent,{...group,properties:selected});
  const individual=setRace([],group);
  expect(speciesChoiceEnvelope(species,"Eyes")).toEqual(colours);
  expect(allowedSpeciesOptions("Eyes",species,individual)).toEqual(["Green","Violet","Silver"]);
  expect(inheritedSpeciesFacts(individual,{name:"Folk",properties:species})).not.toContainEqual({key:"Eyes",value:"Green, Violet, Silver"});
  expect(proposeIndividual(individual,{name:"Folk",properties:species},false,()=>.99)).toContainEqual({key:"Eyes",previous:"",value:"Silver"});
  expect(()=>setGroupButtonChoices(parent,selected,eye,"Red")).toThrow(/permitted/);
  expect(()=>applyReviewedIndividual(individual,{name:"Folk",properties:species},[{key:"Eyes",previous:"",value:"Blue"}])).toThrow(/choices changed/);
  expect(setGroupButtonChoices(parent,selected,eye,"")).toEqual([]);
 });
 it("interprets legacy open rules with selected buttons as bounded palettes",()=>{
  const old=setSpeciesRule([{key:"Eyes",value:colours.join(", ")}],"Eyes",{mode:"choice",options:[]});
  const legacy=setSpeciesRule([{key:"Eyes",value:"Green, Silver"}],"Eyes",{mode:"choice",options:[]});
  const species=saveRace(old,{...group,properties:legacy});
  expect(allowedSpeciesOptions("Eyes",species,setRace([],group))).toEqual(["Green","Silver"]);
  expect(readSpeciesRules(readRaces(species)[0]!.properties).Eyes).toEqual({mode:"choice",options:[]});
 });
 it("keeps invalid legacy values but never inherits them after a parent choice is removed",()=>{
  const groupProps=setGroupButtonChoices(parent,[],eye,"Green, Violet");
  const species=setSpeciesButtonChoices(saveRace(parent,{...group,properties:groupProps}),eye,"Blue, Green");
  expect(groupTraitIssue(species,readRaces(species)[0]!,"Eyes")).toBeTruthy();
  expect(allowedSpeciesOptions("Eyes",species,setRace([],group))).toEqual(["Blue","Green"]);
  expect(readSpeciesRules(readRaces(species)[0]!.properties).Eyes).toEqual({mode:"choice",options:["Green","Violet"]});
 });
 it("enforces narrowed ranges and disallows bypass through open or changed units",()=>{
  const p=setSpeciesRule([],"Typical adult height",{mode:"range",min:150,max:220,unit:"cm"});
  expect(groupTraitRuleAllowed(p,"Typical adult height",{mode:"range",min:170,max:190,unit:"cm"})).toBe(true);
  expect(groupTraitRuleAllowed(p,"Typical adult height",{mode:"range",min:130,max:190,unit:"cm"})).toBe(false);
  expect(groupTraitRuleAllowed(p,"Typical adult height",{mode:"choice",options:[]})).toBe(false);
  expect(groupTraitValueAllowed(p,"Typical adult height","230 cm")).toBe(false);
  expect(groupTraitValueAllowed(p,"Typical adult height","180 cm")).toBe(true);
 });
 it("allows custom options only after defining them on the species, including build palettes",()=>{
  const p=setSpeciesButtonChoices([],build,"Lithe, Athletic, Crystalline");
  expect(speciesChoiceEnvelope(p,"Build")).toEqual(["Lithe","Athletic","Crystalline"]);
  expect(()=>setGroupButtonChoices(p,[],build,"Heavyset")).toThrow();
  expect(loreFact(setGroupButtonChoices(p,[],build,"crystalline"),"Build")).toBe("Crystalline");
 });
 it("bounds Spark group corrections and draft proposals to the actual palette",()=>{
  const species=saveRace(parent,{...group,properties:[]});
  const subject={name:"Folk",type:"species",properties:species};
  const target=describeReviewTargets(subject).find(t=>t.id==="race:coastal:trait:Eyes")!;
  expect(target.options).toEqual(colours);expect(target.restricted).toBe(true);
  expect(()=>applySpecialistChanges(subject,{},[{id:target.id,area:target.area,label:target.label,before:target.before,value:"Red",evidence:"Source"}])).toThrow();
  const plan=cleanGroupPlan(parent,"Folk",{parentVariations:[],groups:[{name:"Hill",kind:"race",description:"Population",traits:[{key:"Eyes",value:"Red",reason:"Test",variation:{mode:"choices",options:["Red"],min:null,max:null,unit:""}}]}],assumptions:[]},1,"race");
  expect(plan.groups[0]!.traits).toEqual([]);
 });
});
