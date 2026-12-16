// @vitest-environment node
import {describe,it,expect} from "vitest";
import {WORLD_MASK_GROUPS,WORLD_MASK_TYPES,worldMasks,readWorldMask,maskHit,maskOverlaps,worldMaskType,type WorldMask,type WorldMaskRow} from "@/lib/ek/atlas-world-masks";
import {semanticMaskSheet} from "@/lib/ek/ai/atlas-world-mask-guide.server";
import type {Pt} from "@/lib/ek/geometry";
const rect={x0:0,y0:0,x1:1,y1:1};
const geometry:Pt[]=[[.2,.2],[.8,.2],[.8,.8],[.2,.8]];
const mask=(type:WorldMask["meta"]["type"],id=type):WorldMask=>({id,geometry,meta:{version:1,type,mode:"area",width:.04,strength:100,feather:40},name:id,loreId:null,layerId:null,sort:0});
const row=(m:WorldMask):WorldMaskRow=>({id:m.id,geometry:m.geometry,kind:m.meta.mode==="area"?"area":"line",style:{atlas_world_mask:m.meta},label:m.name,lore_entry_id:null,layer_id:m.layerId,sort:m.sort});
describe("world terrain masks",()=>{
 it("has one unique palette entry for every terrain type",()=>{expect(WORLD_MASK_GROUPS).toHaveLength(6);expect(new Set(WORLD_MASK_TYPES.map(t=>t[3])).size).toBe(WORLD_MASK_TYPES.length);});
 it("keeps overlapping biome and fantasy regions independent in registered panels",()=>{
  const sheet=semanticMaskSheet([mask("forest"),mask("corruption")],rect,2000,1000);
  const w=sheet.width/2,h=sheet.height/3;
  const pixel=(group:number)=>{const i=((Math.floor(group/2)*h+Math.floor(h/2))*sheet.width+group%2*w+Math.floor(w/2))*4;return Array.from(sheet.rgba.slice(i,i+3)).map(v=>v.toString(16).padStart(2,"0")).join("");};
  expect(pixel(3)).toBe(worldMaskType("forest")![3].slice(1));expect(pixel(5)).toBe(worldMaskType("corruption")![3].slice(1));expect(pixel(0)).toBe("000000");
 });
 it("excludes secret, historical and hidden masks and rejects invalid data",()=>{
  const m=mask("reef");
  expect(readWorldMask({...row(m),is_secret:true})).toBeNull();
  expect(readWorldMask({...row(m),valid_from:10})).toBeNull();
  expect(worldMasks([{...row(m),layer_id:"hidden"}],[{id:"hidden",visible:false,category:"natural"}],1000,500)).toEqual([]);
  expect(readWorldMask({...row(m),geometry:[[NaN,.1],[.4,.5],[.5,.9]]})).toBeNull();
 });
 it("uses map units for stroke widths and crop overlap",()=>{
  const m={...mask("coastal-sand"),meta:{...mask("coastal-sand").meta,mode:"brush" as const,width:.1},geometry:[[.1,.5],[.8,.5]] as Pt[]};
  expect(maskHit(m,[.4,.54],2000,1000)).toBe(true);expect(maskHit(m,[.4,.56],2000,1000)).toBe(false);
  expect(maskOverlaps(m,{x0:.3,y0:.53,x1:.5,y1:.54},2000,1000)).toBe(true);
  expect(maskOverlaps(m,{x0:.3,y0:.6,x1:.5,y1:.8},2000,1000)).toBe(false);
 });
});
