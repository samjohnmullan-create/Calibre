import {describe,it,expect} from "vitest";
import {emptyIngredient,emptyMaterial,writeIngredientProfile,writeHarvestParts,readIngredientProfile,fictionalBlend} from "@/lib/ek/ingredient-profile";
import {ingredientCatalogue,hasScoredAttribute,matchesMaterialRarity,materialSummary,harvestPartPresets,ingredientPreparationUses} from "@/lib/ek/ingredient-catalogue";
import {emptyPreparation,withIngredientSelections,writePreparation} from "@/lib/ek/natural-forge";
const a="00000000-0000-4000-8000-000000000001",b="00000000-0000-4000-8000-000000000002",c="00000000-0000-4000-8000-000000000003";
const plant={id:a,project_id:"p",type:"flora",name:"Moonleaf",is_secret:false,properties:writeHarvestParts(writeIngredientProfile([],{...emptyIngredient(),attributes:[{label:"Mana",value:45}],material:{...emptyMaterial(),rarity:"rare",quality:"fine",value:8,currency:"Crowns"}}),[{id:b,name:"Leaves",description:"",season:"Winter",profile:{...emptyIngredient(),attributes:[{label:"MANA",value:30},{label:"Dreamwalking",value:5}]}}])};
describe("world ingredient catalogue",()=>{
 it("reuses normalized attributes from whole profiles and components and excludes foreign and secret lore",()=>{const rows=ingredientCatalogue([plant,{...plant,id:c,is_secret:true},{...plant,id:c,project_id:"other"}],"p");expect(rows.find(r=>r.label==="Mana")).toMatchObject({entries:1,scored:2});expect(rows.find(r=>r.label==="Dreamwalking")?.entries).toBe(1);expect(hasScoredAttribute(plant.properties,"dreamwalking")).toBe(true);});
 it("stores optional descriptive metadata without changing fictional blend values",()=>{const p=readIngredientProfile(plant.properties);expect(materialSummary(p)).toEqual(["rare","fine quality","8 Crowns"]);expect(matchesMaterialRarity(plant.properties,"rare")).toBe(true);expect(fictionalBlend([plant],"p",c,[a]).results.find(r=>r.label==="Mana")?.value).toBe(45);});
 it("requires a named fictional currency for a recorded value and preserves unscored legacy profiles",()=>{expect(()=>writeIngredientProfile([],{...emptyIngredient(),material:{...emptyMaterial(),value:5}})).toThrow();expect(readIngredientProfile(writeIngredientProfile([],emptyIngredient()))).toEqual(emptyIngredient());});
});

describe("shared creature component catalogue",()=>{
 const creature={...plant,type:"fauna",name:"Cloudwing",properties:writeHarvestParts([{key:"Habitat",value:"Sky islands"}],[{id:b,name:"Feather",description:"Fictional material",season:"",profile:{...emptyIngredient(),attributes:[{label:"Levitation",value:40}]}}])};
 const preparation=withIngredientSelections(emptyPreparation(),[{entryId:a,partId:b}]);
 const product={...plant,id:c,type:"artefact",name:"Cloud charm",properties:writePreparation([],preparation,[a])};
 it("offers creature components instead of botanical defaults",()=>{
  expect(harvestPartPresets("fauna")).toContain("Feathers");
  expect(harvestPartPresets("fauna")).not.toContain("Root");
  expect(harvestPartPresets("flora")).toContain("Root");
 });
 it("calculates from original creature component properties without a separate ingredient record",()=>{
  const blend=fictionalBlend([creature],"p",c,[a],[{entryId:a,partId:b}]);
  expect(blend.complete).toBe(true);
  expect(blend.results.map(r=>[r.label,r.value])).toEqual([["Levitation",40]]);
  expect(creature.properties).toContainEqual({key:"Habitat",value:"Sky islands"});
 });
 it("shows the renamed component through its unchanged ID",()=>{
  const renamed=writeHarvestParts(creature.properties,[{id:b,name:"Cloud feather",description:"",season:"",profile:emptyIngredient()}]);
  const uses=ingredientPreparationUses([product],"p",a,renamed);
  expect(uses[0]?.components).toEqual([{partId:b,name:"Cloud feather",available:true}]);
 });
 it("reports missing components and excludes hidden or foreign preparations",()=>{
  const uses=ingredientPreparationUses([product,{...product,is_secret:true},{...product,project_id:"other"}],"p",a,[]);
  expect(uses).toHaveLength(1);
  expect(uses[0]?.components).toEqual([{partId:b,name:"Unavailable component",available:false}]);
 });
});
