// @vitest-environment node
import {describe,it,expect} from "vitest";
import {appendLayer,moveLayer,readOutfitPlan,commitOutfitPlan,garmentLayer,compatibilityNote,slotText} from "@/lib/ek/outfit-plan";
import {wardrobeOf,saveWardrobe} from "@/lib/ek/wardrobe";
import {garmentProperties} from "@/lib/ek/smart-wardrobe";
import {saveOutfit,outfitPath,savedOutfits} from "@/lib/ek/clothing";
import {FIGURE_KEY} from "@/lib/ek/culture";
const garment={id:"g",project_id:"w",name:"Coat",type:"artefact",properties:garmentProperties("torso",{"Species compatibility":"Elf"})};
const base=saveWardrobe([{key:"Eye colour",value:"Green"},{key:FIGURE_KEY,value:"base"}],{slots:{torso:"Shirt",feet:"Boots"},occasion:"Everyday",material:"Culture-led",brief:""});
describe("outfit builder",()=>{
 it("layers, reorders and persists without altering other slots",()=>{
  let plan=appendLayer(readOutfitPlan(base),"torso",garmentLayer(garment,"w","torso"));
  plan=moveLayer(plan,"torso",1,-1);
  const saved=commitOutfitPlan(base,plan);
  expect(wardrobeOf(saved).slots.torso).toContain("Layer 1 (inner to outer): Coat");
  expect(wardrobeOf(saved).slots.feet).toBe("Boots");expect(readOutfitPlan(saved)).toEqual(plan);expect(saved).toContainEqual({key:"Eye colour",value:"Green"});
 });
 it("preserves previous overlay, ignores stale layer metadata after an ordinary wardrobe edit",()=>{
  const old=saveOutfit(base,"old","base","old outfit");
  const next=commitOutfitPlan(old,appendLayer(readOutfitPlan(old),"torso",{text:"Coat"}));
  expect(outfitPath(next)).toBeNull();expect(savedOutfits(next)[0].path).toBe("old");
  const edited=saveWardrobe(next,{...wardrobeOf(next),slots:{torso:"New shirt"}});
  expect(readOutfitPlan(edited).torso).toEqual([{text:"New shirt"}]);
 });
 it("rejects wrong slot and world, warns on uncertain compatibility",()=>{
  expect(()=>garmentLayer(garment,"w","feet")).toThrow();expect(()=>garmentLayer(garment,"other","torso")).toThrow();
  expect(compatibilityNote(garment,"Elf")).toBe("");expect(compatibilityNote(garment,"Orc")).toContain("Orc");
 });
 it("does not silently truncate long descriptions or mix None with other layers",()=>{
  expect(()=>appendLayer({torso:[{text:"x".repeat(490)}]},"torso",{text:"Coat"})).toThrow("500");
  expect(slotText(appendLayer({torso:[{text:"None"}]},"torso",{text:"Coat"}).torso!)).toBe("Coat");
 });
});
