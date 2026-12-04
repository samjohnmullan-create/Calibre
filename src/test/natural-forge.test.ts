import {describe,it,expect} from "vitest";
import {emptyPreparation,writePreparation,readPreparation,ingredientCandidates,preparationsUsing,botanicalFacts} from "@/lib/ek/natural-forge";
const a="00000000-0000-4000-8000-000000000001",b="00000000-0000-4000-8000-000000000002";
const plant={id:a,project_id:"world",name:"Moonleaf",type:"flora",is_secret:false,properties:[]};
describe("natural forge",()=>{
 it("preserves artefact properties and canonical ingredient IDs",()=>{const p=writePreparation([{key:"Rarity",value:"Rare"}],{...emptyPreparation(),ingredientIds:[a],effect:"Dreams of the moon"},[a]);expect(readPreparation(p)?.ingredientIds).toEqual([a]);expect(p).toContainEqual({key:"Rarity",value:"Rare"});});
 it("rejects unavailable or duplicate ingredients",()=>{expect(()=>writePreparation([],{...emptyPreparation(),ingredientIds:[a]},[])).toThrow();expect(()=>writePreparation([],{...emptyPreparation(),ingredientIds:[a,a]},[a])).toThrow();});
 it("filters secret foreign and draft ingredients",()=>{expect(ingredientCandidates([plant,{...plant,id:b,is_secret:true}],"world",b)).toEqual([plant]);expect(ingredientCandidates([{...plant,project_id:"other"}],"world",b)).toEqual([]);expect(ingredientCandidates([{...plant,properties:[{key:"_canon_status",value:"draft"}]}],"world",b)).toEqual([]);});
 it("derives backlinks and botanical facts from existing lore",()=>{const potion={...plant,id:b,type:"artefact",properties:writePreparation([],{...emptyPreparation(),ingredientIds:[a]},[a])};expect(preparationsUsing([plant,potion],"world",a)).toEqual([potion]);expect(preparationsUsing([{...potion,is_secret:true}],"world",a)).toEqual([]);expect(botanicalFacts([{key:"Habitat",value:"Forest"}])).toEqual([{label:"Habitat",value:"Forest"}]);});
});
