// @vitest-environment node
import {describe,it,expect,vi} from "vitest";
import {expireAtlasGenerationRows} from "@/lib/ek/ai/durable-atlas-map.server";
import {atlasGenerationRemovalSchema} from "@/lib/ek/atlas-generation-history";
import {coastlineLoreScope,silhouetteLoreText,silhouetteSuggestionSchema} from "@/lib/ek/atlas-silhouette-lore";
import type {SupabaseClient} from "@supabase/supabase-js";
const scope={userId:"owner",projectId:"world"};
function db(){
 const q={update:vi.fn(),eq:vi.fn(),in:vi.fn(),is:vi.fn(),select:vi.fn(async()=>({data:[{id:"expired"}],error:null}))};
 for(const k of ["update","eq","in","is"] as const)q[k].mockReturnValue(q);
 return {q,client:{from:vi.fn(()=>q)} as unknown as SupabaseClient};
}
describe("Atlas generation deletion",()=>{
 it("only expires settled failed attempts in the caller's project on bulk clear",async()=>{
  const {q,client}=db();expect(await expireAtlasGenerationRows(client,scope,{kind:"failed"})).toEqual(["expired"]);
  expect(q.update).toHaveBeenCalledWith({status:"expired"});
  expect(q.eq).toHaveBeenCalledWith("user_id","owner");expect(q.eq).toHaveBeenCalledWith("project_id","world");
  expect(q.in).toHaveBeenCalledWith("status",["failed"]);expect(q.is).toHaveBeenCalledWith("ledger",null);expect(q.is).toHaveBeenCalledWith("planning_ledger",null);
 });
 it("single deletion can remove a completed preview but never a running job",async()=>{
  const {q,client}=db();const id="00000000-0000-4000-8000-000000000001";
  await expireAtlasGenerationRows(client,scope,atlasGenerationRemovalSchema.parse({kind:"one",id}));
  expect(q.in).toHaveBeenCalledWith("status",["failed","completed"]);expect(q.eq).toHaveBeenCalledWith("id",id);
  expect(atlasGenerationRemovalSchema.safeParse({kind:"all"}).success).toBe(false);
 });
});
describe("silhouette lore isolation",()=>{
 const entries=[{id:"w1",type:"world",realm_id:"r1",name:"First"},{id:"c1",type:"continent",realm_id:"r1",name:"Northern mainland",properties:[{key:"Coastline",value:"Broken bays"},{key:"Religion",value:"Unrelated ritual"}]},{id:"w2",type:"world",realm_id:"r2",name:"Other"},{id:"c2",type:"continent",realm_id:"r2",name:"Other mainland"},{id:"hidden",type:"continent",realm_id:"r1",name:"Secret",is_secret:true},{id:"k",type:"kingdom",realm_id:"r1",name:"Kingdom"}];
 it("only includes the selected world's non-secret geographic lore",()=>{
  const selected=coastlineLoreScope(entries,"w1");expect(selected.map(e=>e.id)).toEqual(["w1","c1"]);
  const prompt=silhouetteLoreText(selected);expect(prompt).toContain("Broken bays");expect(prompt).not.toContain("Unrelated ritual");expect(prompt).not.toContain("Other mainland");
  expect(coastlineLoreScope(entries,null)).toEqual([]);
 });
 it("requires explicit valid poles but excludes them from the continent count",()=>{
  const settings={count:1,balance:"balanced",poles:{north:"land",south:"land"},composition:"organic",islands:"sparse",reason:"test"};
  expect(silhouetteSuggestionSchema.safeParse(settings).success).toBe(true);
  expect(silhouetteSuggestionSchema.safeParse({...settings,poles:{north:"lore",south:"land"}}).success).toBe(false);
  expect(silhouetteSuggestionSchema.safeParse({...settings,count:0}).success).toBe(false);
 });
});
