import {describe,expect,it} from "vitest";
import {featherZoneAlpha,zoneBlendPolygons} from "@/lib/ek/atlas-zone-blend";
import {zoneContextFrame,wholeAreaFrame} from "@/lib/ek/atlas-render-hierarchy";
import {blueprintPrompt,type RenderZone} from "@/lib/ek/atlas-render-blueprint";
import {bbox,type Pt} from "@/lib/ek/geometry";
const box=(x0:number,y0:number,x1:number,y1:number):Pt[]=>[[x0,y0],[x1,y0],[x1,y1],[x0,y1]];
const zone={id:"00000000-0000-4000-8000-000000000001",geometry:box(.4,.4,.6,.6),kind:"natural",brief:"Golden sandy dunes",density:100,feather:15,locked:false,promote:false} satisfies RenderZone;

describe("tight zone render",()=>{
 it("uses the tight crop, without the old context margin, and keeps the registered footprint",()=>{
  const prior=wholeAreaFrame(zone.geometry,2000,2000,.4)!;
  const frame=zoneContextFrame(zone.geometry,2000,2000)!;
  expect(frame.x0).toBeCloseTo(.4);expect(frame.y0).toBeCloseTo(.4);
  expect(frame.x1).toBeCloseTo(.6);expect(frame.y1).toBeCloseTo(.6);
  expect(frame.x0).toBeGreaterThan(prior.x0);expect(frame.x1).toBeLessThan(prior.x1);
  expect(zone.geometry).toEqual(box(.4,.4,.6,.6));
 });
 it("keeps the complete selection at the edge and preserves a supported aspect",()=>{
  const ring=box(0,.2,.15,.45),b=bbox(ring),f=zoneContextFrame(ring,4000,2000)!;
  expect(f.x0).toBe(0);expect(f.y0).toBeLessThanOrEqual(b.y0);expect(f.x1).toBeGreaterThanOrEqual(b.x1);expect(f.y1).toBeGreaterThanOrEqual(b.y1);
  expect([1,1.5,2/3].some(a=>Math.abs(a-(f.x1-f.x0)*2/(f.y1-f.y0))<1e-6)).toBe(true);
  expect(zoneContextFrame([],4000,2000)).toBeNull();
 });
 it("enhances the supplied crop and adds the requested terrain without reconstructing a wider area",()=>{
  const prompt=blueprintPrompt("",[zone],"region",50,[],1,true);
  expect(prompt).toContain("Enhance the supplied crop only");
  expect(prompt).toContain("Add or replace the requested features");
  expect(prompt).toContain("Feather the new material inward");
  expect(prompt).toContain("Golden sandy dunes");
  expect(prompt).not.toContain("buffer of surrounding map artwork");
  expect(blueprintPrompt("",[zone],"region",50,[],1)).not.toContain("Enhance the supplied crop only");
 });
 it("feathers only inward, keeps the interior fully visible, and retains an intentional hard edge",()=>{
  const w=15,h=15,mask=new Uint8ClampedArray(w*h);
  for(let y=1;y<h-1;y++)for(let x=1;x<w-1;x++)mask[y*w+x]=255;
  const a=featherZoneAlpha(mask.slice(),w,h,4),row=7*w;
  expect(a[row]).toBe(0);
  expect(a[row+1]).toBeGreaterThan(0);expect(a[row+1]).toBeLessThan(a[row+2]);
  expect(a[row+2]).toBeLessThan(a[row+3]);expect(a[row+5]).toBe(255);
  expect(a[row+7]).toBe(255);expect(a[row+13]).toBe(a[row+1]);
  expect(featherZoneAlpha(mask.slice(),w,h,0)).toEqual(mask);
 });
 it("leaves a hole unchanged and feathers the inner boundary as well",()=>{
  const w=19,mask=new Uint8ClampedArray(w*w).fill(255);
  for(let y=8;y<=10;y++)for(let x=8;x<=10;x++)mask[y*w+x]=0;
  const a=featherZoneAlpha(mask,w,w,3);
  expect(a[9*w+9]).toBe(0);expect(a[9*w+7]).toBeLessThan(a[9*w+5]);
  expect(a[9*w+4]).toBe(255);
 });
 it("unions touching paint fragments before feathering while retaining holes and disjoint zones",()=>{
  const pieces=[box(.1,.1,.9,.3),box(.1,.7,.9,.9),box(.1,.3,.3,.7),box(.7,.3,.9,.7)];
  const rings=zoneBlendPolygons(pieces.map(geometry=>({geometry,feather:15})));
  expect(rings).toHaveLength(1);expect(rings[0].rings).toHaveLength(2);
  const separate=zoneBlendPolygons([{geometry:box(.1,.1,.2,.2),feather:15},{geometry:box(.8,.8,.9,.9),feather:15}]);
  expect(separate).toHaveLength(2);
  expect(zoneBlendPolygons([{geometry:box(.1,.1,.4,.4),feather:0},{geometry:box(.4,.1,.8,.4),feather:25}]).map(p=>p.feather)).toEqual([0,25]);
 });
});
