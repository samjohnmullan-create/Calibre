import {describe,it,expect} from "vitest";
import {setVisualDNALock,readVisualDNALocks} from "@/lib/ek/visual-dna";
import {visualLoreContext} from "@/lib/ek/visual-lore";
import {compileModelPrompt} from "@/lib/ek/ai/model-prompt";
import {setSpeciesRule} from "@/lib/ek/species-questionnaire";
import {proposeIndividual} from "@/lib/ek/generate-individual";
import {figurePrompt} from "@/lib/ek/culture";
describe("Visual DNA snapshots",()=>{
 it("locks only supported physical traits and preserves original lore",()=>{
 const original=[{key:"Eyes",value:"Blue"},{key:"Occupation",value:"Smith"}];
 const locked=setVisualDNALock(original,"Eyes","Green");expect(readVisualDNALocks(locked)).toEqual([{key:"Eyes",value:"Green"}]);expect(locked).toContainEqual(original[0]);expect(readVisualDNALocks(setVisualDNALock(locked,"Occupation","Knight"))).toHaveLength(1);expect(setVisualDNALock(locked,"Eyes",null)).toEqual(original);
 });
 it("puts locked traits ahead of conflicting ordinary values for every model",()=>{
 const properties=setVisualDNALock([{key:"Eyes",value:"Blue"}],"Eyes","Green");
 const prompt=visualLoreContext({name:"A",type:"character",properties});
 for(const model of ["realvisxl","flux-dev","qwen-edit-2509","tencent/hy-image-v3.5-preview"]){const result=compileModelPrompt(prompt,model);expect(result).toContain('LOCKED VISUAL DNA');expect(result).toContain('"key":"Eyes","value":"Green"');}
 const focus=compileModelPrompt(prompt,"realvisxl").split("Resolved individual visual cues")[1].split("\n")[0];expect(focus).toContain("Eyes: Green");expect(focus).not.toContain("Eyes: Blue");
 });
 it("protects locked traits from random rerolls",()=>{
 const properties=setVisualDNALock([{key:"Eyes",value:"Blue"}],"Eyes","Blue");
 const species={name:"Elf",properties:setSpeciesRule([],"Eyes",{mode:"choice",options:["Green"]})};
 expect(proposeIndividual(properties,species,true,()=>0)).toEqual([]);
 });
 it("supports inherited trait snapshots and explicitly protects locked traits in custom figure prompts",()=>{
 const properties=setVisualDNALock([],"Eyes","Amber");
 const species={name:"Elf",properties:[{key:"Eyes",value:"Green"}]};
 const prompt=figurePrompt({name:"A",type:"character",properties},"Blue eyes",{mode:"custom",custom:{features:"Blue eyes"},species});
 expect(prompt).toContain("locked visual DNA remains unchanged");expect(prompt).toContain('"lockedTraits":[{"key":"Eyes","value":"Amber"}]');
 });
});
