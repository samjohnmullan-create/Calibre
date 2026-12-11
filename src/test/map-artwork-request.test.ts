// @vitest-environment node
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { handleMapArtworkRequest } from "@/lib/ek/ai/map-artwork-request.server";

const { access, reserve, refund } = vi.hoisted(() => ({
  access: vi.fn(),
  reserve: vi.fn(),
  refund: vi.fn(),
}));
vi.mock("@/lib/ek/ai/user-client.server", () => ({
  clientFromRequest: async () => ({
    userId: "owner",
    supabase: {
      rpc: access,
      from: () => {
        const query = { select: () => query, eq: () => query,
          maybeSingle: async () => ({ data: { name: "Tidefall", description: "A world of island kingdoms" } }) };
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
  expect(payload.prompt).toContain("Tidefall");
  expect(payload.prompt).not.toContain("VISUAL CONTINUITY");
  if (aspect === "2:1") {
    expect(payload.prompt).toContain("a single seamless 2:1 equirectangular color texture");
    expect(payload.prompt).toContain("the left and right edges meet at the same longitude");
    expect(payload.prompt).toContain("North Pole at the top edge, South Pole at the bottom edge");
    expect(payload.prompt).toContain("without baked clouds");
    expect(payload.prompt).toContain("Extend surface colour continuously to the image edges");
    expect(payload.prompt).toContain("Exclude double hemispheres, ovals, a figure-eight silhouette");
    expect(payload.prompt).toContain("paper tone #e8d8b4 belongs inside the surface texture only");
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

it("returns an actionable failure when coin reservation is unavailable, without calling an image provider",async()=>{reserve.mockRejectedValueOnce(new Error("ledger unavailable"));const provider=vi.fn();vi.stubGlobal("fetch",provider);const response=await handleMapArtworkRequest(request("world","1536x1024"));expect(response.status).toBe(503);expect(await response.text()).toMatch(/coin accounting/);expect(provider).not.toHaveBeenCalled();});
