import { describe, expect, it } from "vitest";
import { addTerrainFeature, manualTerrainDraft, moveTerrainFeature, removeTerrainFeature, terrainDraftWarnings, terrainFeature, terrainSelections, updateTerrainFeature } from "@/lib/ek/terrain-edit";
import { heightAt } from "@/lib/ek/elevation";

describe("manual Atlas terrain drafts",()=>{
 const source="world/maps/map/v3.webp";
 it("creates a new draft bound to the current artwork without modifying saved elevation",()=>{
  const saved=manualTerrainDraft(null,"world/maps/map/v2.webp");
  const draft=manualTerrainDraft(saved,source);
  const result=addTerrainFeature(draft,"peak",[[.5,.5]]);
  expect(result.selection).toEqual({kind:"peak",index:0});
  expect(result.model.sourceImagePath).toBe(source);
  expect(result.model.peaks).toHaveLength(1);
  expect(saved.peaks).toHaveLength(0);
  expect(saved.sourceImagePath).not.toBe(source);
  expect(heightAt(result.model,.5,.5)).toBe(2500);
 });
 it("changes a named peak and its radius, then relocates it",()=>{
  const {model,selection}=addTerrainFeature(manualTerrainDraft(null,source),"peak",[[.5,.5]]);
  const edited=updateTerrainFeature(model,selection,{name:"Mount Ash",height:4100,width:.08});
  const moved=moveTerrainFeature(edited,selection,[.3,.4]);
  expect(moved.peaks[0]).toMatchObject({name:"Mount Ash",m:4100,r:.08,x:.3,y:.4});
  expect(heightAt(moved,.3,.4)).toBe(4100);
  expect(model.peaks[0].m).toBe(2500);
 });
 it("moves a whole range without changing its shape or silently clipping the edges",()=>{
  const {model,selection}=addTerrainFeature(manualTerrainDraft(null,source),"ridge",[[.1,.2],[.3,.4],[.5,.4]]);
  const moved=moveTerrainFeature(model,selection,[.2,.3]);
  expect(moved.ridges[0].pts[0]).toEqual([.2,.3]);
  expect(moved.ridges[0].pts[2][0]).toBeCloseTo(.6);
  expect(moved.ridges[0].pts[2][1]).toBeCloseTo(.5);
  expect(()=>moveTerrainFeature(model,selection,[.9,.9])).toThrow("valid");
  expect(model.ridges[0].pts[0]).toEqual([.1,.2]);
 });
 it("changes one plateau vertex while preserving the other vertices",()=>{
  const {model,selection}=addTerrainFeature(manualTerrainDraft(null,source),"plateau",[[.2,.2],[.4,.2],[.4,.4],[.2,.4]]);
  const moved=moveTerrainFeature(model,selection,[.5,.3],1);
  expect(moved.plateaus[0].pts).toEqual([[.2,.2],[.5,.3],[.4,.4],[.2,.4]]);
  expect(terrainFeature(moved,selection)?.height).toBe(800);
  expect(()=>moveTerrainFeature(model,selection,[.6,.6],99)).toThrow("vertex");
 });
 it("rejects invalid or degenerate shapes and unsupported feature values",()=>{
  const empty=manualTerrainDraft(null,source);
  expect(()=>addTerrainFeature(empty,"ridge",[[.2,.2]])).toThrow();
  expect(()=>addTerrainFeature(empty,"plateau",[[.1,.1],[.2,.2],[.3,.3]])).toThrow();
  expect(()=>addTerrainFeature(empty,"peak",[[2,.5]])).toThrow();
  const {model,selection}=addTerrainFeature(empty,"peak",[[.4,.5]]);
  expect(()=>updateTerrainFeature(model,selection,{height:10000})).toThrow("altitude");
  expect(()=>updateTerrainFeature(model,selection,{width:.001})).toThrow("width");
 });
 it("removes only the selected feature and preserves all other terrain",()=>{
  const peak=addTerrainFeature(manualTerrainDraft(null,source),"peak",[[.5,.5]]);
  const ridge=addTerrainFeature(peak.model,"ridge",[[.1,.2],[.2,.3]]);
  const next=removeTerrainFeature(ridge.model,peak.selection);
  expect(next.peaks).toEqual([]);
  expect(next.ridges).toEqual(ridge.model.ridges);
  expect(terrainSelections(next)).toEqual([{kind:"ridge",index:0}]);
 });
 it("warns about likely water overlaps without deleting authored features",()=>{
  const {model}=addTerrainFeature(manualTerrainDraft(null,source),"peak",[[.9,.5]]);
  const mask=Uint8Array.from({length:100},(_,i)=>Number(i%10<5));
  expect(terrainDraftWarnings(model,mask,10,10)[0]).toContain("peaks may overlap water");
  expect(model.peaks).toHaveLength(1);
  expect(terrainDraftWarnings(model,new Uint8Array(100),10,10)[0]).toContain("inconclusive");
 });
});
