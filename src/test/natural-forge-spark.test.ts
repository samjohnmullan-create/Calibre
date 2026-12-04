import {describe,it,expect} from "vitest";
import {applyForgeSuggestion,forgeContext} from "@/lib/ek/natural-forge-spark";
import {emptyIngredient,writeIngredientProfile,readIngredientProfile} from "@/lib/ek/ingredient-profile";
import {writePreparation,emptyPreparation} from "@/lib/ek/natural-forge";
const a="00000000-0000-4000-8000-000000000001",b="00000000-0000-4000-8000-000000000002",c="00000000-0000-4000-8000-000000000003";
const plant={id:a,project_id:"p",name:"Moonleaf",type:"flora",is_secret:false,properties:writeIngredientProfile([],{...emptyIngredient(),attributes:[{label:"Mana",value:40}]})};
const suggestion={summary:"Fictional",attributes:[{label:"mana",value:90},{label:"Light",value:20}],modifiers:[],reactions:[{name:"Moonlight",kind:"convert" as const,attribute:"Mana",target:"Light",points:10}]};
describe("Natural Forge Spark integration",()=>{
 it("adds missing fields without overwriting existing scores and binds only the explicit partner",()=>{const out=applyForgeSuggestion(plant.properties,suggestion,{entryId:b,partId:null},()=>c);const profile=readIngredientProfile(out.properties);expect(profile?.attributes).toEqual([{label:"Mana",value:40},{label:"Light",value:20}]);expect(profile?.reactions?.[0]?.requires).toEqual({entryId:b,partId:null});expect(applyForgeSuggestion(plant.properties,suggestion,null,()=>c).added).toBe(1);});
 it("does not expose hidden or excluded ingredient names and identifies incomplete preparations",()=>{const product={...plant,id:c,type:"artefact",properties:writePreparation([],{...emptyPreparation(),ingredientIds:[a,b]},[a,b])};const secret={...plant,id:b,name:"Hidden source",is_secret:true};const result=forgeContext(product,[plant,secret,product],"p",null);expect(result?.preparation?.ingredients).toEqual([{name:"Moonleaf",part:null}]);expect(result?.preparation?.incomplete).toBe(true);expect(JSON.stringify(result)).not.toContain("Hidden source");});
 it("does not include secret subjects or future sources in writing context",()=>{expect(forgeContext({...plant,is_secret:true},[{...plant,is_secret:true}],"p",null)).toBeNull();expect(forgeContext({...plant,start_year:50},[{...plant,start_year:50}],"p",10)).toBeNull();});
});
