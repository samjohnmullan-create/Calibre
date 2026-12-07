import {describe,it,expect} from "vitest";
import {proposeIndividual,applyIndividual,rerollIndividual,applyReviewedIndividual} from "@/lib/ek/generate-individual";
import {setSpeciesRule} from "@/lib/ek/species-questionnaire";
import {saveRace,setRace,setHiddenTraits} from "@/lib/ek/species-races";
import {setSpeciesTraitOverride,inheritedSpeciesFacts} from "@/lib/ek/visual-lore";
import {setVisualDNALock,readVisualDNALocks} from "@/lib/ek/visual-dna";
import type {Property} from "@/lib/ek/api";
let parent:Property[]=[{key:"Available sexes",value:"Male, Female"},{key:"Ears",value:"Pointed"},{key:"Hair growth",value:"None"}];
parent=setSpeciesRule(parent,"Eyes",{mode:"choice",options:["Green","Blue","Amber","Hazel"]});
parent=setSpeciesRule(parent,"Hair",{mode:"choice",options:["Silver","Black"]});
parent=setSpeciesRule(parent,"Typical adult height",{mode:"range",min:170,max:190,unit:"cm"});
parent=setSpeciesRule(parent,"Horns",{mode:"conditional",conditions:[{field:"Sex",equals:"Female",value:"Short"}]});
const race={id:"wood",name:"Wood Elf",description:"",properties:setSpeciesRule([],"Eyes",{mode:"choice",options:["Amber","Hazel"]})};
const species={name:"Elf",properties:saveRace(parent,race)};
describe("Generate individual",()=>{
 it("uses only author-defined choices and ranges, race overrides, and inherited conditions",()=>{
 const original=setRace([],race);const next=proposeIndividual(original,species,false,()=>0.99);
 expect(next).toContainEqual({key:"Sex",previous:"",value:"Female"});expect(next).toContainEqual({key:"Eyes",previous:"",value:"Hazel"});expect(next).toContainEqual({key:"Height",previous:"",value:"190 cm"});
 expect(next.some(p=>["Hair","Ears","Horns"].includes(p.key))).toBe(false);expect(original.some(p=>p.key==="Eyes")).toBe(false);
 expect(inheritedSpeciesFacts(applyIndividual(original,next),species)).toContainEqual({key:"Horns",value:"Short"});
 });
 it("preserves existing traits unless reroll is enabled",()=>{const original=[{key:"Eyes",value:"Blue"},{key:"Sex",value:"Female"},{key:"Occupation",value:"Smith"}];expect(proposeIndividual(original,species,false,()=>0).some(p=>p.key==="Eyes")).toBe(false);const next=proposeIndividual(original,species,true,()=>0);expect(next).toContainEqual({key:"Eyes",previous:"Blue",value:"Green"});expect(applyIndividual(original,next)).toContainEqual({key:"Occupation",value:"Smith"});});
 it("respects exclusions, hidden fields and explicit juvenile life stage",()=>{const original=setSpeciesTraitOverride([{key:"Life stage",value:"Child"}],"Eyes","");expect(proposeIndividual(original,species,false,()=>0).map(p=>p.key)).toEqual(["Sex"]);const hidden={...species,properties:setHiddenTraits(species.properties,["Eyes"])};expect(proposeIndividual([],hidden,false,()=>0).some(p=>p.key==="Eyes")).toBe(false);});
 it("does not invent missing values or apply a stale proposal",()=>{expect(proposeIndividual([],{name:"Unknown",properties:[]})).toEqual([]);expect(applyIndividual([{key:"Eyes",value:"Red"}],[{key:"Eyes",previous:"Blue",value:"Green"}])).toEqual([{key:"Eyes",value:"Red"}]);});
 it("does not generate child traits from adult measurement rules",()=>{expect(proposeIndividual([{key:"Life stage",value:"Infant"}],species,false,()=>0).some(p=>p.key==="Height")).toBe(false);});
 it("keeps no-hair as an individual choice and skips dependent attributes",()=>{let p=setSpeciesRule([],"Hair",{mode:"choice",options:["None","Silver"]});p=setSpeciesRule(p,"Hair length",{mode:"choice",options:["Long"]});expect(proposeIndividual([],{name:"Elf",properties:p},false,()=>0)).toEqual([{key:"Hair",previous:"",value:"None"}]);});
});

it("will not apply an old candidate after its trait has been locked",()=>{
 const original=[{key:"Eyes",value:"Blue"}];
 const locked=setVisualDNALock(original,"Eyes","Blue");
 expect(applyIndividual(locked,[{key:"Eyes",previous:"Blue",value:"Green"}])).toEqual(locked);
});


describe("reviewed individual candidates",()=>{
 it("keeps chosen preview values while rerolling other fields",()=>{
  const original=setRace([],race);
  const first=proposeIndividual(original,species,false,()=>0.99);
  const next=rerollIndividual(original,species,first,["Eyes"],false,()=>0);
  expect(next).toContainEqual({key:"Eyes",previous:"",value:"Hazel"});
  expect(next).toContainEqual({key:"Sex",previous:"",value:"Male"});
  expect(next).toContainEqual({key:"Height",previous:"",value:"170 cm"});
  expect(original.some(p=>p.key==="Eyes"||p.key==="Height")).toBe(false);
 });
 it("keeps preview values even when replacing existing variable traits",()=>{
  const original=[{key:"Eyes",value:"Blue"},{key:"Sex",value:"Male"}];
  const first=proposeIndividual(original,species,true,()=>0.99);
  const next=rerollIndividual(original,species,first,["Sex"],true,()=>0);
  expect(next).toContainEqual({key:"Sex",previous:"Male",value:"Female"});
  expect(next.filter(p=>p.key==="Sex")).toHaveLength(1);
  expect(next).toContainEqual({key:"Eyes",previous:"Blue",value:"Green"});
 });
 it("applies only selected proposals and explicitly approved visual locks",()=>{
  const original:Property[]=[];
  const proposals=proposeIndividual(original,species,false,()=>0.99);
  const approved=proposals.filter(p=>p.key==="Eyes"||p.key==="Sex");
  const next=applyReviewedIndividual(original,species,approved,["Eyes","Height"]);
  expect(next).toContainEqual({key:"Eyes",value:"Hazel"});
  expect(next).toContainEqual({key:"Sex",value:"Female"});
  expect(next.some(p=>p.key==="Height")).toBe(false);
  expect(readVisualDNALocks(next)).toEqual([{key:"Eyes",value:"Hazel"}]);
  expect(original).toEqual([]);
 });
 it("rejects outdated previews instead of partially applying them",()=>{
  const original:Property[]=[{key:"Eyes",value:"Green"}];
  const preview=[{key:"Eyes",previous:"Green",value:"Blue"},{key:"Sex",previous:"",value:"Female"}];
  const changed=[{key:"Eyes",value:"Hazel"}];
  expect(()=>applyReviewedIndividual(changed,species,preview)).toThrow("changed");
  expect(()=>applyReviewedIndividual(setVisualDNALock(original,"Eyes","Green"),species,preview)).toThrow("changed");
  expect(changed).toEqual([{key:"Eyes",value:"Hazel"}]);
 });
 it("rejects a kept or selected feature incompatible with the resulting anatomy",()=>{
  let properties=setSpeciesRule([],"Hair",{mode:"choice",options:["None","Silver"]});
  properties=setSpeciesRule(properties,"Hair length",{mode:"choice",options:["Long"]});
  const subject={name:"Elf",properties};
  const first=proposeIndividual([],subject,false,()=>0.99);
  expect(first).toContainEqual({key:"Hair length",previous:"",value:"Long"});
  expect(()=>rerollIndividual([],subject,first,["Hair length"],false,()=>0)).toThrow("conflict");
  expect(()=>applyReviewedIndividual([],subject,[{key:"Hair",previous:"",value:"None"},{key:"Hair length",previous:"",value:"Long"}])).toThrow("conflict");
 });
});
