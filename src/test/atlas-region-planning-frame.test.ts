// @vitest-environment node
import {describe,it,expect} from "vitest";
import {namedRegionFrame,regionPromptPoint,regionPromptBounds,decodeNamedRegionPoints,NAMED_REGION_BATCH_LIMIT} from "@/lib/ek/atlas-region-planning-frame";
import {localNamedRegionProposalSchema} from "@/lib/ek/atlas-named-geography-schema";
import type {Pt} from "@/lib/ek/geometry";
const square=(x:number,y:number,w:number,h:number):Pt[]=>[[x,y],[x+w,y],[x+w,y+h],[x,y+h]];
const rings=[square(.05,.05,.12,.2),square(.4,.25,.3,.4),square(.8,.3,.1,.1)];
describe("named region planner frames",()=>{
 it("maps integer coordinates only into the approved parent, regardless of other continents",()=>{
  const frame=namedRegionFrame(rings,[1],false);
  expect(frame).toEqual({x0:.4,y0:.25,x1:.7,y1:.65});
  expect(regionPromptPoint([.4,.25],frame)).toEqual([0,0]);
  expect(regionPromptPoint([.7,.65],frame)).toEqual([1000,1000]);
  const p=decodeNamedRegionPoints([[500,500]],frame)[0];
  expect(p[0]).toBeCloseTo(.55);expect(p[1]).toBeCloseTo(.45);
  expect(regionPromptBounds(rings[1],frame)).toEqual({x0:0,y0:0,x1:1000,y1:1000});
 });
 it("keeps marine planning global and supports multi-outline parents",()=>{
  expect(namedRegionFrame(rings,[],true)).toEqual({x0:0,y0:0,x1:1,y1:1});
  expect(namedRegionFrame(rings,[0,2],false).x1).toBeCloseTo(.9);
  expect(()=>namedRegionFrame(rings,[],false)).toThrow(/not mapped/);
  expect(()=>namedRegionFrame(rings,[8],false)).toThrow(/not mapped/);
 });
 it("rejects malformed, out-of-frame, and oversized structured results",()=>{
  const area={region:0,geometry:[[0,0],[1000,0],[500,1000]],reason:"Review"};
  expect(localNamedRegionProposalSchema.safeParse({areas:[area]}).success).toBe(true);
  expect(localNamedRegionProposalSchema.safeParse({areas:[{...area,geometry:[[0,0],[1001,0],[500,1000]]}]}).success).toBe(false);
  expect(localNamedRegionProposalSchema.safeParse({areas:[{...area,geometry:[[0,0],[1,2,3],[500,1000]]}]}).success).toBe(false);
  expect(localNamedRegionProposalSchema.safeParse({areas:Array(NAMED_REGION_BATCH_LIMIT+1).fill(area)}).success).toBe(false);
 });
});
