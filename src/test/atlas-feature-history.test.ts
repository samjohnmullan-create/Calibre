import {describe,it,expect} from "vitest";
import {newHistoricalFeature,freezeHistoricalBoundary,featureHistoryVersions,assertFeatureHistoryPeriod} from "@/lib/ek/atlas-feature-history";
import {featureYearAllowed} from "@/lib/ek/atlas-integrity";
import type {Feature} from "@/lib/ek/api";
const area:Feature={id:"first",project_id:"project",map_id:"world",layer_id:"political",lore_entry_id:"kingdom",kind:"area",geometry:[[.2,.2],[.6,.2],[.6,.6],[.2,.6]],style:{fill:.2},label:null,note:null,valid_from:100,valid_to:200,sort:1,created_at:"old",updated_at:"old"};
describe("historical map feature versions",()=>{
 it("creates a separate era-specific editable copy without rewriting the original",()=>{
  const copy=newHistoricalFeature(area,[area],{valid_from:201,valid_to:null},"next","new");
  expect(copy.style.history_group).toBe(area.id);expect(copy.id).toBe("next");
  expect(copy.geometry).toEqual(area.geometry);expect(copy.geometry).not.toBe(area.geometry);expect(copy.lore_entry_id).toBe(area.lore_entry_id);
  expect(area.valid_to).toBe(200);expect(copy.valid_from).toBe(201);
  expect(featureHistoryVersions(copy,[area,copy])).toHaveLength(2);
  const lore=[{id:"kingdom",start_year:50,end_year:300}];
  expect(featureYearAllowed(area,lore,200,false)).toBe(true);expect(featureYearAllowed(copy,lore,200,false)).toBe(false);
  expect(featureYearAllowed(area,lore,201,false)).toBe(false);expect(featureYearAllowed(copy,lore,201,false)).toBe(true);
  expect(featureYearAllowed(copy,lore,301,false)).toBe(false);
 });
 it("rejects overlaps and date edits that would overwrite another era",()=>{
  expect(()=>newHistoricalFeature(area,[area],{valid_from:200,valid_to:210},"next","new")).toThrow(/overlaps/);
  const copy=newHistoricalFeature(area,[area],{valid_from:201,valid_to:220},"next","new");
  expect(()=>assertFeatureHistoryPeriod(area,[area,copy],{valid_from:100,valid_to:201})).toThrow(/overlap/);
  expect(()=>newHistoricalFeature(copy,[area,copy],{valid_from:150,valid_to:180},"third","new")).toThrow();
  expect(()=>newHistoricalFeature(area,[],{valid_from:201,valid_to:220},"next","new")).toThrow(/Refresh/);
 });
 it("requires a live shared boundary to be frozen before historical copying",()=>{
  const source:Feature={...area,id:"source",geometry:[[.1,.1],[.7,.1],[.7,.7],[.1,.7]]};
  const linked:Feature={...area,style:{...area.style,region_feature_id:source.id}};
  expect(()=>newHistoricalFeature(linked,[source,linked],{valid_from:201,valid_to:null},"next","new")).toThrow(/Freeze/);
  const frozen={...linked,...freezeHistoricalBoundary(linked,[source,linked])};
  expect(frozen.style.region_feature_id).toBeUndefined();expect(frozen.geometry).toEqual(source.geometry);
  const clone=newHistoricalFeature(frozen,[source,frozen],{valid_from:201,valid_to:null},"next","new");
  expect(clone.geometry).toEqual(source.geometry);expect(clone.style.region_feature_id).toBeUndefined();
  expect(linked.style.region_feature_id).toBe(source.id);
 });
});
