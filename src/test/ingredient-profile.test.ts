import {describe,it,expect} from "vitest";
import {emptyIngredient,writeIngredientProfile,readIngredientProfile,fictionalBlend} from "@/lib/ek/ingredient-profile";
const a="00000000-0000-4000-8000-000000000001",b="00000000-0000-4000-8000-000000000002",c="00000000-0000-4000-8000-000000000003";
const base={id:a,project_id:"world",name:"Moonleaf",type:"flora",is_secret:false,properties:writeIngredientProfile([{key:"Habitat",value:"Forest"}],{...emptyIngredient(),attributes:[{label:"Healing",value:72}]})};
const catalyst={...base,id:b,name:"Sunroot",properties:writeIngredientProfile([],{...emptyIngredient(),modifiers:[{label:"healing",kind:"enhance",percent:30}]})};
describe("fictional ingredient engine",()=>{
 it("preserves existing lore and distinguishes unknown from explicit zero",()=>{expect(base.properties).toContainEqual({key:"Habitat",value:"Forest"});expect(readIngredientProfile(base.properties)?.attributes).toEqual([{label:"Healing",value:72}]);expect(readIngredientProfile([])).toBeNull();expect(()=>writeIngredientProfile([],{...emptyIngredient(),attributes:[{label:"Healing",value:101}]})).toThrow();});
 it("computes bounded fictional enhancements and inhibition case-insensitively",()=>{const r=fictionalBlend([base,catalyst],"world",c,[a,b]);expect(r.results[0]?.value).toBe(94);expect(r.complete).toBe(true);expect(fictionalBlend([catalyst],"world",c,[b]).results).toEqual([]);const inhibitor={...catalyst,properties:writeIngredientProfile([],{...emptyIngredient(),modifiers:[{label:"HEALING",kind:"inhibit",percent:50}]})};expect(fictionalBlend([base,inhibitor],"world",c,[a,b]).results[0]?.value).toBe(36);});
 it("reports incomplete results without using secret or cross-world ingredients",()=>{const r=fictionalBlend([base,{...catalyst,is_secret:true}],"world",c,[a,b]);expect(r.unavailable).toEqual([b]);expect(r.complete).toBe(false);expect(r.results[0]?.value).toBe(72);});
});
