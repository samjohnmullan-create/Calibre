import {describe,it,expect} from "vitest";
import {globeBoundaryPaths} from "@/lib/ek/globe-boundaries";
import {initialGlobeView,projectOnGlobe} from "@/lib/ek/globe";
import type {Pt} from "@/lib/ek/geometry";
describe("globe boundary projection",()=>{
 it("uses the same projection for a fully visible ring",()=>{
   const ring:Pt[]=[[.4,.4],[.6,.4],[.6,.6],[.4,.6]];
   const paths=globeBoundaryPaths(ring,initialGlobeView);
   expect(paths).toHaveLength(1);
   const first=projectOnGlobe(ring[0],initialGlobeView);
   expect(paths[0][0]).toEqual([first.x,first.y]);
   expect(paths[0].at(-1)).toEqual(paths[0][0]);
 });
 it("does not draw far-side boundaries",()=>{
   const ring:Pt[]=[[.02,.3],[.15,.3],[.15,.7],[.02,.7]];
   expect(globeBoundaryPaths(ring,initialGlobeView)).toEqual([]);
 });
 it("clips visible sections at the horizon",()=>{
   const ring:Pt[]=[[.15,.35],[.35,.35],[.35,.65],[.15,.65]];
   const paths=globeBoundaryPaths(ring,initialGlobeView);
   expect(paths.length).toBeGreaterThan(0);
   for(const run of paths)for(const [x,y] of run)expect(Math.hypot(x,y)).toBeLessThanOrEqual(1.000001);
   expect(paths.flat().some(([x,y])=>Math.hypot(x,y)>.9999)).toBe(true);
 });
 it("rejects invalid coordinates",()=>expect(globeBoundaryPaths([[0,0],[1,1],[2,1]],initialGlobeView)).toEqual([]));
});
