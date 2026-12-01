// @vitest-environment node
import {describe,it,expect,vi,afterEach} from "vitest";
import {garmentReferenceLimit,resolveGarmentArtwork,clothingReferenceDirection} from "@/lib/ek/garment-references";
import {garmentProperties} from "@/lib/ek/smart-wardrobe";
import {clothingModels} from "@/lib/ek/clothing";
import {generateClothing} from "@/lib/ek/ai/clothing-gateway.server";
const asset={id:"g",project_id:"w",name:"Coat",type:"artefact",properties:garmentProperties("torso",{}),cover_path:"w/coat.png"};
afterEach(()=>vi.unstubAllGlobals());
describe("visual garment references",()=>{
 it("reserves the first reference for the figure and preserves model limits",()=>{
  expect(clothingModels.map(garmentReferenceLimit)).toEqual([3,0,2,3]);
 });
 it("rejects hidden, foreign, duplicate, missing and oversized selections",()=>{
  expect(resolveGarmentArtwork([asset],["g"],"w",3)).toEqual([asset]);
  expect(()=>resolveGarmentArtwork([asset],["g","g"],"w",3)).toThrow();
  expect(()=>resolveGarmentArtwork([asset],["g"],"w",0)).toThrow();
  expect(()=>resolveGarmentArtwork([{...asset,is_secret:true}],["g"],"w",3)).toThrow();
  expect(()=>resolveGarmentArtwork([{...asset,cover_path:"other/coat.png"}],["g"],"w",3)).toThrow();
  expect(()=>resolveGarmentArtwork([asset],["missing"],"w",3)).toThrow();
 });
 it("sends original figure first and distinguishes garments from subject identity",async()=>{
  const image=Buffer.from([137,80,78,71,13,10,26,10,0]).toString("base64");
  const fetcher=vi.fn().mockResolvedValue(new Response(JSON.stringify({data:[{b64_json:image}]})));vi.stubGlobal("fetch",fetcher);
  const figure=new Blob(["figure"],{type:"image/png"}),garment={path:"w/coat.png",label:"Coat",kind:"garment" as const,image:new Blob(["coat"],{type:"image/png"})};
  await generateClothing("key",figure,"Transparent clothing overlay","1024x1536",undefined,"medium",clothingModels[0],[garment]);
  const payload=JSON.parse(fetcher.mock.calls[0][1].body);
  expect(payload.input_references.map((r:any)=>r.image_url.url)).toEqual(["data:image/png;base64,ZmlndXJl","data:image/png;base64,Y29hdA=="]);
  expect(payload.prompt).toContain("garment design only");expect(payload.prompt).toContain("clothing pixels ONLY");expect(payload.prompt).not.toContain("SAME lore item");
  expect(()=>generateClothing("key",figure,"overlay","1024x1536",undefined,"medium",clothingModels[1],[garment])).toThrow();
 });
});
