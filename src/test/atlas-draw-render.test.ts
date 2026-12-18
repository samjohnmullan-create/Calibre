// @vitest-environment node
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { encode } from "jpeg-js";
import { drawLandSchema, landDigest, type DrawLand } from "@/lib/ek/atlas-drawing";
import { scatterDabs } from "@/lib/ek/atlas-scatter";
import { blankAssetPath } from "@/lib/ek/atlas-blank";
import {
  drawFrame,
  paintLandGuide,
  DRAW_BRUSH_COLOURS,
  TERRAIN_LABELS,
} from "@/lib/ek/ai/atlas-draw-palette";
import { landStrip } from "@/lib/ek/ai/atlas-draw-render";
import { paintAuthoredMaterials } from "@/lib/ek/atlas-textures";
import { handleMapArtworkRequest } from "@/lib/ek/ai/map-artwork-request.server";
import { drawLandStylePrompt, prepareDrawLand } from "@/lib/ek/ai/atlas-draw-request.server";
import { preserveTerrainBrush, terrainCorrectionOpacity, terrainInterpretation } from "@/lib/ek/atlas-render-style";
import { builtinStyle } from "@/lib/ek/map-styles";
import { clientFromRequest } from "@/lib/ek/ai/user-client.server";
import { ATLAS_TERRAIN_ONLY } from "@/lib/ek/world-artwork-prompt";
import { ATLAS_FINAL_GPT, ATLAS_FINAL_GPT_SIZE, ATLAS_FINAL_SEEDREAM_45, ATLAS_FINAL_TENCENT } from "@/lib/ek/atlas-final-artwork";

const { reserve, refund, provider, read, tier } = vi.hoisted(() => ({
  reserve: vi.fn(),
  refund: vi.fn(),
  provider: vi.fn(),
  read: vi.fn(),
  tier: vi.fn(),
}));
vi.mock("@/lib/ek/ai/map-gen-client", () => ({ generateMap: vi.fn(), loadImage: vi.fn() }));
vi.mock("@/lib/ek/ai/user-client.server", () => ({
  clientFromRequest: async () => ({
    userId: "author",
    supabase: {
      rpc: async () => ({ data: true }),
      from: (table: string) => {
        const q = {
          select: () => q,
          eq: () => q,
          is: () => q,
          like: () => q,
          order: () => q,
          range: async () => ({
            data: [
              {
                layer_id: "trees",
                geometry: [[0.29, 0.5]],
                style: { icon: "terrain-overhead-forest-0" },
              },
              {
                layer_id: "trees",
                geometry: [[0.48, 0.5]],
                style: { icon: "terrain-overhead-cave-0" },
              },
            ],
          }),
          data: [{ id: "trees", category: "natural", visible: true }],
          maybeSingle: async () => ({ data: read(table) }),
        };
        return q;
      },
    },
  }),
}));
vi.mock("@/lib/ek/ai/coins.server", () => ({
  reserveCoins: reserve,
  refundCoins: refund,
  userTier: tier,
  sparkModeOf: async () => "lite",
}));
const projectId = "00000000-0000-4000-8000-000000000001";
const mapId = "00000000-0000-4000-8000-000000000002";
const land: DrawLand = {
  id: "00000000-0000-4000-8000-000000000003",
  name: "Northwest",
  ring: [
    [0.1, 0.25],
    [0.4, 0.25],
    [0.4, 0.75],
    [0.1, 0.75],
  ],
  strokes: [
    { brush: "redsand", texture: true, width: 0.08, points: [[0.32, 0.43]] },
    { brush: "autumn", texture: true, width: 0.06, points: [[0.31, 0.53]] },
    { brush: "farmland", texture: true, width: 0.05, points: [[0.33, 0.66]] },
    {
      brush: "mountain",
      width: 0.05,
      points: [
        [0.2, 0.3],
        [0.2, 0.6],
      ],
    },
    { brush: "erase", width: 0.02, points: [[0.2, 0.4]] },
  ],
};
const map = {
  project_id: projectId,
  id: mapId,
  updated_at: "v1",
  parent_map_id: null,
  scale: "world",
  width: 3840,
  height: 1920,
  image_path: blankAssetPath(projectId, mapId, "image/png"),
};
const record = {
  id: land.id,
  label: land.name,
  kind: "area",
  is_secret: false,
  geometry: land.ring,
  layer_id: "layer",
  style: { atlas_draw: { version: 1, strokes: land.strokes } },
};
const jpg = (width: number, height: number) =>
  encode({ width, height, data: new Uint8Array(width * height * 4) }, 70).data;
const guide = jpg(2048, 1024);
function request(digest = landDigest(land), model?: string, quality?:string) {
  const form = new FormData();
  for (const [key, value] of Object.entries({
    kind: "draw-land",
    style_ref: "builtin:parchment",
    size: ATLAS_FINAL_GPT_SIZE,
    project_id: projectId,
    map_id: mapId,
    basis_image_path: map.image_path,
    basis_updated_at: "v1",
    land_id: land.id,
    land_digest: digest,
  }))
    form.set(key, value);
  form.set("image", new Blob([new Uint8Array(guide)], { type: "image/jpeg" }), "guide.jpg");
  if (model) form.set("render_model", model);
  if (quality) form.set("render_quality",quality);
  return new Request("https://example.org/api/generate-map", { method: "POST", body: form });
}
beforeEach(() => {
  vi.resetAllMocks();
  vi.stubEnv("OPENROUTER_API_KEY", "test");
  vi.stubGlobal("fetch", provider);
  tier.mockResolvedValue(1);
  reserve.mockResolvedValue("ledger");
  read.mockImplementation((table: string) =>
    table === "maps"
      ? map
      : table === "map_features"
        ? record
        : table === "overlay_layers"
          ? { category: "landmass", visible: true, locked: false }
          : { name: "World" },
  );
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});
it("renders only pixel centres inside the selected land, protecting paper and neighbouring terrain", () => {
  const other = {
    ...land,
    id: "neighbor",
    ring: land.ring.map(([x, y]): [number, number] => [x + 0.5, y]),
  };
  const mask = landStrip(land, [other], 100, 50, 0, 50);
  expect(mask[25 * 100 + 20]).toBe(1);
  expect(mask[25 * 100 + 45]).toBe(0);
  expect(mask[25 * 100 + 72]).toBe(0);
  expect(mask[1]).toBe(0);
  expect(mask).toEqual(
    Uint8Array.from([
      ...landStrip(land, [other], 100, 50, 0, 25),
      ...landStrip(land, [other], 100, 50, 25, 25),
    ]),
  );
  const { x, y, span } = drawFrame(land);
  expect(span).toBeLessThan(1);
  expect(land.ring.every(([u, v]) => u >= x && v >= y && u <= x + span && v <= y + span)).toBe(
    true,
  );
});
it("round-trips all labelled materials with unique flat reference colours and no eraser swatch", () => {
  const labels = Object.keys(TERRAIN_LABELS);
  expect(labels).toHaveLength(32);
  expect(labels.sort()).toEqual(
    Object.keys(DRAW_BRUSH_COLOURS)
      .filter((b) => b !== "erase")
      .sort(),
  );
  expect(new Set(Object.values(DRAW_BRUSH_COLOURS)).size).toBe(labels.length + 1);
  const strokes = labels.map((brush) => ({ ...land.strokes[0], brush }));
  const saved = drawLandSchema.parse({ ...land, strokes });
  expect(saved.strokes).toEqual(strokes);
  expect(landDigest(drawLandSchema.parse(JSON.parse(JSON.stringify(saved))))).toBe(
    landDigest(saved),
  );
});
it("uses the same clipped brush and eraser order as the editor", () => {
  const fills: string[] = [];
  const ctx = {
    save: vi.fn(),
    restore: vi.fn(),
    fill() {
      fills.push(this.fillStyle);
    },
    closePath: vi.fn(),
    clip: vi.fn(),
    fillRect: vi.fn(),
    beginPath: vi.fn(),
    lineTo: vi.fn(),
    moveTo: vi.fn(),
    stroke: vi.fn(),
    arc: vi.fn(),
    fillStyle: "",
    strokeStyle: "",
  };
  paintLandGuide(ctx as unknown as CanvasRenderingContext2D, land, 200, 100);
  expect(ctx.clip).toHaveBeenCalledOnce();
  expect(fills).toEqual([
    DRAW_BRUSH_COLOURS.redsand,
    DRAW_BRUSH_COLOURS.autumn,
    DRAW_BRUSH_COLOURS.farmland,
    DRAW_BRUSH_COLOURS.erase,
  ]);
  expect(ctx.strokeStyle).toBe(DRAW_BRUSH_COLOURS.mountain);
  expect(ctx.arc).toHaveBeenCalledWith(40, 40, 1, 0, Math.PI * 2);
  expect(ctx.fillStyle).toBe(DRAW_BRUSH_COLOURS.erase);

  // Use the same scatter positions as the editor, with the generator's flat
  // colour and a separate circle for every patch, even on a long swipe.
  const scatter = { ...land.strokes[3], texture: true as const, tip: "scatter" as const };
  ctx.arc.mockClear();
  ctx.stroke.mockClear();
  paintLandGuide(
    ctx as unknown as CanvasRenderingContext2D,
    { ...land, strokes: [scatter] },
    200,
    100,
  );
  expect(ctx.fillStyle).toBe(DRAW_BRUSH_COLOURS.mountain);
  expect(ctx.arc.mock.calls).toEqual(
    scatterDabs(scatter).map(({ point: [x, y], radius }) => [
      x * 200,
      y * 100,
      radius * 100,
      0,
      Math.PI * 2,
    ]),
  );
  expect(ctx.stroke).not.toHaveBeenCalled();
});
it("registers a textured beach and eraser over the AI result without repainting untouched land", () => {
  const fills: Array<[unknown, string]> = [];
  const pattern = { setTransform: vi.fn() };
  const ctx = {
    canvas: { width: 2048, height: 1024 },
    save: vi.fn(),
    restore: vi.fn(),
    translate: vi.fn(),
    createPattern: vi.fn(() => pattern),
    beginPath: vi.fn(),
    closePath: vi.fn(),
    moveTo: vi.fn(),
    lineTo: vi.fn(),
    clip: vi.fn(),
    arc: vi.fn(),
    fillRect: vi.fn(),
    fillStyle: "",
    globalCompositeOperation: "source-over",
    fill() {
      fills.push([this.fillStyle, this.globalCompositeOperation]);
    },
  };
  const beach = { ...land, strokes: [
    { brush: "beach" as const, width: 0.03, feather: 0, points: [[0.12, 0.5]] as [number, number][] },
    { brush: "erase" as const, width: 0.01, feather: 0, points: [[0.13, 0.5]] as [number, number][] },
  ] };
  const tile = { width: 128 } as HTMLCanvasElement;
  paintAuthoredMaterials(ctx as unknown as CanvasRenderingContext2D, beach, new Map([["beach", tile]]));
  const { x, y, span } = drawFrame(beach);
  expect(ctx.translate).toHaveBeenCalledWith(-x * (2048 / span), -y * (1024 / span));
  expect(ctx.clip).toHaveBeenCalledOnce();
  expect(ctx.fillRect).not.toHaveBeenCalled();
  expect(ctx.createPattern).toHaveBeenCalledWith(tile, "repeat");
  expect(fills).toEqual([[pattern, "source-over"], [DRAW_BRUSH_COLOURS.erase, "destination-out"]]);
  expect(ctx.arc).toHaveBeenCalledWith(0.12 * (2048 / span), 0.5 * (1024 / span), (0.03 * (1024 / span)) / 2, 0, Math.PI * 2);
});

it("routes to native GPT at maximum quality with a saved stencil and bills one HD map", async () => {
  provider.mockResolvedValue(
    Response.json({ data: [{ b64_json: Buffer.from(jpg(3840, 1920)).toString("base64") }] }),
  );
  const response = await handleMapArtworkRequest(request());
  expect(response.status).toBe(200);
  expect(await response.text()).toContain("image_generation.completed");
  expect(provider).toHaveBeenCalledOnce();
  const sent = JSON.parse(provider.mock.calls[0][1].body);
  expect(sent).toMatchObject({ model: ATLAS_FINAL_GPT, size: "3840x1920", quality: "max" });
  expect(sent.prompt).toContain("NATURAL INTERPRETATION");
  expect(sent.prompt).toContain("translucent earth pigments");
  expect(Buffer.byteLength(sent.prompt, "utf8")).toBeLessThanOrEqual(8000);
  expect(sent.prompt).not.toContain("Keep each feature inside its exact brush footprint");
  expect(sent.prompt).toContain(DRAW_BRUSH_COLOURS.mountain);
  expect(sent.prompt).toContain(DRAW_BRUSH_COLOURS.redsand + " = wind-rippled red sand");
  expect(sent.prompt).not.toContain("high orbit");
  expect(sent.prompt).toContain(DRAW_BRUSH_COLOURS.autumn + " = gold and russet autumn woodland");
  expect(sent.prompt).toContain(
    DRAW_BRUSH_COLOURS.farmland + " = patchwork farmland with crops only",
  );
  expect(sent.prompt).not.toContain(" = erase");
  expect(sent.prompt).toContain("Do not add towns, cities, villages, buildings");
  expect(sent.prompt).toContain('Forest / Blue pine forest":[[0.5,0.5,1]]');
  expect(sent.prompt).not.toContain("Rock fissure cave");
  expect(sent.input_references).toHaveLength(2);
  expect(sent.input_references[1].image_url.url).toMatch(/^data:image\/png/);
  expect(reserve).toHaveBeenCalledExactlyOnceWith("author", "map_hd", "lite");
  expect(refund).not.toHaveBeenCalled();
});
it.each([["draft","medium",2048,1024,"map"],["balanced","high",3840,1920,"map_hd"]] as const)(
  "uses the selected %s quality and bills for the actual terrain resolution",async(mode,quality,width,height,action)=>{
    provider.mockResolvedValue(Response.json({data:[{b64_json:Buffer.from(jpg(width,height)).toString("base64")}]}));
    const response=await handleMapArtworkRequest(request(undefined,ATLAS_FINAL_GPT,mode));
    expect(response.status).toBe(200);
    const sent=JSON.parse(provider.mock.calls[0][1].body);
    expect(sent).toMatchObject({model:ATLAS_FINAL_GPT,size:width+"x"+height,quality});
    expect(sent.input_references).toHaveLength(2);
    expect(reserve).toHaveBeenCalledExactlyOnceWith("author",action,"lite");
    expect(refund).not.toHaveBeenCalled();
  });
it("rejects invalid quality and quality overrides for non-GPT models before billing",async()=>{
  expect((await handleMapArtworkRequest(request(undefined,ATLAS_FINAL_GPT,"unknown"))).status).toBe(400);
  expect((await handleMapArtworkRequest(request(undefined,ATLAS_FINAL_TENCENT,"draft"))).status).toBe(400);
  expect(provider).not.toHaveBeenCalled();
  expect(reserve).not.toHaveBeenCalled();
});
it.each([ATLAS_FINAL_TENCENT, ATLAS_FINAL_SEEDREAM_45])(
  "sends the terrain guide and stencil together for a 4K %s land render",
  async model => {
    provider.mockResolvedValue(
      Response.json({ data: [{ b64_json: Buffer.from(jpg(4096, 2048)).toString("base64") }] }),
    );
    const response = await handleMapArtworkRequest(request(undefined, model));
    expect(response.status).toBe(200);
    expect(await response.text()).toContain("image_generation.completed");
    expect(provider).toHaveBeenCalledOnce();
    const sent = JSON.parse(provider.mock.calls[0][1].body);
    expect(sent).toMatchObject({ model, resolution: "4K", aspect_ratio: "2:1" });
    expect(sent.input_references).toHaveLength(2);
    expect(sent.input_references[0].image_url.url).toMatch(/^data:image\/jpeg/);
    expect(sent.input_references[1].image_url.url).toMatch(/^data:image\/png/);
    expect(sent.prompt).toContain("NATURAL INTERPRETATION");
    expect(reserve).toHaveBeenCalledExactlyOnceWith("author", "map_hd", "lite");
    expect(refund).not.toHaveBeenCalled();
  },
);
it("blocks unknown land models before billing and refunds an invalid 4K frame", async () => {
  expect((await handleMapArtworkRequest(request(undefined, "unknown"))).status).toBe(400);
  expect(provider).not.toHaveBeenCalled();
  expect(reserve).not.toHaveBeenCalled();
  provider.mockResolvedValue(
    Response.json({ data: [{ b64_json: Buffer.from(jpg(3840, 1536)).toString("base64") }] }),
  );
  const response = await handleMapArtworkRequest(request(undefined, ATLAS_FINAL_TENCENT));
  expect(response.status).toBe(502);
  expect(refund).toHaveBeenCalledExactlyOnceWith("ledger");
});
it.each([
  [4000, "wide satellite crop spans 2320 km", true],
  [1500, "regional satellite crop spans 870 km", false],
  [30, "local satellite crop spans 17.4 km", false],
  [null, "Continental view", true],
] as const)(
  "scales the satellite legend to the selected crop of a %s km map",
  async (span_km, cue, wide) => {
    const req = request();
    const db = (await clientFromRequest(req))!.supabase;
    const form = await req.formData();
    form.set("style_ref", "builtin:satellite");
    read.mockReturnValueOnce({ ...map, span_km });
    const prepared = await prepareDrawLand(db, projectId, (key) => String(form.get(key) ?? ""));
    if (prepared instanceof Response) throw Error(await prepared.text());
    expect(prepared.prompt).toContain(cue);
    expect(prepared.interpretation).toBe("natural");
    expect(prepared.prompt).toContain("remote-sensing camera");
    expect(prepared.prompt).toContain("not pigment");
    expect(prepared.prompt).toContain("organic terrain boundaries");
    expect(prepared.prompt).toContain("Keep registered rivers and lakes in place");
    expect(prepared.prompt.includes("high orbit")).toBe(wide);
    expect(prepared.prompt).toContain(
      DRAW_BRUSH_COLOURS.redsand + " = " + (wide ? "red sand plains" : "wind-rippled red sand"),
    );
    expect(prepared.prompt).toContain(ATLAS_TERRAIN_ONLY);
  },
);
it("keeps natural mountain and forest artwork intact while preserving beach and water corrections", () => {
  expect(terrainInterpretation()).toBe("natural");
  expect(terrainInterpretation("unrecognised")).toBe("natural");
  expect(preserveTerrainBrush("mountain", "natural")).toBe(false);
  expect(preserveTerrainBrush("forest", "natural")).toBe(false);
  for (const brush of ["beach", "river", "lake"] as const)
    expect(preserveTerrainBrush(brush, "natural")).toBe(true);
  expect(preserveTerrainBrush("mountain", "precise")).toBe(true);
  expect(preserveTerrainBrush("erase", "precise")).toBe(false);
  expect(terrainCorrectionOpacity("natural")).toBeLessThan(terrainCorrectionOpacity("precise"));
  const fills: string[] = [], saved: string[] = [];
  const ctx = {
    canvas: { width: 2048, height: 1024 },
    globalCompositeOperation: "source-over",
    save() { saved.push(this.globalCompositeOperation); },
    restore() { this.globalCompositeOperation = saved.pop()!; },
    translate: vi.fn(),
    beginPath: vi.fn(),
    closePath: vi.fn(),
    moveTo: vi.fn(),
    lineTo: vi.fn(),
    clip: vi.fn(),
    arc: vi.fn(),
    fillStyle: "",
    fill() { fills.push(this.fillStyle + ":" + this.globalCompositeOperation); },
  };
  const brushes = ["forest", "beach", "mountain", "lake", "erase"] as const;
  const overlay = { ...land, strokes: brushes.map((brush) => ({ brush, width: 0.04, feather: 0, points: [[0.2, 0.5]] as [number, number][] })) };
  paintAuthoredMaterials(ctx as unknown as CanvasRenderingContext2D, overlay, new Map(), (b) => preserveTerrainBrush(b, "natural"));
  expect(fills).toEqual([
    DRAW_BRUSH_COLOURS.beach + ":source-over",
    DRAW_BRUSH_COLOURS.mountain + ":destination-out",
    DRAW_BRUSH_COLOURS.lake + ":source-over",
    DRAW_BRUSH_COLOURS.erase + ":destination-out",
  ]);
});

it.each(["builtin:satellite", "builtin:parchment"])("keeps exact footprints for precise %s drawing", async styleRef => {
  const req = request();
  const db = (await clientFromRequest(req))!.supabase;
  const form = await req.formData();
  form.set("style_ref", styleRef);
  form.set("interpretation", "precise");
  const prepared = await prepareDrawLand(db, projectId, (key) => String(form.get(key) ?? ""));
  if (prepared instanceof Response) throw Error(await prepared.text());
  expect(prepared.interpretation).toBe("precise");
  expect(prepared.prompt).toContain("PRECISE PAINTING");
  expect(prepared.prompt).toContain("Keep each feature inside its exact brush footprint");
  expect(prepared.prompt).not.toContain("NATURAL INTERPRETATION");
  expect(prepared.prompt).not.toContain("translucent earth pigments");
});

it("keeps natural local colours in both satellite modes without a predefined style palette", () => {
  const rules = builtinStyle("builtin:satellite")!.rules;
  expect(drawLandStylePrompt(rules, "builtin:satellite", "natural")).toContain("not literal paint swatches");
  expect(drawLandStylePrompt(rules, "builtin:satellite", "natural")).not.toContain("MUST use this palette");
  expect(drawLandStylePrompt(rules, "builtin:satellite", "precise")).toContain("Do not force a predefined global colour scheme");
  expect(drawLandStylePrompt(rules, "builtin:satellite", "precise")).not.toContain("MUST use this palette");
});

it("rejects obsolete drawings or missing HD access before charging, refunds a wrongly sized result", async () => {
  expect((await handleMapArtworkRequest(request("stale"))).status).toBe(409);
  tier.mockResolvedValueOnce(0);
  expect((await handleMapArtworkRequest(request())).status).toBe(403);
  expect(reserve).not.toHaveBeenCalled();
  provider.mockResolvedValue(
    Response.json({ data: [{ b64_json: Buffer.from(guide).toString("base64") }] }),
  );
  expect((await handleMapArtworkRequest(request())).status).toBe(502);
  expect(refund).toHaveBeenCalledExactlyOnceWith("ledger");
});
