// @vitest-environment node
import { beforeEach, expect, it, vi } from "vitest";
import { reserveCoins } from "@/lib/ek/ai/coins.server";
const {rpc,from,maybeSingle,select,eq}=vi.hoisted(()=>{
 const rpc=vi.fn(),maybeSingle=vi.fn(),eq=vi.fn(()=>({maybeSingle})),select=vi.fn(()=>({eq})),from=vi.fn(()=>({select}));
 return {rpc,from,maybeSingle,select,eq};
});
vi.mock("@/integrations/supabase/client.server",()=>({supabaseAdmin:{rpc,from}}));
const user="authorized-account";
let tier=3, count=11;
beforeEach(()=>{
 vi.clearAllMocks(); tier=3;count=11;
 maybeSingle.mockResolvedValue({data:null,error:null});
 rpc.mockImplementation(async(name:string,args:{_limit?:number})=>({data:name==="user_tier"?tier:name==="check_rate_limit"?count<=(args._limit??0):"ledger",error:null}));
});
it.each(["map","map_hd"] as const)("lets a registered unlimited account continue Atlas %s rendering",async base=>{
 maybeSingle.mockResolvedValue({data:{user_id:user},error:null});
 expect(await reserveCoins(user,base,"thinking")).toBe("ledger");
 expect(from).toHaveBeenCalledWith("unlimited_coin_accounts");
 expect(eq).toHaveBeenCalledWith("user_id",user);
 expect(rpc).toHaveBeenCalledWith("check_rate_limit",{_user:user,_bucket:base,_limit:60,_window_seconds:3600});
 expect(rpc).toHaveBeenCalledWith("spend_coins",expect.objectContaining({_user:user}));
});
it("retains ordinary Guildhall and lower-tier ceilings",async()=>{
 expect(await reserveCoins(user,"map_hd","thinking")).toBe("limited");
 expect(rpc).toHaveBeenCalledWith("check_rate_limit",expect.objectContaining({_limit:10}));
 expect(rpc).not.toHaveBeenCalledWith("spend_coins",expect.anything());
 tier=1;count=6;
 expect(await reserveCoins(user,"map_hd","lite")).toBe("limited");
 expect(rpc).toHaveBeenCalledWith("check_rate_limit",expect.objectContaining({_limit:5}));
});
it("keeps the finite render protection and does not broaden other Spark limits",async()=>{
 maybeSingle.mockResolvedValue({data:{user_id:user},error:null});count=61;
 expect(await reserveCoins(user,"map_hd","thinking")).toBe("limited");
 expect(rpc).not.toHaveBeenCalledWith("spend_coins",expect.anything());
 from.mockClear();
 await reserveCoins(user,"image","thinking");
 expect(from).not.toHaveBeenCalled();
 expect(rpc).toHaveBeenCalledWith("check_rate_limit",expect.objectContaining({_bucket:"image",_limit:40}));
});
it("fails closed on missing or mismatched exemption data",async()=>{
 maybeSingle.mockResolvedValue({data:{user_id:"different-account"},error:null});
 expect(await reserveCoins(user,"map_hd","thinking")).toBe("limited");
 maybeSingle.mockResolvedValue({data:null,error:{message:"unavailable"}});
 expect(await reserveCoins(user,"map_hd","thinking")).toBe("limited");
});
