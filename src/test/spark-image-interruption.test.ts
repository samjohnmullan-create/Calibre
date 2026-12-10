// @vitest-environment node
import {afterEach,it,expect,vi} from "vitest";
vi.mock("sonner",()=>({toast:{info:vi.fn()}}));
vi.mock("@/lib/ek/wake-lock",()=>({withWakeLock:(f:()=>Promise<unknown>)=>f()}));
import {streamImage,imageResponseError} from "@/lib/ek/ai/stream-image";
afterEach(()=>vi.unstubAllGlobals());
it.each(["/api/generate-artwork","/api/generate-banner","/api/generate-token","/api/generate-map","/api/generate-clothing","/api/generate-figure"])("does not replay an empty paid image stream: %s",async endpoint=>{const send=vi.fn(async()=>new Response("",{headers:{"Content-Type":"text/event-stream"}}));vi.stubGlobal("fetch",send);const final=vi.fn();await expect(streamImage(endpoint,{},final)).rejects.toThrow("No automatic retry");expect(send).toHaveBeenCalledTimes(1);expect(final).not.toHaveBeenCalled();});
it("gives a useful preflight message for upload-limit failures",async()=>{expect(await imageResponseError(new Response("limit",{status:413}))).toMatch(/upload limit/);});
