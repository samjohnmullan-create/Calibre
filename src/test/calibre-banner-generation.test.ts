// @vitest-environment node
import {afterEach,beforeEach,describe,expect,it,vi} from "vitest";
import {handleBannerRequest} from "@/lib/ek/ai/banner-request.server";
const mock=vi.hoisted(()=>({access:vi.fn(),lookup:vi.fn(),refs:vi.fn(),reserve:vi.fn(),refund:vi.fn(),mode:vi.fn(),caller:vi.fn()}));
vi.mock("@/lib/ek/ai/user-client.server",()=>({clientFromRequest:mock.caller}));
vi.mock("@/lib/ek/ai/artwork-reference.server",()=>({loadArtworkReferences:mock.refs}));
vi.mock("@/lib/ek/ai/coins.server",()=>({reserveCoins:mock.reserve,refundCoins:mock.refund,sparkModeOf:mock.mode}));
const world="22222222-2222-4222-8222-222222222222",entry="33333333-3333-4333-8333-333333333333";
const png="iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9Wl6T7sAAAAASUVORK5CYII=";
const request=()=>new Request("https://calibreco.com.au/api/generate-banner",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({project_id:world,entry_id:entry,brief:"Moon crest"})});
beforeEach(()=>{
 vi.resetAllMocks();vi.stubEnv("OPENROUTER_API_KEY","test-key");vi.stubEnv("LOVABLE_API_KEY","");
 mock.access.mockResolvedValue({data:true,error:null});mock.lookup.mockResolvedValue({data:{name:"Moon Kingdom",type:"kingdom",summary:"A fictional kingdom",properties:[]},error:null});
 mock.caller.mockResolvedValue({userId:"owner",supabase:{rpc:mock.access,from:()=>{const q={select:()=>q,eq:()=>q,maybeSingle:mock.lookup};return q;}}});
 mock.refs.mockResolvedValue([]);mock.reserve.mockResolvedValue("ledger");mock.refund.mockResolvedValue(true);mock.mode.mockResolvedValue("lite");
});
afterEach(()=>{vi.unstubAllEnvs();vi.unstubAllGlobals();});
describe("Calibre banner generation",()=>{
 it.each(["lite","thinking"] as const)("uses the OpenRouter artwork pipeline and retains the %s billing mode",async(mode)=>{
  mock.mode.mockResolvedValue(mode);const send=vi.fn(async()=>Response.json({data:[{b64_json:png}]}));vi.stubGlobal("fetch",send);
  const r=await handleBannerRequest(request());
  expect(r.status).toBe(200);expect(r.headers.get("X-Image-Replay")).toBe("disabled");expect(await r.text()).toContain("image_generation.completed");
  expect(mock.access).toHaveBeenCalledWith("can_edit_project",{_project:world});
  expect(mock.reserve).toHaveBeenCalledExactlyOnceWith("owner","image",mode);expect(mock.refund).not.toHaveBeenCalled();
  expect(send).toHaveBeenCalledTimes(1);
  const [url,init]=send.mock.calls[0] as unknown as [string,RequestInit];
  expect(url).toBe("https://openrouter.ai/api/v1/images");expect(JSON.parse(String(init.body))).toMatchObject({model:mode==="lite"?"openai/gpt-image-2.6-flare":"openai/gpt-image-2.6-sunburst",aspect_ratio:"1:1",background:"opaque",quality:mode==="lite"?"medium":"high",n:1});
  expect(JSON.parse(String(init.body)).prompt).toContain("Moon Kingdom");
 });
 it("does not charge a viewer or missing provider",async()=>{
  mock.access.mockResolvedValueOnce({data:false,error:null});expect((await handleBannerRequest(request())).status).toBe(403);
  vi.stubEnv("OPENROUTER_API_KEY","");expect((await handleBannerRequest(request())).status).toBe(503);
  expect(mock.reserve).not.toHaveBeenCalled();expect(mock.refs).not.toHaveBeenCalled();
 });
 it("refunds a rejected upstream generation",async()=>{
  const send=vi.fn(async()=>new Response("Payment required",{status:402}));vi.stubGlobal("fetch",send);
  const r=await handleBannerRequest(request());expect(r.status).toBe(402);expect(mock.refund).toHaveBeenCalledExactlyOnceWith("ledger");expect(send).toHaveBeenCalledTimes(1);
 });
});
