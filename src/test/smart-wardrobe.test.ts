// @vitest-environment node
import {describe,it,expect} from "vitest";
import {applyGarmentTemplate,applyOutfitTemplate,garmentProperties,outfitProperties,wardrobeLibrary,readWardrobeSources} from "@/lib/ek/smart-wardrobe";
import {saveWardrobe,wardrobeOf} from "@/lib/ek/wardrobe";
import {saveOutfit,outfitPath,savedOutfits} from "@/lib/ek/clothing";
import {FIGURE_KEY} from "@/lib/ek/culture";
const design={slots:{torso:"Uniform",feet:"Boots"},occasion:"Battle",material:"Metal & leather",brief:"House colours"};
const garment={id:"g",project_id:"w",name:"Coat",type:"artefact",properties:garmentProperties("torso",{Material:"Wool",Colour:"Blue"})};
const outfit={id:"o",project_id:"w",name:"Uniform",type:"artefact",properties:outfitProperties(design)};
describe("reusable wardrobe",()=>{
 it("only lists same-world public wardrobe artefacts",()=>expect(wardrobeLibrary([garment,outfit,{...garment,id:"x",project_id:"other"},{...garment,id:"s",is_secret:true},{...garment,id:"c",type:"character"}],"w").map(e=>e.id)).toEqual(["g","o"]));
 it("copies a garment into one slot without changing other clothing or DNA",()=>{
  const base=saveWardrobe([{key:"Eye colour",value:"Green"}],design);
  const result=applyGarmentTemplate(base,garment);
  expect(wardrobeOf(result).slots).toEqual({torso:"Coat; Material: Wool; Colour: Blue",feet:"Boots"});
  expect(result).toContainEqual({key:"Eye colour",value:"Green"});expect(readWardrobeSources(result)).toEqual(["g"]);
 });
 it("preserves the previous fitted overlay in its library but detaches it from a new design",()=>{
  const base=saveOutfit(saveWardrobe([{key:FIGURE_KEY,value:"base"}],design),"old","base","old outfit");
  const result=applyOutfitTemplate(base,outfit);
  expect(outfitPath(result)).toBeNull();expect(savedOutfits(result)[0].path).toBe("old");expect(wardrobeOf(result)).toEqual(design);expect(readWardrobeSources(result)).toEqual(["o"]);
 });
 it("rejects a hidden garment or an oversized slot instead of silently clipping it",()=>{
  expect(()=>applyGarmentTemplate([],{...garment,is_secret:true})).toThrow();
  expect(()=>applyGarmentTemplate([],{...garment,summary:"x".repeat(501)})).toThrow("500-character");
 });
});
