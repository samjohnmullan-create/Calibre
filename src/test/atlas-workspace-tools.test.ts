import {describe,it,expect} from "vitest";
import {planningSeason,seasonalRoutingGrid,missingAcceptedOutlines} from "@/lib/ek/atlas-workspace-tools";
import {seasonalClimate} from "@/lib/ek/atlas-seasonal-climate";
import type {PlanningGrid} from "@/lib/ek/geography-planning";
import type {Pt} from "@/lib/ek/geometry";
const grid:PlanningGrid={width:2,height:2,world:false,spanKm:400,latitudes:{north:65,south:45,wind:"auto"},land:new Uint8Array([1,1,0,1]),heightM:new Float32Array([100,200,0,400]),temperature:new Float32Array([1,2,0,3]),rain:new Float32Array([1000,1200,0,800])};
describe("Atlas unified physical tools",()=>{
 it("does not substitute an Earth season if axial tilt or scale is unavailable",()=>{expect(planningSeason(grid,undefined,9,true)).toBeNull();expect(planningSeason(grid,{version:1,axialTilt:30},9,false)).toBeNull();expect(planningSeason(grid,{version:1,axialTilt:30},null,true)).toBeNull();});
 it("uses exactly the same orbital field as other Atlas consumers",()=>{const s=planningSeason(grid,{version:1,axialTilt:30},9,true)!;expect(s).toEqual(seasonalClimate(grid,9,30));const routed=seasonalRoutingGrid(grid,s);expect(routed.temperature).toBe(s.temperature);expect(routed.rain[0]).toBeCloseTo(s.precipitation[0]*12,2);expect(grid.temperature[0]).toBe(1);expect(seasonalRoutingGrid(grid,null)).toBe(grid);});
 it("restores only missing saved coastlines, without editing the accepted rings",()=>{const a:Pt[]=[[.1,.1],[.3,.1],[.3,.3],[.1,.3]],b:Pt[]=[[.6,.6],[.8,.6],[.8,.8],[.6,.8]];const out=missingAcceptedOutlines([a,b],[a]);expect(out).toEqual([b]);expect(out[0]).not.toBe(b);});
});
