// @vitest-environment node
import {describe,it,expect,vi} from "vitest";
import {executeDurableAtlasMap,executeDurableAtlasPlanning,type AtlasMapRef,type AtlasMapWorker} from "@/lib/ek/ai/durable-atlas-map.server";
import {atlasMapActivityItem} from "@/lib/ek/spark-activity";
const ref:AtlasMapRef={userId:"owner",projectId:"world",id:"job",createdAt:"2026-12-07T00:00:00Z"};
const input="owner/job/attempt/request.json",output="owner/job/attempt/result";
const prepared={version:1,prompt:"Keep geography",size:"2048x1024",aspectRatio:"2:1",resolution:"2K",guide:{mime:"image/png",data:"eA=="}};
function fixture(over:Record<string,unknown>={}){
 const calls:string[]=[];
 const worker:AtlasMapWorker={
  rpc:vi.fn(async(operation)=>{calls.push(operation);return Object.hasOwn(over,operation)?over[operation]:operation==="load"?{status:"ready",inputPath:input,resultPath:output}:operation==="reserve"?{status:"reserved"}:operation==="complete"?true:[];}),
  read:vi.fn(async()=>new Blob([JSON.stringify(prepared)])),
  write:vi.fn(async()=>{}),remove:vi.fn(async()=>{}),
  generate:vi.fn(async()=>new Response(new Uint8Array([1,2,3]),{headers:{"Content-Type":"image/png"}})),
  refund:vi.fn(async()=>true),
 };
 return {worker,calls};
}
describe("durable Atlas artwork",()=>{
 it("reserves once and stores a privately scoped result before completion",async()=>{
  const {worker,calls}=fixture();await executeDurableAtlasMap(ref,worker);
  expect(worker.generate).toHaveBeenCalledExactlyOnceWith(prepared);
  expect(worker.write).toHaveBeenCalledWith(output,expect.any(Blob));
  expect(calls.slice(0,4)).toEqual(["load","reserve","load","complete"]);
 });
 it("does not send a duplicate provider call after a stale claim",async()=>{
  const {worker}=fixture({reserve:{status:"stale"}});await executeDurableAtlasMap(ref,worker);
  expect(worker.generate).not.toHaveBeenCalled();expect(worker.write).not.toHaveBeenCalled();
 });
 it("records failed paid jobs and reconciles refunds",async()=>{
  const {worker}=fixture({refunds:[{id:"job",ledger:"ledger"}]});
  worker.generate=vi.fn(async()=>{throw Error("Provider interrupted")});
  await executeDurableAtlasMap(ref,worker);
  expect(worker.rpc).toHaveBeenCalledWith("fail",expect.objectContaining({id:"job"}));
  expect(worker.refund).toHaveBeenCalledWith("ledger");
  expect(worker.rpc).toHaveBeenCalledWith("settle",{userId:"owner",id:"job",ledger:"ledger"});
 });
 it("never reads another owner's private request",async()=>{
  const {worker}=fixture({load:{status:"ready",inputPath:"other/job/request",resultPath:output}});
  await executeDurableAtlasMap(ref,worker);
  expect(worker.read).not.toHaveBeenCalled();expect(worker.generate).not.toHaveBeenCalled();
 });
 it("maps job states into shared Spark Activity",()=>{
  expect(atlasMapActivityItem({id:"job",createdAt:ref.createdAt,status:"completed",name:"World map",error:null})).toMatchObject({kind:"map",group:"Ready",entryId:null,status:"Map ready"});
 });
});

describe("durable full-world planning",()=>{
 const meta={label:"World map",size:"2048x1024",styleRef:"builtin:parchment",brief:"",regionDensity:"moderate",focusEntryId:null,plan:{version:1}} as unknown as import("@/lib/ek/atlas-map-queue").AtlasMapQueueMeta;
 const loaded={status:"ready",inputPath:input,resultPath:output,fullWorld:true,phase:"planning",mode:"thinking"};
 it("claims planning once, persists its output and only then permits rendering",async()=>{
  const {worker,calls}=fixture({load:loaded,reserve_plan:{status:"reserved"},planned:true});
  const plan=vi.fn(async()=>meta);
  expect(await executeDurableAtlasPlanning(ref,worker,plan)).toBe(true);
  expect(plan).toHaveBeenCalledExactlyOnceWith(prepared,"thinking","world");
  expect(calls.slice(0,3)).toEqual(["load","reserve_plan","planned"]);
  expect(worker.rpc).toHaveBeenCalledWith("planned",{...ref,meta});
  expect(worker.generate).not.toHaveBeenCalled();
 });
 it("does not replay a paid planning claim or replan a completed stage",async()=>{
  const plan=vi.fn(async()=>meta);
  const stale=fixture({load:loaded,reserve_plan:{status:"stale"}});
  expect(await executeDurableAtlasPlanning(ref,stale.worker,plan)).toBe(false);
  const finished=fixture({load:{...loaded,phase:"rendering"}});
  expect(await executeDurableAtlasPlanning(ref,finished.worker,plan)).toBe(true);
  expect(plan).not.toHaveBeenCalled();
  expect(finished.calls).not.toContain("reserve_plan");
 });
 it("fails and reconciles a claimed planning job when the provider fails",async()=>{
  const {worker}=fixture({load:loaded,reserve_plan:{status:"reserved"},refunds:[{id:"job",ledger:"plan-ledger"}]});
  expect(await executeDurableAtlasPlanning(ref,worker,async()=>{throw Error("Interrupted");})).toBe(false);
  expect(worker.rpc).toHaveBeenCalledWith("fail",expect.objectContaining({id:"job"}));
  expect(worker.refund).toHaveBeenCalledWith("plan-ledger");
 });
 it("does not draw an unplanned full world",async()=>{
  const {worker}=fixture({load:loaded});await executeDurableAtlasMap(ref,worker);
  expect(worker.generate).not.toHaveBeenCalled();expect(worker.read).not.toHaveBeenCalled();
  expect(atlasMapActivityItem({id:"job",createdAt:ref.createdAt,status:"running",phase:"planning",name:"World map",error:null})).toMatchObject({group:"Active",status:"Planning geography"});
 });
});

it("preserves the specific safe planning failure instead of hiding it",async()=>{
 const {WorldPlanningFailure}=await import("@/lib/ek/ai/world-planning-failure.server");
 const loaded={status:"ready",inputPath:input,resultPath:output,fullWorld:true,phase:"planning",mode:"thinking"};
 const {worker}=fixture({load:loaded,reserve_plan:{status:"reserved"}});
 const message="Spark proposed overlapping landmasses. No artwork was requested.";
 expect(await executeDurableAtlasPlanning(ref,worker,async()=>{throw new WorldPlanningFailure("invalid-geography",message);})).toBe(false);
 expect(worker.rpc).toHaveBeenCalledWith("fail",{...ref,error:message});
 expect(worker.generate).not.toHaveBeenCalled();
});

describe("background GPT edits",()=>{
 const edit={mapId:"11111111-1111-4111-8111-111111111111",kind:"draw-land",fingerprint:"a".repeat(64),model:"openai/gpt-image-2.6-sunburst",quality:"balanced"};
 const request={version:3,prompt:prepared.prompt,size:"3840x1920",edit,refs:[{...prepared.guide,label:"Guide",path:"map-reference"},{...prepared.guide,label:"Mask",path:"drawing-stencil"}]};
 it("stores a valid completed area edit for later review",async()=>{
  const {worker}=fixture();
  worker.read=async()=>new Blob([JSON.stringify({...request,edit:{...edit,kind:"region"},size:"1024x1024"})]);
  const {encode}=await import("jpeg-js");
  const jpg=encode({width:1024,height:1024,data:Buffer.alloc(1024*1024*4)},70);
  worker.generate=async()=>new Response(new Uint8Array(jpg.data),{headers:{"Content-Type":"image/jpeg"}});
  await executeDurableAtlasMap(ref,worker);
  expect(worker.write).toHaveBeenCalledWith(output,expect.any(Blob));
  expect(worker.rpc).toHaveBeenCalledWith("complete",{...ref,mime:"image/jpeg"});
 });
 it("preserves quality and ordered references and rejects invalid paid output",async()=>{
  const {worker}=fixture();
  worker.read=async()=>new Blob([JSON.stringify(request)]);
  await executeDurableAtlasMap(ref,worker);
  expect(worker.generate).toHaveBeenCalledExactlyOnceWith(request);
  expect(worker.write).not.toHaveBeenCalled();
  expect(worker.rpc).toHaveBeenCalledWith("fail",expect.objectContaining({id:ref.id}));
 });
 it("does not charge again when another worker has claimed the edit",async()=>{
  const {worker}=fixture({reserve:{status:"stale"}});
  worker.read=async()=>new Blob([JSON.stringify(request)]);
  await executeDurableAtlasMap(ref,worker);
  expect(worker.generate).not.toHaveBeenCalled();
 });
});
