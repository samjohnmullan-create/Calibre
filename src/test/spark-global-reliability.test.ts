// @vitest-environment node
import {afterEach,beforeEach,describe,expect,it,vi} from "vitest";
import {runChargedSteps} from "@/lib/ek/ai/coins.server";
import {streamImage} from "@/lib/ek/ai/stream-image";
const png="iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9Wl6T7sAAAAASUVORK5CYII=";
afterEach(()=>vi.unstubAllGlobals());
describe("shared Spark payment lifecycle",()=>{
 it("refunds prior reservations if a later reservation throws",async()=>{
  const reserve=vi.fn().mockResolvedValueOnce("ledger-one").mockRejectedValueOnce(Error("RPC unavailable")),refund=vi.fn(async()=>true),run=vi.fn(async()=>({ok:true}));
  await expect(runChargedSteps(["import","import"],reserve,refund,run)).rejects.toThrow("RPC unavailable");
  expect(refund).toHaveBeenCalledExactlyOnceWith("ledger-one");expect(run).not.toHaveBeenCalled();
 });
 it("refunds all reserved steps on a provider refusal",async()=>{
  const reserve=vi.fn().mockResolvedValueOnce("one").mockResolvedValueOnce("two"),refund=vi.fn(async()=>true);
  const r=await runChargedSteps(["write","map"],reserve,refund,async()=>({ok:false,error:"Provider declined"}));
  expect(r).toEqual({ok:false,error:"Provider declined"});expect(refund.mock.calls).toEqual([["one"],["two"]]);
 });
 it("reports an unconfirmed refund and still attempts every known refund",async()=>{
  const reserve=vi.fn().mockResolvedValueOnce("one").mockResolvedValueOnce("two"),refund=vi.fn().mockRejectedValueOnce(Error("Unavailable")).mockResolvedValueOnce(true);
  const r=await runChargedSteps(["write","map"],reserve,refund,async()=>({ok:false,error:"Provider declined"}));
  expect(r).toMatchObject({ok:false,error:expect.stringContaining("could not confirm"),coins:true});
  expect(refund.mock.calls).toEqual([["one"],["two"]]);
 });
 it("does not charge twice or refund a successful result",async()=>{
  const reserve=vi.fn(async()=>"one"),refund=vi.fn(async()=>true),run=vi.fn(async()=>({ok:true,answer:"draft"}));
  expect(await runChargedSteps(["text"],reserve,refund,run)).toEqual({ok:true,answer:"draft"});
  expect(reserve).toHaveBeenCalledTimes(1);expect(run).toHaveBeenCalledTimes(1);expect(refund).not.toHaveBeenCalled();
 });
});
describe("shared Spark image transport",()=>{
 it("never issues another paid POST after an empty stream",async()=>{
  const send=vi.fn(async()=>new Response("",{headers:{"Content-Type":"text/event-stream"}}));
  vi.stubGlobal("fetch",send);const frame=vi.fn();
  await expect(streamImage("/api/generate-banner",{brief:"Heraldry"},frame)).rejects.toThrow("No automatic retry");
  expect(send).toHaveBeenCalledTimes(1);expect(frame).not.toHaveBeenCalled();
 });
 it("uses the original complete JSON response without generating again",async()=>{
  const send=vi.fn(async()=>Response.json({data:[{b64_json:png}]}));vi.stubGlobal("fetch",send);
  const frame=vi.fn();await streamImage("/api/generate-artwork",{},frame);
  expect(frame).toHaveBeenCalledExactlyOnceWith("data:image/png;base64,"+png,true);expect(send).toHaveBeenCalledTimes(1);
 });
 it("reports incomplete image streams without replay",async()=>{
  const send=vi.fn(async()=>new Response("event: image_generation.partial_image\ndata: "+JSON.stringify({b64_json:png})+"\n\n",{headers:{"Content-Type":"text/event-stream"}}));
  vi.stubGlobal("fetch",send);const frame=vi.fn();
  await expect(streamImage("/api/generate-token",{},frame)).rejects.toThrow("without a completed event");
  expect(send).toHaveBeenCalledTimes(1);expect(frame).toHaveBeenCalledExactlyOnceWith("data:image/png;base64,"+png,false);
 });
});
