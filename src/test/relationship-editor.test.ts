import {describe,it,expect} from "vitest";
import {relationshipInScope,relativeRelationshipChoices,relativeRelationshipDraft,equivalentRelationship,relationshipYears,relationshipTargetTypes} from "@/lib/ek/relationship-editor";

describe("shared lore relationship editor",()=>{
 it("keeps family links and other relationships in disjoint editing scopes",()=>{
  for(const type of ["parent_of","adoptive_parent_of","guardian_of","sibling_of","married_to","descended_from"]){
   expect(relationshipInScope(type,"family")).toBe(true);
   expect(relationshipInScope(type,"other")).toBe(false);
  }
  expect(relationshipInScope("member_of","other")).toBe(true);
  expect(relationshipInScope("custom_relation","other")).toBe(true);
 });
 it("creates the canonical parent-to-child record when choosing child of",()=>{
  const parent=relativeRelationshipChoices("family").find(c=>c.label==="child of")!;
  expect(relativeRelationshipDraft("child","parent",parent)).toEqual({source_id:"parent",target_id:"child",rel_type:"parent_of",valid_from:null,valid_to:null});
 });
 it("does not offer two identical choices for a symmetric relationship",()=>{
  expect(relativeRelationshipChoices("family").filter(c=>c.type==="married_to")).toHaveLength(1);
  expect(relativeRelationshipChoices("family").filter(c=>c.type==="parent_of")).toHaveLength(2);
 });
 it("detects a reversed symmetric relationship without collapsing directional links",()=>{
  const edge={source_id:"a",target_id:"b",rel_type:"married_to",valid_from:3};
  expect(equivalentRelationship([edge],{source_id:"b",target_id:"a",rel_type:"married_to"})).toBe(edge);
  expect(equivalentRelationship([{...edge,rel_type:"parent_of"}],{source_id:"b",target_id:"a",rel_type:"parent_of"})).toBeUndefined();
 });
 it("detects the same directional link even if a new date was entered",()=>{
  const edge={source_id:"a",target_id:"b",rel_type:"rules",valid_from:1};
  expect(equivalentRelationship([edge],{...edge,valid_from:10})).toBe(edge);
 });
 it("validates world-year intervals including negative years and blanks",()=>{
  expect(relationshipYears("-500","0")).toEqual({valid_from:-500,valid_to:0});
  expect(relationshipYears("","")).toEqual({valid_from:null,valid_to:null});
  for(const [from,to] of [["4","3"],["0.5",""],["NaN",""],["2147483648",""]]){
   expect(()=>relationshipYears(from,to)).toThrow();
  }
 });
 it("rejects self relationships in the shared editor",()=>{
  const choice=relativeRelationshipChoices("family")[0];
  expect(()=>relativeRelationshipDraft("a","a",choice)).toThrow();
 });
});

describe("capital relationship endpoints",()=>{
 it("allows only kingdoms and settlements in their correct direction",()=>{
  const out=relativeRelationshipChoices("other").find(c=>c.key==="capital_of:out")!;
  const incoming=relativeRelationshipChoices("other").find(c=>c.key==="capital_of:in")!;
  expect(relationshipTargetTypes(out,"settlement")).toEqual(["kingdom"]);
  expect(relationshipTargetTypes(incoming,"kingdom")).toEqual(["settlement"]);
  expect(relationshipTargetTypes(out,"character")).toEqual([]);
  expect(relationshipTargetTypes(incoming,"region")).toEqual([]);
  expect(relationshipTargetTypes(out,"settlement",["region"])).toEqual([]);
 });
 it("preserves typed geographic shortcuts without changing unrelated relationship options",()=>{
  const choice=relativeRelationshipChoices("all").find(c=>c.key==="located_within:out")!;
  expect(relationshipTargetTypes(choice,"region",["continent","world"])).toEqual(["continent","world"]);
  expect(relationshipTargetTypes(choice,"region")).toBeUndefined();
 });
});
