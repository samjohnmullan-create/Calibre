import {describe,it,expect} from "vitest";
import { bodyForm } from "@/lib/ek/archetypes";
import { saveRace, setRace } from "@/lib/ek/species-races";
import {SPECIES_QUESTIONNAIRE,SPECIES_QUESTION_KEYS,readSpeciesRules,setSpeciesRule} from "@/lib/ek/species-questionnaire";
import {inheritedSpeciesFacts,visualLoreContext,withSpeciesDefaults,setSpeciesTraitOverride,resetSpeciesTrait} from "@/lib/ek/visual-lore";
describe("Structured species creator",()=>{
 it("has distinct questions across the planned biological sections",()=>{expect(SPECIES_QUESTIONNAIRE.length).toBeGreaterThanOrEqual(10);expect(new Set(SPECIES_QUESTION_KEYS).size).toBe(SPECIES_QUESTION_KEYS.length);expect(SPECIES_QUESTION_KEYS).toContain("Available sexes");expect(SPECIES_QUESTION_KEYS).toContain("Eye count");});
 it("does not impose a variable palette on one character",()=>{const properties=setSpeciesRule([{key:"Eyes",value:"Green, Violet"},{key:"Ears",value:"Pointed"}],"Eyes",{mode:"choice",options:["Green","Violet"]});const species={name:"Elf",type:"species",properties};expect(inheritedSpeciesFacts([],species)).toEqual([{key:"Ears",value:"Pointed"}]);expect(visualLoreContext({name:"A",type:"character"},species)).toContain("Allowed choices: Green, Violet; no default");});
 it("resolves ranges to individual measurements rather than a range of heights",()=>{const properties=setSpeciesRule([],"Typical adult height",{mode:"range",min:150,max:230,typical:185,unit:"cm"});const species={name:"Elf",properties};expect(inheritedSpeciesFacts([],species)).toContainEqual({key:"Height",value:"185 cm"});expect(inheritedSpeciesFacts([{key:"Height",value:"190 cm"}],species)).toEqual([]);});
 it("applies sex and life-stage rules, with explicit individual overrides and exclusions",()=>{const properties=setSpeciesRule([{key:"Horns",value:"Variable"}],"Horns",{mode:"conditional",conditions:[{field:"Sex",equals:"Female",value:"Short"},{field:"Sex",equals:"Male",value:"Long"},{field:"Life stage",equals:"Infant",value:"None"}]});const species={name:"Drakari",properties};expect(inheritedSpeciesFacts([],species)).toEqual([]);const adult=[{key:"Sex",value:"Female"}];expect(inheritedSpeciesFacts(adult,species)).toContainEqual({key:"Horns",value:"Short"});expect(inheritedSpeciesFacts([...adult,{key:"Life stage",value:"Infant"}],species)).toContainEqual({key:"Horns",value:"None"});expect(inheritedSpeciesFacts(setSpeciesTraitOverride(adult,"Horns","Curved"),species)).toEqual([]);expect(inheritedSpeciesFacts(setSpeciesTraitOverride(adult,"Horns",""),species)).toEqual([]);expect(inheritedSpeciesFacts(resetSpeciesTrait(setSpeciesTraitOverride(adult,"Horns",""),"Horns"),species)).toContainEqual({key:"Horns",value:"Short"});});
 it("retains legacy properties and removes rules without deleting lore",()=>{const properties=[{key:"Eyes",value:"Violet"}];const next=setSpeciesRule(properties,"Eyes",{mode:"choice",options:["Violet"],defaultValue:"Violet"});expect(readSpeciesRules(next).Eyes).toMatchObject({defaultValue:"Violet"});expect(setSpeciesRule(next,"Eyes",null)).toEqual(properties);});
});

describe("Species anatomy and artwork", () => {
 it("uses a selected body plan for artwork while preserving an existing artwork form", () => {
  const entry = { name: "Aven", type: "species", properties: [{ key: "Body plan", value: "Avian" }] };
  expect(bodyForm(entry)).toBe("Avian");
  expect(bodyForm({ ...entry, properties: [...entry.properties, { key: "Body form", value: "Dragon / wyrm" }] })).toBe("Dragon / wyrm");
 });

 it("keeps clinical traits in lore and inheritance while keeping them out of the image profile", () => {
  const lineage = { id: "river", name: "River", description: "", properties: [
   { key: "Reproductive organs", value: "Ovipositor" },
   { key: "Reproductive organs notes", value: "Clinical lineage note" },
  ] };
  const properties = saveRace(setSpeciesRule([
   { key: "Sexual dimorphism", value: "Plumage" },
   { key: "Reproductive anatomy", value: "Internal" },
   { key: "Reproductive organs", value: "Ovaries, Ovipositor" },
  ], "Reproductive organ placement", { mode: "choice", options: ["Pelvic"], defaultValue: "Pelvic" }), lineage);
  const species = { name: "Aven", type: "species", properties };
  const individual = setRace([{ key: "Brood structure", value: "Brood pouch" }], lineage);
  expect(inheritedSpeciesFacts(individual, species)).toContainEqual({ key: "Reproductive organs", value: "Ovipositor" });
  expect(inheritedSpeciesFacts(individual, species)).toContainEqual({ key: "Reproductive organ placement", value: "Pelvic" });
  const context = visualLoreContext({ name: "Evan", type: "character", properties: individual }, species);
  expect(context).toContain("Plumage");
  for (const clinical of ["Reproductive organs", "Reproductive anatomy", "Reproductive organ placement", "Clinical lineage note", "Brood pouch"]) {
   expect(context).not.toContain(clinical);
   expect(visualLoreContext(species)).not.toContain(clinical);
  }
 });
});
