// @vitest-environment node
import {describe,it,beforeEach,expect,vi} from "vitest";
const {rpc}=vi.hoisted(()=>({rpc:vi.fn()}));
vi.mock("@/integrations/supabase/client.server",()=>({supabaseAdmin:{rpc,from:()=>({select:()=>({eq:()=>({maybeSingle:async()=>({data:{theme:null}})})})})}}));
import {chargedMany} from "@/lib/ek/ai/coins.server";
describe("multi-action Spark reservation recovery",()=>{
 beforeEach(()=>{rpc.mockReset();});
 it("refunds an earlier reservation if a later rate check throws, without calling the provider",async()=>{let check=0;rpc.mockImplementation(async(name:string)=>name==="user_tier"?{data:0}:name==="check_rate_limit"?++check===2?{error:{message:"unavailable"}}:{data:true}:name==="spend_coins"?{data:"ledger-a"}:{data:true});const run=vi.fn();await expect(chargedMany("owner",["text","text"],run)).rejects.toThrow("Usage could not be checked");expect(run).not.toHaveBeenCalled();expect(rpc.mock.calls.filter(c=>c[0]==="refund_coins")).toEqual([["refund_coins",{_ledger:"ledger-a"}]]);});
 it("refunds every known reservation on invalid output without attempting provider replay",async()=>{let n=0;rpc.mockImplementation(async(name:string)=>name==="user_tier"?{data:0}:name==="spend_coins"?{data:"ledger-"+(++n)}:{data:true});const run=vi.fn(async()=>({ok:false,error:"invalid output"}));expect(await chargedMany("owner",["text","quick"],run)).toMatchObject({ok:false});expect(run).toHaveBeenCalledTimes(1);expect(rpc.mock.calls.filter(c=>c[0]==="refund_coins").map(c=>c[1]._ledger)).toEqual(["ledger-1","ledger-2"]);});
});
