// @vitest-environment node
import {afterEach,describe,expect,it,vi} from "vitest";
import server from "@/lib/mcp";
import {requirePaidApproval,generationRequest,imageDraft,sparkStudioTools} from "@/lib/mcp/tools/spark-studio";
afterEach(()=>vi.unstubAllEnvs());
describe("Calibre MCP Spark",()=>{
  it("registers all ten tools",()=>{expect(sparkStudioTools).toHaveLength(10);for(const tool of sparkStudioTools)expect(server.tools.some(t=>t.name===tool.name)).toBe(true);});
  it("fails closed without paid configuration or one-generation approval",()=>{vi.stubEnv("CALIBRE_MCP_PAID_GENERATION","false");expect(()=>requirePaidApproval("one_generation")).toThrow("disabled");vi.stubEnv("CALIBRE_MCP_PAID_GENERATION","true");expect(()=>requirePaidApproval(false)).toThrow("approval");expect(()=>requirePaidApproval("one_generation")).not.toThrow();});
  it("makes a synthetic authenticated request without fetching",async()=>{const req=generationRequest("generate-artwork","test",{brief:"Castle"});expect(req.headers.get("Authorization")).toBe("Bearer test");expect(await req.json()).toEqual({brief:"Castle"});});
  it("returns only queue metadata",async()=>{const result=await imageDraft(Response.json({id:"job",status:"queued",imageUrl:"secret"},{status:202}));expect(JSON.stringify(result)).not.toContain("secret");expect(JSON.stringify(result)).toContain("queued");});
  it("returns a verified image draft without saving",async()=>{const b64="iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9Wl6T7sAAAAASUVORK5CYII=";const res=await imageDraft(new Response("event: image_generation.completed\ndata: "+JSON.stringify({type:"image_generation.completed",b64_json:b64})+"\n\n"));expect(res.content[1]).toMatchObject({type:"image",mimeType:"image/png"});expect(res.content[0]).toMatchObject({type:"text",text:expect.stringContaining('"saved":false')});});
  it("rejects incomplete or unsuccessful paid responses without replay",async()=>{await expect(imageDraft(new Response("bad",{status:502}))).rejects.toThrow("502");await expect(imageDraft(new Response("event: image_generation.partial_image\ndata: {}\n\n"))).rejects.toThrow("completed image");});
});
