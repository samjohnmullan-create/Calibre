import {describe,it,expect} from "vitest";
import {BRUSH_PRESETS,marineZoneMasks} from "@/lib/ek/atlas-brush-presets";
import {blueprintPrompt,renderZoneSchema,shapeRing,type RenderZone} from "@/lib/ek/atlas-render-blueprint";
import {oceanZones} from "@/lib/ek/atlas-ocean-zones";
const geometry=shapeRing("rectangle",[.2,.2],[.8,.8]);
const zone=(kind:RenderZone["kind"],brief=""):RenderZone=>({id:"c2ded97e-ae08-44e5-8e17-e1d427040000",kind,brief,geometry,density:75,feather:25,locked:false,promote:false});
describe("Atlas preset brush library",()=>{
 it("offers at least 30 unique useful brushes with schema-safe editable instructions",()=>{
  expect(BRUSH_PRESETS.length).toBeGreaterThanOrEqual(30);
  expect(new Set(BRUSH_PRESETS.map(p=>p.id)).size).toBe(BRUSH_PRESETS.length);
  expect(BRUSH_PRESETS.map(p=>p.name)).toEqual(expect.arrayContaining(["Coral reef","Mystical forest"]));
  for(const p of BRUSH_PRESETS){
   const z={...zone(p.kind,p.brief),density:p.density,feather:p.feather};
   expect(renderZoneSchema.safeParse(z).success).toBe(true);
   const prompt=blueprintPrompt("",[z],"region",20,[],.5);
   expect(prompt).toContain(p.name);
   expect(prompt).toContain("12 km wide × 6 km tall");
  }
 });
 it("sends marine polygons to the actual water shader, excluding protected and zero-strength brushes",()=>{
  const masks=marineZoneMasks([zone("reef"),zone("land"),{...zone("shelf"),locked:true},{...zone("ocean"),density:0}]);
  expect(masks).toHaveLength(1);
  expect(masks[0].meta).toMatchObject({type:"reef",strength:75,feather:25,mode:"area"});
  expect(masks[0].geometry).toEqual(geometry);
  const painted=oceanZones(64,64,masks)!;
  expect(painted.reef[32*64+32]).toBe(75);
  expect(painted.reef[0]).toBe(0);
  expect(painted.depth.every(v=>v===0)).toBe(true);
 });
});
