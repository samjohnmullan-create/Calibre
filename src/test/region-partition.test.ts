import {describe,it,expect} from "vitest";
import {extendNaturalBoundary,splitAlongPolyline,watershedFragmentation} from "@/lib/ek/region-partition";
import {polygonArea} from "@/lib/ek/landmass";
import {pointInPolygon,type Pt} from "@/lib/ek/geometry";
const ring:Pt[]=[[.2,.2],[.8,.2],[.8,.8],[.2,.8]];
describe("natural region partition",()=>{
 it("conserves area and retains the same interior river vertices in both children",()=>{
  const curve:Pt[]=[[.5,.1],[.42,.35],[.58,.6],[.5,.9]];
  const parts=splitAlongPolyline(ring,extendNaturalBoundary(curve))!;
  expect(parts).toHaveLength(2);
  expect(parts.reduce((n,p)=>n+polygonArea(p),0)).toBeCloseTo(polygonArea(ring),8);
  expect(parts.every(p=>p.some(v=>v[0]===.42&&v[1]===.35)&&p.some(v=>v[0]===.58&&v[1]===.6))).toBe(true);
  for(const x of [.25,.35,.65,.75])for(const y of [.25,.45,.65,.75])expect(parts.filter(p=>pointInPolygon([x,y],p))).toHaveLength(1);
 });
 it("rejects a path that crosses a concave coastline repeatedly or runs along an edge",()=>{
  const concave:Pt[]=[[.1,.1],[.9,.1],[.9,.9],[.7,.9],[.7,.3],[.3,.3],[.3,.9],[.1,.9]];
  expect(splitAlongPolyline(concave,[[0,.6],[1,.6]])).toBeNull();
  expect(splitAlongPolyline(ring,[[0,.2],[1,.2]])).toBeNull();
 });
 it("penalizes cuts that fragment substantial sampled drainage basins",()=>{
  const samples=[{point:[.3,.3] as Pt,basin:1},{point:[.35,.4] as Pt,basin:1},{point:[.4,.5] as Pt,basin:1},{point:[.6,.3] as Pt,basin:2},{point:[.65,.4] as Pt,basin:2},{point:[.7,.5] as Pt,basin:2}];
  const vertical:Pt[]=[[.2,.2],[.5,.2],[.5,.8],[.2,.8]],horizontal:Pt[]=[[.2,.2],[.8,.2],[.8,.45],[.2,.45]];
  expect(watershedFragmentation(samples,vertical)).toBe(0);
  expect(watershedFragmentation(samples,horizontal)).toBeGreaterThan(0);
 });
});
