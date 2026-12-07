import {describe,it,expect} from "vitest";
import {saveRace,readRaces,setRace,selectedRace,raceResolvedProperties,allowedSpeciesOptions,speciesChoiceIsSingle,speciesTraitHidden,setHiddenTraits,setRaceLabel,raceLabel,setSpeciesTraitScope,speciesGroupAccess,anatomyTraitIrrelevant,groupTraitIssue} from "@/lib/ek/species-races";
import {setSpeciesRule,readSpeciesRules} from "@/lib/ek/species-questionnaire";
import {inheritedSpeciesFacts,visualLoreContext,setSpeciesLink} from "@/lib/ek/visual-lore";
let parent=setSpeciesRule([{key:"Skin tone",value:"Fair"},{key:"Ears",value:"Pointed"},{key:"Lifespan",value:"450 years"},{key:"Hair growth",value:"Scalp"}],"Eyes",{mode:"choice",options:["Blue","Gold","Violet","Red","Green"],defaultValue:"Gold"});
parent=setSpeciesRule(parent,"Skin tone",{mode:"choice",options:["Fair","Charcoal"],defaultValue:"Fair"});
parent=setSpeciesRule(parent,"Hair growth",{mode:"choice",options:["Scalp","None"],defaultValue:"Scalp"});
const dark={id:"dark",name:"Dark Elf",description:"Underground lineage",properties:setSpeciesRule([{key:"Skin tone",value:"Charcoal"},{key:"Hair growth",value:"None"},{key:"Hair",value:"Silver"}],"Eyes",{mode:"choice",options:["Violet","Red"],defaultValue:"Violet"})};
const fixed={id:"wood",name:"Wood Elf",description:"Forest lineage",properties:[{key:"Eyes",value:"Green"}]};
const species={name:"Elf",type:"species",properties:saveRace(saveRace(parent,dark),fixed)};
describe("Race and adaptive character profiles",()=>{
 it("stores stable independent race profiles and names",()=>{expect(readRaces(species.properties).map(r=>r.id)).toEqual(["dark","wood"]);expect(raceLabel(setRaceLabel(species.properties,"Lineage"))).toBe("Lineage");expect(selectedRace(species.properties,setRace([],dark))?.name).toBe("Dark Elf");});
 it("resolves individual > race > species, preserving parent biology",()=>{const individual=setRace([{key:"Eyes",value:"Red"}],dark);const inherited=inheritedSpeciesFacts(individual,species);expect(inherited).toContainEqual({key:"Skin tone",value:"Charcoal"});expect(inherited).toContainEqual({key:"Lifespan",value:"450 years"});expect(inherited).toContainEqual({key:"Ears",value:"Pointed"});expect(inherited.some(p=>p.key==="Eyes")).toBe(false);expect(inherited.some(p=>p.key==="Hair")).toBe(false);expect(inheritedSpeciesFacts([],species)).toContainEqual({key:"Skin tone",value:"Fair"});});
 it("replaces the inherited rule when a race defines a fixed trait",()=>{const individual=setRace([],fixed);expect(readSpeciesRules(raceResolvedProperties(species.properties,individual)).Eyes).toBeUndefined();expect(inheritedSpeciesFacts(individual,species)).toContainEqual({key:"Eyes",value:"Green"});});
 it("narrows options and hides irrelevant fields, with no changes to existing values",()=>{const individual=setRace([{key:"Hair",value:"Silver"}],dark);expect(allowedSpeciesOptions("Eyes",species.properties,individual)).toEqual(["Violet","Red"]);expect(speciesChoiceIsSingle("Eyes",species.properties,individual)).toBe(true);expect(allowedSpeciesOptions("Skin tone",species.properties,individual)).toEqual(["Charcoal"]);expect(speciesTraitHidden("Hair style",species.properties,individual)).toBe(true);expect(individual).toContainEqual({key:"Hair",value:"Silver"});expect(speciesTraitHidden("Eyes",setHiddenTraits(parent,["Eyes"]),[])).toBe(true);expect(allowedSpeciesOptions("Sex",[{key:"Sex system",value:"Sexless"}],[])).toEqual(["Sexless"]);});
 it("uses the canonical race in generation and removes selection when switching species",()=>{const individual=setRace(setSpeciesLink([], {id:"elf",name:"Elf"}),dark);expect(visualLoreContext({name:"A",type:"character",properties:individual},species)).toContain("Underground lineage");expect(selectedRace(species.properties,setSpeciesLink(individual,{id:"orc",name:"Orc"}))).toBeUndefined();});
});

describe("Species group trait access", () => {
 const race = {
  id: "forest", name: "Forest", description: "", kind: "race" as const,
  properties: setHiddenTraits(setSpeciesRule([
   { key: "Arm count", value: "4" },
   { key: "Wings", value: "Membranous" },
   { key: "Wings notes", value: "Forest wing notes" },
   { key: "Skin tone", value: "Green" },
  ], "Eyes", { mode: "choice", options: ["Violet"], defaultValue: "Violet" }), ["Arm count"]),
 };
 const subspecies = {
  id: "coastal", name: "Coastal", description: "", kind: "subspecies" as const,
  properties: [{ key: "Wings", value: "Feathered" }, { key: "Skin tone", value: "Blue" }],
 };
 const baseline = setSpeciesRule(setSpeciesRule([{ key: "Arm count", value: "2" }, { key: "Wings", value: "None" }, { key: "Skin tone", value: "Fair" }],"Wings",{mode:"choice",options:["None","Membranous","Feathered"],defaultValue:"None"}),"Skin tone",{mode:"choice",options:["Fair","Green","Blue"],defaultValue:"Fair"});
 const withGroups = saveRace(saveRace(baseline, race), subspecies);

 it("suggests species-only anatomy without disabling saved legacy differences", () => {
  expect(speciesGroupAccess(baseline).scope("Arm count")).toBe("species");
  expect(speciesGroupAccess(baseline).scope("Skin tone")).toBe("any");
  const legacy = saveRace(baseline, { ...race, kind: undefined });
  expect(speciesGroupAccess(legacy).scope("Arm count")).toBe("any");
  expect(raceResolvedProperties(legacy, setRace([], race))).toContainEqual({ key: "Arm count", value: "4" });
 });

 it("enforces scopes for facts, notes, choice rules and hidden fields while retaining saved overrides", () => {
  let properties = setSpeciesTraitScope(withGroups, "Arm count", "species");
  properties = setSpeciesTraitScope(properties, "wings", "subspecies");
  properties = setSpeciesTraitScope(properties, "Skin tone", "race");
  properties = setSpeciesTraitScope(properties, "Eyes", "subspecies");
  const person = setRace([], race);
  const forest = raceResolvedProperties(properties, person);
  const coast = raceResolvedProperties(properties, setRace([], subspecies));
  expect(forest).toContainEqual({ key: "Arm count", value: "2" });
  expect(speciesTraitHidden("Arm count", properties, person)).toBe(false);
  expect(forest).toContainEqual({ key: "Wings", value: "None" });
  expect(forest.some(fact => fact.key === "Wings notes")).toBe(false);
  expect(allowedSpeciesOptions("Eyes", properties, person)).toBeUndefined();
  expect(coast).toContainEqual({ key: "Wings", value: "Feathered" });
  expect(coast).toContainEqual({ key: "Skin tone", value: "Fair" });
  expect(forest).toContainEqual({ key: "Skin tone", value: "Green" });
  const visual = visualLoreContext({name:"Kest",type:"character",properties:person},{name:"Aven",type:"species",properties});
  expect(visual).toContain("Allowed choices: None, Membranous, Feathered; default: None");
  expect(inheritedSpeciesFacts(person,{name:"Aven",properties})).toContainEqual({key:"Wings",value:"None"});
  expect(visual).not.toContain("Forest wing notes");
  expect(visual).toContain("Green");
  const characterOverride = setRace([{key:"Skin tone",value:"Silver"}],race);
  expect(inheritedSpeciesFacts(characterOverride,{name:"Aven",properties})).not.toContainEqual({key:"Skin tone",value:"Green"});
  expect(selectedRace(properties, person)?.kind).toBe("race");
  expect(selectedRace(properties, person)?.properties).toContainEqual({ key: "Arm count", value: "4" });
  expect(raceResolvedProperties(setSpeciesTraitScope(properties, "Arm count", "any"), person)).toContainEqual({ key: "Arm count", value: "4" });
 });

 it("adapts dependent questions to the effective anatomy", () => {
  const wingless = setSpeciesTraitScope(withGroups, "Wings", "subspecies");
  expect(speciesTraitHidden("Wing placement", wingless, setRace([], race))).toBe(true);
  expect(speciesTraitHidden("Wing placement", wingless, setRace([], subspecies))).toBe(false);
  expect(anatomyTraitIrrelevant("Eye placement", key=>key==="Eye count"?"0":"")).toBe(true);
  expect(anatomyTraitIrrelevant("Feet", key=>key==="Body plan"?"Serpentine":key==="Leg count"?"4":"")).toBe(false);
 });
});

it("offers new group differences only for traits defined on the parent species", () => {
 const facts = [{key:"Skin tone",value:"Fair"},{key:"Horns",value:"None"},{key:"Hair",value:" "},{key:"Spine notes",value:"A note without a value"}];
 const definitions = setSpeciesRule(facts,"Eyes",{mode:"choice",options:["Blue","Gold"]});
 const scoped = setSpeciesTraitScope(setSpeciesTraitScope(definitions,"Eyes","race"),"Tail","any");
 const existing = {id:"old",name:"Forest",description:"",properties:[{key:"Wing placement",value:"Forelimbs"}]};
 const species = saveRace(scoped,existing);
 const access = speciesGroupAccess(species);
 expect(access.canAddDifference("skin tone","race")).toBe(true);
 expect(access.canAddDifference("Horns","subspecies")).toBe(true);
 expect(access.canAddDifference("Eyes","race")).toBe(true);
 expect(access.canAddDifference("Eyes","subspecies")).toBe(false);
 for(const trait of ["Hair","Tail","Spine","Wing placement"]){
  expect(access.canAddDifference(trait,"race")).toBe(false);
 }
 expect(raceResolvedProperties(species,setRace([],existing)).some(p=>p.key==="Wing placement")).toBe(false);
 expect(readRaces(species)[0]!.properties).toContainEqual({key:"Wing placement",value:"Forelimbs"});
 expect(groupTraitIssue(species,existing,"Wing placement")).toBe("No permitted choices are defined on the species");
});
