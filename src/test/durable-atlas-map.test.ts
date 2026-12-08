// @vitest-environment node
import {describe,it,expect,vi} from "vitest";
import {executeDurableAtlasMap,type AtlasMapRef,type AtlasMapWorker} from "@/lib/ek/ai/durable-atlas-map.server";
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
