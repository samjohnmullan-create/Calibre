import {describe,it,expect} from "vitest";
import {blueprintSchema,emptyBlueprint,shapeRing,polygonArea,settlementZone,resolveZone,cropZones,projectZones,blueprintPrompt,summarizeRenderZones,zoneGuideRings,changedZone,zoneSignature,zoneRole,blueprintIssues,type RenderZone} from "@/lib/ek/atlas-render-blueprint";
import {mapDetailLevel} from "@/lib/ek/atlas-map-scale";
import type {Feature,LoreEntry,MapRow} from "@/lib/ek/api";
const id="c2ded97e-ae08-44e5-8e17-e1d427040000",lid="c2ded97e-ae08-44e5-8e17-e1d427040001";
const zone:RenderZone={id,kind:"trees",geometry:shapeRing("rectangle",[.2,.2],[.6,.6]),brief:"Ancient trees",density:80,feather:20,promote:true,locked:false};
const map={id:"m",image_path:"project/maps/map/v1.webp",width:1000,height:500,scale:"region",realm_id:"r"} as MapRow;
const entry={id:lid,type:"settlement",properties:[{key:"Settlement width (km)",value:"2"}],is_secret:false,realm_id:"r"} as unknown as LoreEntry;
const marker={kind:"marker",lore_entry_id:lid,geometry:[[.5,.5]],is_secret:false,valid_from:null,valid_to:null} as Feature;
describe("persistent map render blueprints",()=>{
 it("validates distinct zones and rejects empty shapes or unlinked settlements",()=>{
  const b={...emptyBlueprint(map.image_path!),zones:[zone]};
  expect(blueprintSchema.safeParse(b).success).toBe(true);
  expect(blueprintSchema.safeParse({...b,zones:[zone,zone]}).success).toBe(false);
  expect(blueprintSchema.safeParse({...b,zones:[{...zone,kind:"settlement"}]}).success).toBe(false);
  expect(blueprintSchema.safeParse({...b,zones:[{...zone,geometry:[[0,0],[1,0],[.3,0]]}]}).success).toBe(false);
 });
 it("provides the same real footprint on both axes, refuses unknown scale or out-of-map fit",()=>{
  const x=settlementZone(entry.properties,[.5,.5],10,1000,500)!;
  expect(x.diameterKm).toBe(2);expect(x.geometry[0][0]).toBeCloseTo(.4);expect(x.geometry[0][1]).toBeCloseTo(.3);
  expect(settlementZone(entry.properties,[.5,.5],null,1000,500)).toBeNull();
  expect(settlementZone(entry.properties,[.02,.02],10,1000,500)?.inside).toBe(false);
 });
 it("tracks current lore and pin, excludes draft, secret, missing and duplicate markers",()=>{
  const town={...zone,kind:"settlement" as const,loreId:lid};
  expect(resolveZone(town,[marker],[entry],map,10)?.geometry[0][0]).toBeCloseTo(.4);
  expect(resolveZone(town,[{...marker,geometry:[[.6,.5]]}],[entry],map,10)?.geometry[0][0]).toBeCloseTo(.5);
  expect(resolveZone(town,[marker,marker],[entry],map,10)).toBeNull();
  expect(resolveZone(town,[marker],[{...entry,is_secret:true}],map,10)).toBeNull();
  expect(resolveZone(town,[{...marker,valid_from:3}],[entry],map,10)).toBeNull();
 });
 it("clips inherited geometry accurately and projects only explicitly offered zones",()=>{
  const clipped=cropZones([zone],{x0:.4,y0:.4,x1:.8,y1:.8});
  expect(polygonArea(clipped[0].geometry)).toBeCloseTo(.25);
  const projected=projectZones([zone,{...zone,locked:true},{...zone,promote:false}],[.5,0,.2,0,.5,.3]);
  expect(projected).toHaveLength(1);expect(projected[0].geometry[0]).toEqual([.30000000000000004,.4]);
 });
 it("numbers actual guides, respects protection, and uses physical map width for tree detail",()=>{
  const zones=[zone,{...zone,kind:"protected" as const,locked:true}];
  expect(zoneGuideRings(zones)).toHaveLength(1);
  expect(blueprintPrompt("Author brief",zones,"continent",2000)).toContain("Vegetation coverage, not individual trees");
  expect(blueprintPrompt("",zones,"continent",2)).toContain("individual trees");
  expect(mapDetailLevel("continent",2)).toBe("local");
  expect(zoneRole("farmland","world",40000)).toBe("Agricultural coverage");
 });
 it("sends linked physical lore, actual zone dimensions and explicit terrain changes to the model",()=>{
  const dunes={...entry,type:"biome",name:"Sandy dunes",summary:"Wind-sculpted golden dune fields",properties:[{key:"Appearance",value:"Fine curved ridges"}]} as unknown as LoreEntry;
  const linked={...zone,kind:"natural" as const,loreId:lid,brief:"Blend into surrounding land"};
  expect(resolveZone(linked,[],[dunes],map,10)).toEqual(linked);
  expect(resolveZone(linked,[],[{...dunes,is_secret:true}],map,10)).toBeNull();
  expect(resolveZone(linked,[],[entry],map,10)).toBeNull();
  const prompt=blueprintPrompt("",[linked],"region",10,[dunes],.5);
  expect(prompt).toContain("Sandy dunes");expect(prompt).toContain("Fine curved ridges");expect(prompt).toContain("4 km wide × 2 km tall");expect(prompt).toContain("visibly replace");
  expect(blueprintPrompt("",[linked],"region",10,[{...dunes,is_secret:true}],.5)).not.toContain("Sandy dunes");
 });
 it("uses local land and ocean brush instructions at the registered scale without changing the coastline",()=>{
  for(const kind of ["land","shelf","ocean"] as const){
   const guide={...zone,kind,brief:"Subtle natural detail"};
   expect(blueprintSchema.safeParse({...emptyBlueprint(map.image_path!),zones:[guide]}).success).toBe(true);
   const prompt=blueprintPrompt("",[guide],"region",10,[],.5);
   expect(prompt).toContain("4 km wide × 2 km tall");
   expect(prompt).toContain("physical scale");
   expect(prompt).toContain("Preserve registered coastline");
   expect(zoneGuideRings([guide])).toHaveLength(1);
  }
  expect(zoneRole("ocean","settlement",1)).toContain("harbours");
 });
 it("flags changed settings and unplaced linked lore without editing them",()=>{
  expect(changedZone(zone)).toBe(true);
  expect(changedZone({...zone,rendered:zoneSignature(zone)})).toBe(false);
  expect(changedZone({...zone,brief:"new",rendered:zoneSignature(zone)})).toBe(true);
  expect(blueprintIssues({...emptyBlueprint(map.image_path!),zones:[{...zone,kind:"settlement",loreId:lid}]},[],[entry],map,10)).toHaveLength(1);
 });
});

it("groups duplicate review text without losing individual polygons or prompt instructions",()=>{
 const other={...zone,id:lid,geometry:shapeRing("rectangle",[.65,.2],[.8,.6])};
 const different={...zone,id:"c2ded97e-ae08-44e5-8e17-e1d427040002",density:75};
 const zones=[zone,other,different,{...zone,locked:true}];
 const groups=summarizeRenderZones(zones);
 expect(groups).toHaveLength(2);
 expect(groups[0]).toMatchObject({count:2,density:80,brief:"Ancient trees"});
 expect(groups[1]).toMatchObject({count:1,density:75});
 expect(zoneGuideRings(zones)).toHaveLength(3);
 const prompt=blueprintPrompt("",zones,"region",80);
 expect(prompt).toContain("Z1 Trees / woodland at 20,20,60,60");
 expect(prompt).toContain("Z2 Trees / woodland at 65,20,80,60");
 expect(prompt).toContain("Z3 Trees / woodland");
});
