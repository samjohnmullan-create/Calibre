// @vitest-environment node
import { afterEach, describe, expect, it, vi } from "vitest";
import { handleFigureRequest } from "@/lib/ek/ai/figure-request.server";
import { imageResponseError } from "@/lib/ek/ai/stream-image";
const mocks = vi.hoisted(()=>({client:vi.fn()}));
vi.mock("@/lib/ek/ai/user-client.server",()=>({clientFromRequest:mocks.client}));
afterEach(()=>{vi.unstubAllEnvs();vi.resetAllMocks();});
describe("Figure API failure handling",()=>{
  const request=()=>new Request("https://calibreco.com.au/api/generate-figure",{method:"POST",body:"{}"});
  it("returns a configuration error rather than throwing",async()=>{
    vi.stubEnv("SUPABASE_URL","");vi.stubEnv("SUPABASE_PUBLISHABLE_KEY","");
    const res=await handleFigureRequest(request());
    expect(res.status).toBe(503);expect(await res.text()).toContain("authentication is not configured");expect(mocks.client).not.toHaveBeenCalled();
  });
  it("catches unexpected authentication failures without exposing secrets",async()=>{
    vi.stubEnv("SUPABASE_URL","https://example.invalid");vi.stubEnv("SUPABASE_PUBLISHABLE_KEY","test");
    mocks.client.mockRejectedValue(new Error("private details"));
    const res=await handleFigureRequest(request());
    expect(res.status).toBe(503);expect(await res.text()).toContain("(authentication)");expect(res.headers.get("Content-Type")).toContain("text/plain");
  });
  it("still rejects an unauthenticated request",async()=>{
    vi.stubEnv("SUPABASE_URL","https://example.invalid");vi.stubEnv("SUPABASE_PUBLISHABLE_KEY","test");
    mocks.client.mockResolvedValue(null);
    expect((await handleFigureRequest(request())).status).toBe(401);
  });
  it("hides HTML errors but keeps useful plain text",async()=>{
    expect(await imageResponseError(new Response("<!doctype html><html>private page</html>",{status:500,headers:{"Content-Type":"text/html"}}))).not.toContain("private page");
    expect(await imageResponseError(new Response("<html>broken</html>",{status:502}))).not.toContain("<html>");
    expect(await imageResponseError(new Response("OpenRouter is not configured for this app.",{status:503}))).toContain("OpenRouter");
  });
});
