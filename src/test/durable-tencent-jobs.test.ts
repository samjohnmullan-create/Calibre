// @vitest-environment node
import { describe, expect, it, vi } from "vitest";
import { executeDurableTencentJob, prepareTencentRequest, restoreTencentReferences, type TencentWorkerDeps } from "@/lib/ek/ai/durable-tencent-jobs.server";

const ref={id:"job",userId:"owner",projectId:"world",entryId:"entry",createdAt:"2026-12-03T01:00:00Z"};
const inputPath="owner/job/attempt/request.json",resultPath="owner/job/attempt/result";
async function makeWorker(reservation="reserved"){
  const payload=await prepareTencentRequest({prompt:"fixture",size:"1536x1024",cloudResolution:"4K",tencent:{referenceMode:"identity",seed:123}},
    [{path:"world/image.jpg",label:"Face",kind:"style",image:new Blob([new Uint8Array([255,216,255,0])],{type:"image/jpeg"})}]);
  const rpc=vi.fn(async(operation:string)=>{
    if(operation==="load")return{status:"ready",inputPath,resultPath};
    if(operation==="reserve")return{status:reservation};
    if(operation==="complete")return true;
    if(operation==="refunds"||operation==="cleanup")return[];
    return null;
  });
  const generate=vi.fn(async()=>new Response(new Uint8Array([255,216,255,0]),{headers:{"Content-Type":"image/jpeg"}}));
  const worker={rpc,read:vi.fn(async()=>new Blob([JSON.stringify(payload)],{type:"application/json"})),write:vi.fn(async()=>{}),
    remove:vi.fn(async()=>{}),generate,refund:vi.fn(async()=>true)} satisfies TencentWorkerDeps;
  return {worker,payload};
}
describe("durable Tencent artwork",()=>{
  it("retains the exact reference bytes, roles and resolution",async()=>{
    const {payload}=await makeWorker();
    const [reference]=restoreTencentReferences(payload);
    expect(reference.kind).toBe("style");
    expect(reference.image.type).toBe("image/jpeg");
    expect([...new Uint8Array(await reference.image.arrayBuffer())]).toEqual([255,216,255,0]);
    expect(payload.cloudResolution).toBe("4K");
    expect(payload.tencent?.seed).toBe(123);
  });
  it("stores output before marking the queue ready",async()=>{
    const {worker,payload}=await makeWorker();
    await executeDurableTencentJob(ref,worker);
    expect(worker.generate).toHaveBeenCalledWith(payload);
    expect(worker.write).toHaveBeenCalledWith(resultPath,expect.any(Blob));
    expect(worker.rpc).toHaveBeenCalledWith("complete",{...ref,mime:"image/jpeg"});
    expect(worker.write.mock.invocationCallOrder[0]).toBeLessThan(worker.rpc.mock.invocationCallOrder[worker.rpc.mock.calls.findIndex(([op])=>op==="complete")]);
  });
  it("never calls the provider twice on duplicate delivery",async()=>{
    const {worker}=await makeWorker("stale");
    await executeDurableTencentJob(ref,worker);
    expect(worker.generate).not.toHaveBeenCalled();
    expect(worker.write).not.toHaveBeenCalled();
    expect(worker.rpc.mock.calls.some(([op])=>op==="fail")).toBe(false);
  });
  it("refuses to save a draft when access changed during generation",async()=>{
    const {worker}=await makeWorker();
    let loads=0;
    worker.rpc.mockImplementation(async op=>{
      if(op==="load")return ++loads===1?{status:"ready",inputPath,resultPath}:{status:"denied"};
      if(op==="reserve")return{status:"reserved"};
      if(op==="refunds"||op==="cleanup")return[];
      return null;
    });
    await executeDurableTencentJob(ref,worker);
    expect(worker.write).not.toHaveBeenCalled();
    expect(worker.rpc.mock.calls.some(([op])=>op==="fail")).toBe(true);
  });
});
