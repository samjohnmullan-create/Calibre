// @vitest-environment node
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { handleMapArtworkRequest } from "@/lib/ek/ai/map-artwork-request.server";

const { access, reserve, refund, download, remove, identity } = vi.hoisted(() => ({
  access: vi.fn(),
  reserve: vi.fn(),
  refund: vi.fn(),
  download:vi.fn(),remove:vi.fn(),identity:{userId:"owner"},
}));
vi.mock("@/lib/ek/ai/user-client.server", () => ({
  clientFromRequest: async () => ({
    userId: identity.userId,
    supabase: {
      rpc: access,
      storage:{from:()=>({download,remove})},
      from: (table:string) => {
        const query = { select: () => query, eq: () => query, is:()=>query,like:()=>query,order:()=>query,range:async()=>({data:[],error:null}),
          maybeSingle: async () => ({ data: table==="maps"?{id:project,span_km:1000,parent_map_id:null,realm_id:null,width:1000,height:1000,scale:"region"}:{ name: "Tidefall", description: "A world of island kingdoms" } }) };
        return query;
      },
    },
  }),
}));
vi.mock("@/lib/ek/ai/coins.server", () => ({
  reserveCoins: reserve,
  refundCoins: refund,
  sparkModeOf: async () => "lite",
  userTier: async () => 3,
}));

const png = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9Wl6T7sAAAAASUVORK5CYII=";
const project = "00000000-0000-4000-8000-000000000001";
function request(kind: string, size: string, image?: File) {
  const body = new FormData();
  body.set("project_id", project);
  body.set("kind", kind);
  body.set("style_ref", "builtin:parchment");
  body.set("size", size);
  body.set("brief", "Two islands and a fishing village");
  body.set("population", "100");
  if (image) body.set("image", image);
  return new Request("https://calibreco.com.au/api/generate-map", { method: "POST", body });
}
const reference = () => new File([new Uint8Array(Buffer.from(png, "base64"))], "map.png", { type: "image/png" });

beforeEach(() => {
  vi.clearAllMocks();
  identity.userId="owner";
  remove.mockResolvedValue({error:null});
  vi.stubEnv("LOVABLE_API_KEY", "");
  vi.stubEnv("OPENROUTER_API_KEY", "test-key");
  access.mockResolvedValue({ data: true });
  reserve.mockResolvedValue("ledger");
  refund.mockResolvedValue(true);
});
afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); });

it.each([
  { kind: "world", size: "2048x1024", aspect: "2:1", resolution: "2K", billed: "map" },
  { kind: "sketch", size: "4096x2048", aspect: "2:1", resolution: "4K", billed: "map_hd" },
  { kind: "world", size: "1536x1024", aspect: "3:2", resolution: "1.5K", billed: "map" },
  { kind: "sketch", size: "3072x2048", aspect: "3:2", resolution: "4K", billed: "map_hd" },
  { kind: "region", size: "1024x1536", aspect: "2:3", resolution: "1.5K", billed: "map" },
  { kind: "settlement", size: "1024x1024", aspect: "1:1", resolution: "1.5K", billed: "map" },
])("generates a $kind map through OpenRouter with the expected size and references", async ({ kind, size, aspect, resolution, billed }) => {
  const provider = vi.fn().mockResolvedValue(Response.json({ data: [{ b64_json: png }] }));
  vi.stubGlobal("fetch", provider);
  const response = await handleMapArtworkRequest(request(kind, size, kind === "world" ? undefined : reference()));
  expect(response.status).toBe(200);
  expect(response.headers.get("X-Image-Replay")).toBe("disabled");
  expect(await response.text()).toContain("image_generation.completed");
  const [url, init] = provider.mock.calls[0];
  expect(url).toBe("https://openrouter.ai/api/v1/images");
  const payload = JSON.parse(init.body);
  expect(payload).toMatchObject({ model: "tencent/hy-image-v3.5-preview", aspect_ratio: aspect, resolution });
  if(kind==="region"||kind==="settlement")expect(payload.prompt).toContain("Enhance the supplied map crop");
  else expect(payload.prompt).toContain("Tidefall");
  expect(payload.prompt).not.toContain("VISUAL CONTINUITY");
  if (aspect === "2:1") {
    expect(payload.prompt).toContain("a single seamless 2:1 equirectangular color texture");
    expect(payload.prompt).toContain("the left and right edges meet at the same longitude");
    expect(payload.prompt).toContain("North Pole at the top edge, South Pole at the bottom edge");
    expect(payload.prompt).toContain("without baked clouds");
    expect(payload.prompt).toContain("Extend surface colour continuously to the image edges");
    expect(payload.prompt).toContain("Exclude double hemispheres, ovals, a figure-eight silhouette");
    expect(payload.prompt).toContain("paper grain belongs inside the surface texture only");
    expect(payload.prompt).not.toContain("#e8d8b4");
    expect(payload.prompt).not.toContain("soft vignette at the far edges only");
  } else {
    expect(payload.prompt).not.toContain("equirectangular");
  }
  if (kind === "world") expect(payload.input_references).toBeUndefined();
  else expect(payload.input_references).toEqual([{ type: "image_url", image_url: { url: "data:image/png;base64," + png } }]);
  expect(reserve).toHaveBeenCalledWith("owner", billed, "lite");
  expect(refund).not.toHaveBeenCalled();
});

it("rejects a viewer and an unreadable sketch before billing or contacting OpenRouter", async () => {
  const provider = vi.fn();
  vi.stubGlobal("fetch", provider);
  access.mockResolvedValueOnce({ data: false });
  expect((await handleMapArtworkRequest(request("world", "1536x1024"))).status).toBe(403);
  expect((await handleMapArtworkRequest(request("region", "4096x2048", reference()))).status).toBe(400);
  const invalid = new File(["invalid"], "sketch.png", { type: "image/png" });
  expect((await handleMapArtworkRequest(request("sketch", "1536x1024", invalid))).status).toBe(400);
  expect(reserve).not.toHaveBeenCalled();
  expect(provider).not.toHaveBeenCalled();
});

it("refunds map generation once when the image provider fails", async () => {
  const provider = vi.fn().mockResolvedValue(new Response("busy", { status: 429 }));
  vi.stubGlobal("fetch", provider);
  expect((await handleMapArtworkRequest(request("world", "1536x1024"))).status).toBe(429);
  expect(provider).toHaveBeenCalledTimes(1);
  expect(refund).toHaveBeenCalledExactlyOnceWith("ledger");
});


it("rebuilds physical geography from the current plan rather than forwarding a stale browser reference", async () => {
  const provider = vi.fn().mockResolvedValue(Response.json({ data: [{ b64_json: png }] }));
  vi.stubGlobal("fetch", provider);
  const { makeWorldPlan } = await import("@/lib/ek/world-plan");
  const plan=makeWorldPlan({lowlandM:80,peaks:[],ridges:[],plateaus:[],rivers:[],lakes:[],biomes:[],notes:"",landmasses:[[{x:.2,y:.2},{x:.8,y:.2},{x:.8,y:.8},{x:.2,y:.8}]]},{north:90,south:-90},40000);
  const body=await request("world","2048x1024").formData();
  body.set("world_plan",JSON.stringify(plan));
  const makeRequest=()=>new Request("https://calibreco.com.au/api/generate-map",{method:"POST",body});
  // A malicious, stale or unrelated browser guide cannot replace the current plan.
  body.set("geography_reference",reference());
  const response=await handleMapArtworkRequest(makeRequest());
  expect(response.status).toBe(200);
  await response.text();
  const payload=JSON.parse(provider.mock.calls[0][1].body);
  const {atlasGeographyPng}=await import("@/lib/ek/ai/atlas-geography-png.server");
  const expected=atlasGeographyPng(plan,2,true).toString("base64");
  expect(payload.input_references).toEqual([{type:"image_url",image_url:{url:"data:image/png;base64,"+expected}}]);
  expect(expected).not.toBe(png);
  expect(payload.prompt).toContain("authoritative physical geography guide");
  expect(payload.prompt).toContain("NOT Earth");
  expect(payload.prompt).not.toContain("ORGANIC WORLD COMPOSITION");
});

it("compares supported providers with the same fixed geography and prompt",async()=>{
 const provider=vi.fn().mockImplementation(async()=>Response.json({data:[{b64_json:png}]}));
 vi.stubGlobal("fetch",provider);
 const {makeWorldPlan}=await import("@/lib/ek/world-plan");
 const plan=makeWorldPlan({lowlandM:80,peaks:[],ridges:[],plateaus:[],rivers:[],lakes:[],biomes:[],notes:"",landmasses:[[{x:.2,y:.2},{x:.8,y:.2},{x:.8,y:.8},{x:.2,y:.8}]]},{north:90,south:-90},40000);
 const body=await request("world","2048x1024").formData();
 body.set("world_plan",JSON.stringify(plan));body.set("geography_reference",reference());
 for(const model of ["tencent/hy-image-v3.5-preview","bytedance-seed/seedream-5-5","recraft/recraft-v4.1-utility"]){
  body.set("benchmark_model",model);
  const response=await handleMapArtworkRequest(new Request("https://calibreco.com.au/api/generate-map",{method:"POST",body}));
  expect(response.status).toBe(200);await response.text();
 }
 const payloads=provider.mock.calls.map(([,init])=>JSON.parse(init.body));
 expect(payloads.map(p=>p.aspect_ratio)).toEqual(["2:1","2:1","2:1"]);
 expect(payloads.map(p=>p.resolution)).toEqual(["2K","2K",undefined]);
 expect(new Set(payloads.map(p=>p.prompt)).size).toBe(1);
 const {atlasGeographyPng}=await import("@/lib/ek/ai/atlas-geography-png.server");
 expect(payloads.every(p=>p.input_references[0].image_url.url==="data:image/png;base64,"+atlasGeographyPng(plan,2,true).toString("base64"))).toBe(true);
 expect(reserve).toHaveBeenCalledTimes(3);
 body.set("benchmark_model","unknown/model");
 expect((await handleMapArtworkRequest(new Request("https://calibreco.com.au/api/generate-map",{method:"POST",body}))).status).toBe(400);
 body.set("benchmark_model","bytedance-seed/seedream-5-5");body.set("size","4096x2048");
 expect((await handleMapArtworkRequest(new Request("https://calibreco.com.au/api/generate-map",{method:"POST",body}))).status).toBe(400);
 expect(reserve).toHaveBeenCalledTimes(3);
});

it("rejects unsupported background requests without charging or calling the image provider",async()=>{
 const provider=vi.fn();vi.stubGlobal("fetch",provider);
 const body=await request("world","2048x1024").formData();
 body.set("background_job","00000000-0000-4000-8000-000000000002");
 expect((await handleMapArtworkRequest(new Request("https://calibreco.com.au/api/generate-map",{method:"POST",body}))).status).toBe(400);
 expect(reserve).not.toHaveBeenCalled();expect(provider).not.toHaveBeenCalled();
});


it("retires unconstrained AI silhouette generation before charging or calling a provider", async () => {
  const provider=vi.fn();
  vi.stubGlobal("fetch",provider);
  const response=await handleMapArtworkRequest(request("coastline-study","2048x1024"));
  expect(response.status).toBe(410);
  expect(await response.text()).toContain("free original coastline generator");
  expect(reserve).not.toHaveBeenCalled();
  expect(refund).not.toHaveBeenCalled();
  expect(provider).not.toHaveBeenCalled();
});

it("reads and deletes a caller-scoped high-resolution upload before billing without changing the image or output dimensions",async()=>{
 const {ATLAS_REFERENCE_FIELD,atlasReferencePath}=await import("@/lib/ek/atlas-map-transport");
 const user="00000000-0000-4000-8000-000000000002",id="00000000-0000-4000-8000-000000000003";
 identity.userId=user;
 const uploadPath=atlasReferencePath(project,user,id)!;
 const body=await request("region","2048x3072").formData();body.set(ATLAS_REFERENCE_FIELD,id);
 download.mockReturnValue({asStream:async()=>({data:reference().stream(),error:null})});
 const provider=vi.fn().mockResolvedValue(Response.json({data:[{b64_json:png}]}));vi.stubGlobal("fetch",provider);
 const res=await handleMapArtworkRequest(new Request("https://calibreco.com.au/api/generate-map",{method:"POST",body}));
 expect(res.status).toBe(200);await res.text();
 expect(download.mock.calls[0][0]).toBe(uploadPath);
 expect(remove).toHaveBeenCalledExactlyOnceWith([uploadPath]);
 expect(remove.mock.invocationCallOrder[0]).toBeLessThan(reserve.mock.invocationCallOrder[0]);
 const payload=JSON.parse(provider.mock.calls[0][1].body);
 expect(payload).toMatchObject({aspect_ratio:"2:3",resolution:"4K",input_references:[{type:"image_url",image_url:{url:"data:image/png;base64,"+png}}]});
 expect(reserve).toHaveBeenCalledExactlyOnceWith(user,"map_hd","lite");
});

it("rejects missing, ambiguous, unscoped and excessive private uploads without billing",async()=>{
 const {ATLAS_REFERENCE_FIELD,ATLAS_REFERENCE_LIMIT}=await import("@/lib/ek/atlas-map-transport");
 identity.userId="00000000-0000-4000-8000-000000000002";const id="00000000-0000-4000-8000-000000000003";
 const provider=vi.fn();vi.stubGlobal("fetch",provider);
 const send=async(value:string,image?:File)=>{const body=await request("region","2048x3072",image).formData();body.set(ATLAS_REFERENCE_FIELD,value);return handleMapArtworkRequest(new Request("https://calibreco.com.au/api/generate-map",{method:"POST",body}));};
 expect((await send("../../other-world")).status).toBe(400);
 expect((await send(id,reference())).status).toBe(400);
 access.mockResolvedValueOnce({data:false});expect((await send(id)).status).toBe(403);
 expect(download).not.toHaveBeenCalled();
 download.mockReturnValueOnce({asStream:async()=>({data:null,error:{message:"missing"}})});
 expect((await send(id)).status).toBe(400);
 const cancel=vi.fn();download.mockReturnValueOnce({asStream:async()=>({data:new ReadableStream({start(c){c.enqueue(new Uint8Array(ATLAS_REFERENCE_LIMIT+1));},cancel}),error:null})});
 expect((await send(id)).status).toBe(400);expect(cancel).toHaveBeenCalledOnce();
 expect(reserve).not.toHaveBeenCalled();expect(provider).not.toHaveBeenCalled();
});

it("rejects a contextual zone render without a registered crop and instructions",async()=>{
 const body=await request("region","1024x1024",reference()).formData();
 body.set("scoped_zones","1");
 const provider=vi.fn();vi.stubGlobal("fetch",provider);
 const response=await handleMapArtworkRequest(new Request("https://calibreco.com.au/api/generate-map",{method:"POST",body}));
 expect(response.status).toBe(400);
 expect(await response.text()).toContain("registered instruction zone");
 expect(provider).not.toHaveBeenCalled();
 expect(reserve).not.toHaveBeenCalled();
});

it.each(["tencent/hy-image-v3.5-preview","bytedance-seed/seedream-5-5"])("sends only the exact crop and direct enhancement instructions to %s, ignoring stale wider overviews",async(model)=>{
 const {encodeAtlasPng}=await import("@/lib/ek/ai/atlas-geography-png.server");
 const output=encodeAtlasPng(1024,1024,new Uint8ClampedArray(1024*1024*4)).toString("base64");
 const provider=vi.fn().mockResolvedValue(Response.json({data:[{b64_json:output}]}));
 vi.stubGlobal("fetch",provider);
 const body=await request("region","1024x1024",reference()).formData();
 body.set("map_id",project);body.set("crop",JSON.stringify({x0:.2,y0:.2,x1:.4,y1:.4}));
 body.set("render_model",model);body.set("brief","Add golden sandy dunes");
 // Stale clients from the last release may still include this field. Never
 // forward it, even if it contains a perfectly valid image.
 body.set("context_image",reference());
 const response=await handleMapArtworkRequest(new Request("https://calibreco.com.au/api/generate-map",{method:"POST",body}));
 expect(response.status).toBe(200);
 const payload=JSON.parse(provider.mock.calls[0][1].body);
 expect(payload.input_references).toEqual([{type:"image_url",image_url:{url:"data:image/png;base64,"+png}}]);
 expect(payload.prompt).toMatch(/Enhance the (supplied|existing) (map )?crop/i);
 expect(payload.prompt).toContain("Add golden sandy dunes");
 expect(payload.prompt).toMatch(/zoom out/i);
 expect(payload.prompt).not.toContain("LAST REFERENCE");
 expect(payload.prompt).toContain("200 km");
});
it("retains a scoped edit's exact crop, requested content and unchanged outer-zone instructions",async()=>{
 const provider=vi.fn().mockResolvedValue(Response.json({data:[{b64_json:png}]}));vi.stubGlobal("fetch",provider);
 const body=await request("region","1024x1024",reference()).formData();
 body.set("map_id",project);body.set("crop",JSON.stringify({x0:.2,y0:.2,x1:.4,y1:.4}));
 body.set("scoped_zones","1");body.set("zone_brief","Z1 Add sandy dunes at 10,10,90,90%.");
 const response=await handleMapArtworkRequest(new Request("https://calibreco.com.au/api/generate-map",{method:"POST",body}));
 expect(response.status).toBe(200);
 const payload=JSON.parse(provider.mock.calls[0][1].body);
 expect(payload.input_references).toHaveLength(1);
 expect(payload.prompt).toContain("Enhance only the magenta instruction zones");
 expect(payload.prompt).toContain("Leave the rest of this crop unchanged");
 expect(payload.prompt).toContain("Add sandy dunes");
 expect(payload.prompt).not.toContain("entire unchanged-size contextual frame");
});
