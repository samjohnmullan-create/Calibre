// @vitest-environment node
import {describe,it,expect} from "vitest";
import {makeNamedImageGuide,namedImageFrame,traceNamedImageRegions,NAMED_IMAGE_COLORS,namedImageBatchLimit} from "@/lib/ek/atlas-named-image-regions";
import {regionBoundaryWithin} from "@/lib/ek/atlas-region-vectors";
import {bbox,type Pt} from "@/lib/ek/geometry";
const rect=(x:number,y:number,w:number,h:number):Pt[]=>[[x,y],[x+w,y],[x+w,y+h],[x,y+h]];
const parent=rect(.35,.2,.3,.5),other=rect(.02,.1,.15,.25);
const rgb=(s:string)=>[1,3,5].map(i=>parseInt(s.slice(i,i+2),16));
describe("Atlas named image overlays",()=>{
 it("zooms to the parent without changing map proportions",()=>{
  const f=namedImageFrame([parent],false);
  expect(f.x1-f.x0).toBeCloseTo(f.y1-f.y0);
  expect(f.x0).toBeLessThan(.35);expect(f.x1).toBeGreaterThan(.65);
  expect(namedImageFrame([],true)).toEqual({x0:0,y0:0,x1:1,y1:1});
  expect(()=>namedImageFrame([],false)).toThrow(/parent/);
 });
 it("traces two curved categorical areas to their named parent, not another continent",()=>{
  const g=makeNamedImageGuide([parent,other],[parent],[],false,256,128),p=g.rgba.slice();
  for(let y=0;y<g.height;y++)for(let x=0;x<g.width;x++){const i=y*g.width+x;if(g.eligible[i])p.set([...rgb(NAMED_IMAGE_COLORS[x<g.width/2+Math.sin(y/11)*13?0:1]),255],4*i);}
  const a=traceNamedImageRegions(p,g,2);
  expect(a.every(Boolean)).toBe(true);
  expect(a.every(v=>v&&regionBoundaryWithin(v.geometry,parent))).toBe(true);
  expect(a[0]!.geometry.length).toBeGreaterThan(4);
  expect(a[0]!.coverage).toBeGreaterThan(.9);
  expect(bbox(a[0]!.geometry).x0).toBeGreaterThan(.17);
 });
 it("rejects off-parent colour and significant holes rather than inventing shapes",()=>{
  const g=makeNamedImageGuide([parent,other],[parent],[],false,256,128),p=g.rgba.slice();
  for(let i=0;i<g.eligible.length;i++)if(!g.eligible[i])p.set([...rgb(NAMED_IMAGE_COLORS[0]),255],i*4);
  expect(traceNamedImageRegions(p,g,1)).toEqual([null]);
  const hole=g.rgba.slice();
  for(let y=0;y<g.height;y++)for(let x=0;x<g.width;x++){const i=y*g.width+x;if(g.eligible[i]&&!(x>95&&x<161&&y>35&&y<93))hole.set([...rgb(NAMED_IMAGE_COLORS[0]),255],4*i);}
  expect(traceNamedImageRegions(hole,g,1)).toEqual([null]);
 });
 it("does not paint existing exclusive areas and plans overlapping features singly",()=>{
  const g=makeNamedImageGuide([parent],[parent],[rect(.35,.2,.1,.5)],false,256,128);
  expect(g.eligible.reduce((a,b)=>a+b,0)).toBeLessThan(makeNamedImageGuide([parent],[parent],[],false,256,128).eligible.reduce((a,b)=>a+b,0));
  expect(namedImageBatchLimit("region")).toBe(6);expect(namedImageBatchLimit("state")).toBe(6);expect(namedImageBatchLimit("political")).toBe(1);expect(namedImageBatchLimit("ocean")).toBe(6);
 });
});
