import {describe,it,expect,vi} from "vitest";
import {runChargedSteps} from "@/lib/ek/spark-charge";
describe("foreground Spark charge safety",()=>{
 it("refunds earlier known charges if a later reservation throws and never invokes generation",async()=>{
  const reserve=vi.fn().mockResolvedValueOnce("ledger-a").mockRejectedValueOnce(Error("reserve failed"));
  const refund=vi.fn().mockResolvedValue(true),run=vi.fn();
  await expect(runChargedSteps(["write","map"],"lite",run,{reserve,refund})).rejects.toThrow("reserve failed");
  expect(refund).toHaveBeenCalledExactlyOnceWith("ledger-a");expect(run).not.toHaveBeenCalled();
 });
 it("refunds previous charges if the balance or rate limit rejects another step",async()=>{
  for(const failure of [null,"limited"]){const reserve=vi.fn().mockResolvedValueOnce("ledger-a").mockResolvedValueOnce(failure),refund=vi.fn(),run=vi.fn();expect(await runChargedSteps(["text","text"],"thinking",run,{reserve,refund})).toMatchObject({ok:false,coins:true});expect(refund).toHaveBeenCalledExactlyOnceWith("ledger-a");expect(run).not.toHaveBeenCalled();}
 });
 it("attempts all known refunds and preserves a provider exception",async()=>{
  const reserve=vi.fn().mockResolvedValueOnce("a").mockResolvedValueOnce("b"),refund=vi.fn().mockRejectedValueOnce(Error("refund error")).mockResolvedValueOnce(true),onRefundError=vi.fn();
  await expect(runChargedSteps(["text","text"],"lite",async()=>{throw Error("provider error");},{reserve,refund,onRefundError})).rejects.toThrow("provider error");
  expect(refund).toHaveBeenCalledTimes(2);expect(onRefundError).toHaveBeenCalledWith("a");
 });
 it("refunds explicit provider failures, retains successful reservations and uses the confirmed mode",async()=>{
  const reserve=vi.fn().mockResolvedValue("a"),refund=vi.fn(),run=vi.fn().mockResolvedValueOnce({ok:false,error:"invalid response"}).mockResolvedValueOnce({ok:true,result:"saved"});
  await runChargedSteps(["text"],"thinking",run,{reserve,refund});expect(refund).toHaveBeenCalledTimes(1);
  expect(await runChargedSteps(["text"],"thinking",run,{reserve,refund})).toEqual({ok:true,result:"saved"});expect(refund).toHaveBeenCalledTimes(1);expect(reserve).toHaveBeenCalledWith("text","thinking");expect(run).toHaveBeenCalledWith("thinking");
 });
});
