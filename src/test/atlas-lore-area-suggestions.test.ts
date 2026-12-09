// @vitest-environment node
import {describe,it,expect} from "vitest";
import {filterAreaSuggestions,numberedAreaReference,eligibleLoreAreas} from "@/lib/ek/atlas-lore-area-suggestions";
import type {LoreAnchor,BindableLore} from "@/lib/ek/atlas-lore-bindings";
import type {GuidedDraft} from "@/lib/ek/atlas-guided-draft";
import type {WorldPlan} from "@/lib/ek/world-plan";
const ring:[[number,number],[number,number],[number,number],[number,number]]=[[.1,.1],[.8,.1],[.8,.8],[.1,.8]];
const anchors:LoreAnchor[]=[{index:3,label:"North",geometry:ring}];
describe("area suggestions",()=>{
 it("filters fabricated or duplicate anchors",()=>{
  expect(filterAreaSuggestions({suggestions:[{anchor:3,reason:"Fits"},{anchor:9,reason:"Invented"},{anchor:3,reason:"Duplicate"}]},anchors)).toEqual([{anchor:3,reason:"Fits"}]);
 });
 it("draws numbered references without mutating physical geography",()=>{
  const base=new Uint8ClampedArray(64*32*4).fill(255),marked=numberedAreaReference(base,64,32,anchors);
  expect(marked.rgba).not.toEqual(base);expect(base.every(v=>v===255)).toBe(true);
  expect(marked.legend[0]).toMatchObject({anchor:3,mapNumber:4,label:"North",bounds:[.1,.1,.8,.8]});
 });
 it("filters political areas already held during the requested dates",()=>{
  const realm="00000000-0000-4000-8000-000000000001",first="00000000-0000-4000-8000-000000000002",second="00000000-0000-4000-8000-000000000003";
  const entry=(id:string):BindableLore=>({id,name:id,type:"kingdom",realm_id:realm,is_secret:false,properties:[],start_year:null,end_year:null});
  const draft={physical:{landmasses:[ring],lakes:[]} as WorldPlan,approved:["elevation","hydrology","climate","biomes"],regionsApproved:true,regions:[{geometry:ring,label:"Area",note:""}],loreBindings:{realmId:realm,approved:false,items:[{id:"00000000-0000-4000-8000-000000000004",entryId:first,kind:"political",anchor:0,from:10,to:20}]},planning:null} as GuidedDraft;
  expect(eligibleLoreAreas(draft,second,"political",15,18,[entry(first),entry(second)])).toHaveLength(0);
  expect(eligibleLoreAreas(draft,second,"political",21,30,[entry(first),entry(second)])).toHaveLength(1);
 });
});
