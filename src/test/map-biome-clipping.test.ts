import {describe,it,expect} from "vitest";
import {clipBiomeProposalToLand} from "@/lib/ek/map-biome-clipping";
import {polygonArea} from "@/lib/ek/landmass";
import type {Pt} from "@/lib/ek/geometry";
const rect=(a:number,b:number,c:number,d:number):Pt[]=>[[a,b],[c,b],[c,d],[a,d]];
describe("planned biome proposal clipping",()=>{
 it("clips a rectangular biome outline to the actual coastline",()=>{
  const zone=rect(.1,.1,.8,.8),coast:Pt[]=[[.2,.2],[.7,.2],[.45,.7]];
  const clipped=clipBiomeProposalToLand(zone,[coast]);
  expect(clipped).not.toBeNull();expect(polygonArea(clipped!)).toBeCloseTo(polygonArea(coast),8);
  expect(clipped!.length).toBe(3);
 });
 it("never joins islands across open ocean and skips wholly offshore zones",()=>{
  const zone=rect(.1,.1,.9,.9),large=rect(.2,.2,.5,.5),small=rect(.7,.7,.8,.8);
  expect(polygonArea(clipBiomeProposalToLand(zone,[small,large])!)).toBeCloseTo(.09,8);
  expect(clipBiomeProposalToLand(rect(.01,.01,.05,.05),[large])).toBeNull();
 });
});
