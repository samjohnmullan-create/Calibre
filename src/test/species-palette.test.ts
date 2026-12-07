import {describe,it,expect} from "vitest";
import {speciesQuestion,speciesChoiceEnvelope,setSpeciesButtonChoices,setGroupButtonChoices,saveRace,setRace,readRaces,raceResolvedProperties,allowedSpeciesOptions,groupTraitIssue,groupTraitRuleAllowed,speciesGroupAccess,setSpeciesTraitScope} from "@/lib/ek/species-races";
import {readSpeciesRules,setSpeciesRule} from "@/lib/ek/species-questionnaire";
import {inheritedSpeciesFacts,visualLoreContext} from "@/lib/ek/visual-lore";
import {proposeIndividual,applyReviewedIndividual} from "@/lib/ek/generate-individual";
import {describeReviewTargets,applySpecialistChanges} from "@/lib/ek/specialist-review";
const palette=["Brown","Blue","Green","Amber","Grey","Violet","Silver","Gold"];
const q=speciesQuestion("Eyes")!;
const parent=setSpeciesButtonChoices([],q,palette.join(", "));
const group={id:"race-a",name:"River people",kind:"race" as const,description:"",properties:setGroupButtonChoices(parent,[],q,"Green, Violet, Silver")};
describe("Species-defined population palettes",()=>{
 it("stores selected parent buttons as the complete palette and a group subset as a choice rule",()=>{
  expect(speciesChoiceEnvelope(parent,"Eyes")).toEqual(palette);
  expect(readSpeciesRules(parent).Eyes).toEqual({mode:"choice",options:palette});
  expect(readSpeciesRules(group.properties).Eyes).toEqual({mode:"choice",options:["Green","Violet","Silver"]});
  expect(()=>setGroupButtonChoices(parent,[],q,"Pink")).toThrow(/permitted/);
  const properties=saveRace(parent,group),person=setRace([],group);
  expect(allowedSpeciesOptions("Eyes",properties,person)).toEqual(["Green","Violet","Silver"]);
  expect(allowedSpeciesOptions("Eye colour",properties,person)).toEqual(["Green","Violet","Silver"]);
  expect(inheritedSpeciesFacts(person,{name:"Species",properties}).some(p=>p.key==="Eyes")).toBe(false);
  expect(proposeIndividual(person,{name:"Species",properties},false,()=>.99)).toContainEqual({key:"Eyes",previous:"",value:"Silver"});
  expect(visualLoreContext({name:"Individual",type:"character",properties:person},{name:"Species",properties})).toContain("Allowed choices: Green, Violet, Silver");
 });
 it("inherits the parent palette if no group buttons are selected",()=>{
  const cleared={...group,properties:setGroupButtonChoices(parent,group.properties,q,"")};
  expect(allowedSpeciesOptions("Eyes",saveRace(parent,cleared),setRace([],cleared))).toEqual(palette);
 });
 it("interprets old open-variation button selections without exposing the complete catalogue",()=>{
  const p=setSpeciesRule([{key:"Eyes",value:"Blue, Green"}],"Eyes",{mode:"choice",options:[]});
  const old={...group,properties:setSpeciesRule([{key:"Eyes",value:"Green"}],"Eyes",{mode:"choice",options:[]})};
  expect(allowedSpeciesOptions("Eyes",saveRace(p,old),setRace([],old))).toEqual(["Green"]);
  expect(allowedSpeciesOptions("Eyes",p,[])).toEqual(["Blue","Green"]);
  expect(speciesGroupAccess([]).canAddDifference("Eyes","race")).toBe(false);
 });
 it("retains invalid legacy values for reconciliation but stops them affecting inherited choices",()=>{
  const invalid={...group,properties:setSpeciesRule([{key:"Eyes",value:"Pink"}],"Eyes",{mode:"choice",options:["Pink"]})};
  const p=saveRace(parent,invalid);
  expect(groupTraitIssue(p,invalid,"Eyes")).toBeTruthy();
  expect(allowedSpeciesOptions("Eyes",p,setRace([],invalid))).toEqual(palette);
  expect(readRaces(p)[0]).toEqual(invalid);
  const edited=setSpeciesButtonChoices(p,q,"Brown, Blue");
  expect(readRaces(edited)[0]).toEqual(invalid);
  expect(allowedSpeciesOptions("Eyes",edited,setRace([],invalid))).toEqual(["Brown","Blue"]);
  expect(()=>applyReviewedIndividual(setRace([],invalid),{name:"Species",properties:edited},[{key:"Eyes",previous:"",value:"Pink"}])).toThrow(/choices changed/);
 });
 it("honours parent ranges and species-only scopes",()=>{
  const p=setSpeciesRule(parent,"Typical adult height",{mode:"range",min:150,max:220,unit:"cm"});
  expect(groupTraitRuleAllowed(p,"Typical adult height",{mode:"range",min:170,max:190,unit:"cm"})).toBe(true);
  expect(groupTraitRuleAllowed(p,"Typical adult height",{mode:"range",min:170,max:240,unit:"cm"})).toBe(false);
  const invalid={...group,properties:setSpeciesRule([], "Typical adult height",{mode:"range",min:170,max:240,unit:"cm"})};
  expect(readSpeciesRules(raceResolvedProperties(saveRace(p,invalid),setRace([],invalid)))["Typical adult height"]).toMatchObject({min:150,max:220});
  expect(allowedSpeciesOptions("Eyes",saveRace(setSpeciesTraitScope(p,"Eyes","species"),group),setRace([],group))).toEqual(palette);
 });
 it("restricts Spark corrections to the current species palette",()=>{
  const subject={type:"species",name:"Species",summary:"",properties:saveRace(parent,group),body:null};
  const target=describeReviewTargets(subject).find(t=>t.id==="race:"+group.id+":trait:Eyes");
  expect(target?.options).toEqual(palette);
  expect(target?.restricted).toBe(true);
  const change={id:target!.id,label:target!.label,area:target!.area,before:target!.before,value:"Pink",evidence:"test"};
  expect(()=>applySpecialistChanges(subject,{},[change])).toThrow();
 });
});
