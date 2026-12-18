// @vitest-environment node
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { ATLAS_GPT_FLARE,isGptAtlasRenderer } from "@/lib/ek/atlas-render-model";
import { TENCENT_IMAGE_MODEL } from "@/lib/ek/ai/cloud-artwork-models";
import { ATLAS_FINAL_GPT,ATLAS_FINAL_SEEDREAM_55,ATLAS_FINAL_SEEDREAM_45 } from "@/lib/ek/atlas-final-artwork";
import { imageSize } from "image-size";
import { handleMapArtworkRequest } from "@/lib/ek/ai/map-artwork-request.server";
import { encodeAtlasPng } from "@/lib/ek/ai/atlas-geography-png.server";

const { generate,reserve,coast } = vi.hoisted(() => ({ coast: { right: 1, island: false }, generate: vi.fn(),reserve:vi.fn(async()=>"ledger") }));
vi.mock("@/lib/ek/ai/openrouter-artwork.server", () => ({
  generateOpenRouterArtwork: generate,
  ArtworkProviderError: class extends Error {},
}));
vi.mock("@/lib/ek/ai/coins.server", () => ({
  reserveCoins: reserve, refundCoins: vi.fn(),
  sparkModeOf: async () => "lite", userTier: async () => 3,
}));
vi.mock("@/lib/ek/ai/atlas-physical-context.server", () => ({
  loadAtlasPhysical: async () => ({
    plan: { landmasses: coast.island ? [
      [[.34375,.4375],[.40625,.4375],[.40625,.5625],[.34375,.5625]],
      [[.8,.4],[.95,.4],[.95,.6],[.8,.6]],
    ] : [[[0, 0], [coast.right, 0], [coast.right, 1], [0, 1]]], lakes: [], rivers: [] },
  }),
}));
vi.mock("@/lib/ek/ai/user-client.server", () => ({
  clientFromRequest: async () => ({ userId: "owner", supabase: { from, rpc: async () => ({ data: true }) } }),
}));

const project = { id: "00000000-0000-4000-8000-000000000001", name: "ExcludedProject", description: "ExcludedLore" };
const parent = {
  id: "00000000-0000-4000-8000-000000000002", project_id: project.id, name: "ExcludedParent",
  scale: "world", span_km: 32768, width: 2048, height: 1024, image_path: "world.png",
  realm_id: null, visual_artwork: null, parent_map_id: null,
};
const crop = { x0: 0.25, y0: 0.25, x1: 0.5, y1: 0.75 };

function paint(type: string, x: number) {
  return {
    id: type, kind: "line", geometry: [[x, 0.4], [x, 0.6]], label: type,
    style: { atlas_world_mask: { version: 1, type, mode: "brush", width: 0.08, strength: 100, feather: 40 } },
    layer_id: null, lore_entry_id: null, is_secret: false, valid_from: null, valid_to: null, sort: 0,
  };
}

let strokes: ReturnType<typeof paint>[];
function from(table: string) {
  const rows: Record<string, unknown[]> = {
    projects: [project], maps: [parent], overlay_layers: [],
    map_features: strokes,
  };
  const data = rows[table];
  if (!data) throw Error("Unexpected table: " + table);
  const query = {
    data, select: () => query, eq: () => query, is: () => query, order: () => query,
    range: (start: number, end: number) => ({ data: data.slice(start, end + 1) }),
    maybeSingle: async () => ({ data: data[0] }),
  };
  return query;
}

beforeEach(() => {
  vi.stubEnv("OPENROUTER_API_KEY", "test-key");
  coast.right = 1;
  coast.island = false;
  strokes = [paint("forest", 0.375), paint("crystals", 0.85)];
});
afterEach(() => { vi.unstubAllEnvs(); });

async function render(kind: "region" | "refresh",stale=false,style="builtin:satellite",interpretation="natural",model?:string,invalid=false,stencil=false,receipt=false) {
  reserve.mockClear();
  generate.mockReset().mockResolvedValue(new Response(receipt?'event: image_generation.completed\ndata: {"type":"image_generation.completed","b64_json":"abcd"}\n\n':"mock artwork",{headers:{"Content-Type":receipt?"text/event-stream":"text/plain"}}));
  const region = kind === "region";
  const body = new FormData();
  body.set("kind", kind);
  if(receipt)body.set("render_receipt","1");
  if(model)body.set("render_model",model);
  body.set("project_id", project.id);
  body.set("map_id", parent.id);
  body.set("world_masks", "1");
  if(stencil)body.set("paint_signature","empty");
  if(stale)body.set("paint_signature","old-paint");
  body.set("style_ref", style);
  body.set("interpretation", interpretation);
  body.set("size", region ? "1024x1024" : "2048x1024");
  if (region) {
    body.set("crop", JSON.stringify(crop));
    body.set("context", parent.name);
    body.set("place_name", "ExcludedPlace");
    body.set("place_summary", "ExcludedSummary");
    body.set("detail_context", JSON.stringify({
      version: 1, scale: "continent", widthKm: 123, subject: [], anchors: [], omitted: 0,
      registeredPhysical: true,
      geography: { setting: "unknown", elevationM: null, latitude: null, meanTemperatureC: null,
        coastKm: null, riverKm: null, lakeKm: null },
    }));
  } else {
    body.set("basis_image_path", parent.image_path);
  }
  const width = region ? 8 : 16;
  const source = encodeAtlasPng(width, 8, new Uint8ClampedArray(width * 8 * 4).fill(255));
  body.set("image", new Blob([new Uint8Array(source)], { type: "image/png" }), "reference.png");
  const result = await handleMapArtworkRequest(new Request("https://calibreco.com.au/api/generate-map", {
    method: "POST", body,
  }));
  if(invalid){
    expect(result.status).toBe(400);
    expect(reserve).not.toHaveBeenCalled();
    expect(generate).not.toHaveBeenCalled();
    return {prompt:"",guideBytes:new Uint8Array()};
  }
  if(stale){
    expect(result.status).toBe(409);
    expect(await result.text()).toMatch(/terrain paint changed/);
    expect(reserve).not.toHaveBeenCalled();
    expect(generate).not.toHaveBeenCalled();
    return {prompt:"",guideBytes:new Uint8Array()};
  }
  const responseText=await result.text();
  expect(result.status,responseText).toBe(200);
  expect(generate).toHaveBeenCalledTimes(1);
  const [, prompt, , , refs] = generate.mock.calls[0];
  expect(refs).toHaveLength(2);
  const artFirst=style==="builtin:satellite"&&interpretation!=="precise"&&(!region||!model||model===TENCENT_IMAGE_MODEL||isGptAtlasRenderer(model))&&!stencil;
  const refIndex=artFirst?0:1,guideIndex=1-refIndex;
  expect(refs[guideIndex].path).toBe(stencil?"island-stencil":"world-paint");
  expect(refs[refIndex].path).toBe("map-reference");
  const guideBytes = new Uint8Array(await refs[guideIndex].image.arrayBuffer());
  const guide = imageSize(guideBytes);
  expect(guide.type).toBe("png");
  expect(guide.width! / guide.height!).toBe(region ? 1 : 2);
  expect(Buffer.from(await refs[refIndex].image.arrayBuffer())).toEqual(source);
  if(!stencil)expect(prompt).toMatch(/forest/i);
  if(receipt){const meta=JSON.parse(responseText.split("\n")[1].slice(6));expect(meta.prompt).toBe(prompt);expect(meta.references.map((r:{path:string})=>r.path)).toEqual(refs.map((r:{path:string})=>r.path));expect(meta.visibleMasks).toBeGreaterThan(0);expect(meta.writtenMaskRecords).toBeGreaterThan(0);expect(responseText).toContain("image_generation.completed");}
  return { prompt: prompt as string, guideBytes };
}

it("prioritizes registered artwork over the mask diagram on a whole-world satellite refresh", async () => {
  const { prompt } = await render("refresh");
  expect(prompt).toMatch(/crystal/i);
  expect(prompt).toContain("16 km per pixel");
  expect(prompt).toContain("Reference 1 is aligned prior satellite artwork");
  expect(prompt).toContain("Reference 2 is current terrain paint, a placement diagram only");
  expect(prompt).toContain("PHOTOGRAPHIC SURFACE");
  expect(prompt).toContain("dark painted blobs");
  const precise=await render("refresh",false,"builtin:satellite","precise");
  expect(precise.prompt).not.toContain("PHOTOGRAPHIC SURFACE");
  expect(precise.prompt).toContain("Reference 1 is the CURRENT PAINT");
});

it("uses the saved crop scale without towns and excludes outside masks and ambient lore", async () => {
  const { prompt, guideBytes } = await render("region");
  expect(prompt).toContain("8192 km");
  expect(prompt).toContain("8 km per pixel");
  expect(prompt).not.toMatch(/Excluded(Project|Parent|Lore|Place|Summary)|crystal|123 km/i);
  // Removing out-of-frame paint must leave both provider inputs identical.
  strokes = [paint("forest", 0.375)];
  expect(await render("region")).toEqual({ prompt, guideBytes });
});

it("blocks changed paint before reserving coins or requesting an image",async()=>{
  await render("region",true);
  await render("refresh",true);
});

it.each([undefined, ATLAS_FINAL_SEEDREAM_55])("protects a small unpainted island with a clipped stencil for %s",async model=>{
  coast.island=true;
  strokes=[paint("crystals",.85)];
  const {prompt,guideBytes}=await render("region",false,"builtin:satellite","natural",model,false,true);
  expect(prompt).toContain("Reference 1 is a stencil");
  expect(prompt).toContain("6.25% of this crop");
  expect(prompt).toContain("[[0.4995,0.4995]]");
  expect(prompt).not.toMatch(/crystal|current paint|Excluded/i);
  if(model)expect(Buffer.byteLength(prompt)).toBeLessThanOrEqual(3500);
  // Only the central quarter of each axis in this crop is dry.
  const pixels=new Uint8ClampedArray(1024*1024*4);
  for(let i=3;i<pixels.length;i+=4)pixels[i]=255;
  for(let y=384;y<640;y++)pixels.fill(255,(y*1024+384)*4,(y*1024+640)*4);
  expect(Buffer.from(guideBytes).equals(encodeAtlasPng(1024,1024,pixels))).toBe(true);
});

it.each([undefined, ATLAS_FINAL_SEEDREAM_55])("prioritizes photographic reference for Tencent and supplies the same island position for %s",async model=>{
  coast.island=true;
  const {prompt}=await render("region",false,"builtin:satellite","natural",model);
  expect(prompt).toMatch(model?/Reference 1 is (?:the )?current paint/i:/Reference 1 is aligned prior satellite artwork/i);
  expect(prompt).toContain("6.25% of this crop");
  expect(prompt).toContain("[[0.4995,0.4995]]");
  expect(prompt).not.toMatch(/crystal|stencil|Excluded/i);
  if(model)expect(Buffer.byteLength(prompt)).toBeLessThanOrEqual(3500);
});

it.each(["refresh", "region"] as const)("softens the parchment %s guide without losing placement or paint intent", async kind => {
  const { prompt, guideBytes } = await render(kind, false, "builtin:parchment");
  expect(prompt).toContain("translucent earth pigments");
  expect(prompt).toContain("Keep registered coasts");
  expect(prompt).toContain('"strength":100,"feather":40');
  expect(prompt).not.toContain('"bounds"');
  const satellite = await render(kind);
  expect(satellite.prompt).not.toContain("translucent earth pigments");
  expect(Buffer.from(guideBytes).equals(satellite.guideBytes)).toBe(false);
  if (kind === "region") {
    expect(prompt).not.toMatch(/crystal|Excluded(Project|Parent|Lore|Place|Summary)/i);
    strokes = [paint("forest", 0.375)];
    const isolated = await render(kind, false, "builtin:parchment");
    expect(isolated.prompt).toBe(prompt);
    expect(Buffer.from(isolated.guideBytes).equals(guideBytes)).toBe(true);
  }
});

it("keeps the original placement guide for a precise parchment request", async () => {
  const precise = await render("region", false, "builtin:parchment", "precise");
  const satellite = await render("region",false,"builtin:satellite","precise");
  expect(precise.prompt).not.toContain("translucent earth pigments");
  expect(precise.prompt).toContain('"bounds"');
  expect(Buffer.from(precise.guideBytes).equals(satellite.guideBytes)).toBe(true);
});

it.each(["refresh","region"] as const)("sends coastal traces and blended marine guides for natural satellite %s", async kind => {
  coast.right = .42;
  strokes = [paint("forest", .375), paint("coastal-sand", .42), paint("shallows", .45)];
  const natural = await render(kind);
  expect(natural.prompt).toContain("thin, broken tan glint");
  expect(natural.prompt).toContain("irregular seabed");
  const exact = await render(kind, false, "builtin:satellite", "precise");
  expect(exact.prompt).not.toContain("thin, broken tan glint");
  expect(Buffer.from(natural.guideBytes).equals(exact.guideBytes)).toBe(false);
});

it.each(["region","refresh"] as const)("routes %s edits through the selected model with verified geometry and no fallback",async kind=>{
  for(const model of [ATLAS_FINAL_GPT,ATLAS_GPT_FLARE,ATLAS_FINAL_SEEDREAM_55]){
    const {prompt}=await render(kind,false,"builtin:satellite","natural",model);
    expect(generate.mock.calls[0][6]).toBe(model);
    expect(generate.mock.calls[0][7]).toMatchObject({map:true,atlasEdit:true});
    expect(prompt).toMatch(kind==="refresh"||isGptAtlasRenderer(model)?/Reference 1 is aligned prior satellite artwork/i:/Reference 1 is (?:the )?current paint/i);
    if(isGptAtlasRenderer(model)){expect(prompt).toMatch(/^GPT SATELLITE CAPTURE/);expect(prompt).toContain("terrain types");}
    if(kind==="refresh")expect(prompt).toContain("PHOTOGRAPHIC SURFACE");
    expect(prompt).toContain(kind==="region"?"8192 km":"16 km per pixel");
    if(kind==="region")expect(prompt).not.toMatch(/Excluded(Project|Parent|Lore|Place|Summary)|crystal/);
    expect(Buffer.byteLength(prompt)).toBeLessThanOrEqual(isGptAtlasRenderer(model)?8000:3500);
  }
  for(const model of ["unsupported",ATLAS_FINAL_SEEDREAM_45])
    await render(kind,false,"builtin:satellite","natural",model,true);
});

it("uses the photographic reference first for Tencent and replaces literal purple mask swatches with natural terrain guidance",async()=>{
  strokes=[paint("forest",.375),paint("corruption",.4)];
  const {prompt,guideBytes}=await render("region",false,"builtin:satellite","natural",undefined,false,false,true);
  expect(prompt).toContain("Reference 2 is current terrain paint, a placement diagram only");
  expect(prompt).toContain("#625952 Corrupted lands");
  expect(prompt).not.toContain("#7b3d9c");
  expect(prompt).toContain("never flat purple or pink paint");
  const precise=await render("region",false,"builtin:satellite","precise");
  expect(precise.prompt).toContain("#7b3d9c Corrupted lands");
  expect(Buffer.from(guideBytes).equals(precise.guideBytes)).toBe(false);
});

it("uses a natural placement guide and a photography-first prompt for GPT, without changing parchment",async()=>{
  strokes=[paint("forest",.375),paint("corruption",.4)];
  const gpt=await render("region",false,"builtin:satellite","natural",ATLAS_FINAL_GPT);
  expect(gpt.prompt).toContain("Reference 2 is current terrain paint, a placement diagram only");
  expect(gpt.prompt).toContain("#625952 Corrupted lands");
  expect(gpt.prompt).not.toContain("#7b3d9c");
  expect(gpt.prompt).toContain("real material reflectance");
  const precise=await render("region",false,"builtin:satellite","precise",ATLAS_FINAL_GPT);
  expect(precise.prompt).toContain("#7b3d9c Corrupted lands");
  expect(precise.prompt).toMatch(/Reference 1 is (?:the )?current paint/i);
  expect(precise.prompt).toContain("exact painted footprints");
  const parchment=await render("region",false,"builtin:parchment","natural",ATLAS_FINAL_GPT);
  expect(parchment.prompt).not.toContain("GPT SATELLITE CAPTURE");
  expect(parchment.prompt).toContain("translucent earth pigments");
});
