import {describe,it,expect} from "vitest";
import {speciesBloodlineTemplates,writeSpeciesBloodlineTemplates,bloodlineRules,bloodlineStatus,writeBloodlineRules,type BloodlineRule} from "@/lib/ek/bloodline";
import {mixedSpeciesParents,applyHybridChoice} from "@/lib/ek/hybrid-ancestry";
import {setSpeciesLink,loreFact,selectedSpeciesId} from "@/lib/ek/visual-lore";
const rule:BloodlineRule={key:"Ancestral curse",variant:"Moon curse",baseline:"Unaffected",mode:"recessive",mutationRate:0,genotype:"Aa"};
const elf={id:"elf",project_id:"w",type:"species",name:"Elf"},human={id:"human",project_id:"w",type:"species",name:"Human"},half={id:"half",project_id:"w",type:"species",name:"Half-elf"};
const a={id:"a",project_id:"w",type:"character",name:"A",properties:setSpeciesLink([],elf)},b={id:"b",project_id:"w",type:"character",name:"B",properties:setSpeciesLink([],human)};
const entries=[elf,human,half,a,b];
describe("species bloodlines",()=>{
 it("stores templates without assigning genotypes",()=>{const {genotype,...template}=rule;const p=writeSpeciesBloodlineTemplates([], [template]);expect(speciesBloodlineTemplates(p)).toEqual([template]);expect(bloodlineRules(p)).toEqual([]);});
 it("distinguishes recorded statuses",()=>{expect(bloodlineStatus(writeBloodlineRules([], [rule]),rule.key).status).toBe("carrier");expect(bloodlineStatus(writeBloodlineRules([], [{...rule,genotype:"AA"}]),rule.key).status).toBe("expressed");expect(bloodlineStatus([],rule.key).status).toBe("unknown");});
 it("requires explicit hybrid approval and never guesses a species",()=>{expect(mixedSpeciesParents([a,b],entries,"w").map(e=>e.id)).toEqual(["elf","human"]);expect(applyHybridChoice([],[a,b],entries,"w","half",false)).toEqual([]);const p=applyHybridChoice([],[a,b],entries,"w","half",true);expect(selectedSpeciesId(p)).toBe("half");expect(loreFact(p,"Ancestry")).toBe("Elf × Human");expect(selectedSpeciesId(applyHybridChoice([],[a,b],entries,"w","",true))).toBe("");expect(()=>applyHybridChoice([],[a,b],entries,"w","missing",true)).toThrow();expect(mixedSpeciesParents([a,b],[{...elf,is_secret:true},human],"w")).toEqual([]);});
});