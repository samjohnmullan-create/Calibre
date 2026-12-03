import {describe,it,expect} from "vitest";
import {proposeIndividual,applyIndividual} from "@/lib/ek/generate-individual";
import {setSpeciesRule} from "@/lib/ek/species-questionnaire";
import {saveRace,setRace,setHiddenTraits} from "@/lib/ek/species-races";
import {setSpeciesTraitOverride,inheritedSpeciesFacts} from "@/lib/ek/visual-lore";
import {setVisualDNALock} from "@/lib/ek/visual-dna";
import type {Property} from "@/lib/ek/api";
let parent:Property[]=[{key:"Available sexes",value:"Male, Female"},{key:"Ears",value:"Pointed"},{key:"Hair growth",value:"None"}];
parent=setSpeciesRule(parent,"Eyes",{mode:"choice",options:["Green","Blue"]});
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
