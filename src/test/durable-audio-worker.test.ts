import {describe,it,expect,vi} from "vitest";
import {executeDurableAudio,audioResultPath,type AudioWorkerDeps,type DurableAudioRef} from "../lib/ek/ai/durable-audio-worker.server";
const id=(n:number)=>"00000000-0000-4000-8000-"+String(n).padStart(12,"0");
const ref:DurableAudioRef={owner:id(1),projectId:id(2),chapterId:id(3),id:id(4),attempt:id(5)};
function fixture(){
 let claimed=false;const path=audioResultPath(ref),payload={model:"test",voice:"test",input:"Hello",response_format:"mp3"};
 const rpc=vi.fn(async(op:string,args:Record<string,unknown>):Promise<unknown>=>{
  if(op==="load")return {status:"ready",payload,path};
  if(op==="reserve"){if(claimed)return {status:"stale"};claimed=true;return {status:"reserved"};}
  if(op==="refunds"||op==="cleanup")return [];
  return true;
 });
 const worker:AudioWorkerDeps={rpc,mode:async()=>"lite",generate:vi.fn(async()=>({ok:true as const,audio:"SUQzAA==",mime:"audio/mpeg" as const})),write:vi.fn(async()=>{}),remove:vi.fn(async()=>{}),refund:vi.fn(async()=>true)};
 return {worker,rpc,path};
}
describe("durable audio worker",()=>{
 it("writes result before completion and never repeats a claimed paid attempt",async()=>{
  const {worker,rpc,path}=fixture();await Promise.all([executeDurableAudio(ref,worker),executeDurableAudio(ref,worker)]);
  expect(worker.generate).toHaveBeenCalledTimes(1);expect(worker.write).toHaveBeenCalledTimes(1);expect(worker.write).toHaveBeenCalledWith(path,expect.any(Blob));
  const complete=rpc.mock.calls.findIndex(c=>c[0]==="complete");expect(complete).toBeGreaterThan(-1);
  expect(vi.mocked(worker.write).mock.invocationCallOrder[0]).toBeLessThan(rpc.mock.invocationCallOrder[complete]!);
 });
 it("does not call provider when reservation response is ambiguous",async()=>{
  const {worker,rpc}=fixture();rpc.mockImplementation(async(op)=>{if(op==="load")return {status:"ready",payload:{model:"test",voice:"test",input:"Hi",response_format:"mp3"},path:audioResultPath(ref)};if(op==="reserve")throw Error("lost response");return [];});
  await executeDurableAudio(ref,worker);expect(worker.generate).not.toHaveBeenCalled();expect(rpc.mock.calls.some(c=>c[0]==="fail")).toBe(false);
 });
 it("rejects a result if chapter access changes after generation",async()=>{
  const {worker,rpc}=fixture();let loads=0;rpc.mockImplementation(async(op)=>{if(op==="load")return ++loads===1?{status:"ready",payload:{model:"test",input:"Hi",response_format:"mp3"},path:audioResultPath(ref)}:{status:"denied"};if(op==="reserve")return {status:"reserved"};return [];});
  await executeDurableAudio(ref,worker);expect(worker.write).not.toHaveBeenCalled();expect(rpc.mock.calls.some(c=>c[0]==="fail"&&c[1].claimed===true)).toBe(true);
 });
 it("reconciles recorded failed charges",async()=>{
  const {worker,rpc}=fixture();rpc.mockImplementation(async(op)=>op==="load"?{status:"stale"}:op==="refunds"?[{id:ref.id,ledger:id(6)}]:[]);
  await executeDurableAudio(ref,worker);expect(worker.refund).toHaveBeenCalledWith(id(6));expect(rpc.mock.calls.some(c=>c[0]==="settle")).toBe(true);
 });
});
