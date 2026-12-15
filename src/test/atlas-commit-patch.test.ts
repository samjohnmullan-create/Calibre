// @vitest-environment node
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { commitPatch, commitPatchPrompt } from "@/lib/ek/ai/atlas-commit-patch";
import { mapScalePrompt } from "@/lib/ek/atlas-map-scale";
import { handleMapArtworkRequest } from "@/lib/ek/ai/map-artwork-request.server";

const { role, reserve, refund, provider, maps, entries, tier, stamps } = vi.hoisted(() => ({
  role: vi.fn(),
  reserve: vi.fn(),
  refund: vi.fn(),
  provider: vi.fn(),
  maps: vi.fn(),
  entries: vi.fn(),
  tier: vi.fn(),
  stamps: vi.fn(),
}));
vi.mock("@/lib/ek/ai/atlas-stamp-prompt.server", () => ({ terrainStampPrompt: stamps }));
vi.mock("@/lib/ek/ai/user-client.server", () => ({
  clientFromRequest: async () => ({
    userId: "owner",
    supabase: {
      rpc: role,
      from: (table: string) => {
        const query = {
          select: () => query,
          eq: () => query,
          in: entries,
          maybeSingle: table === "maps" ? maps : async () => ({ data: { name: "Haven" } }),
        };
        return query;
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
vi.mock("@/lib/ek/ai/openrouter-artwork.server", () => ({
  generateOpenRouterArtwork: provider,
  ArtworkProviderError: Error,
}));

const project = "00000000-0000-4000-8000-000000000001";
const map = {
  id: "00000000-0000-4000-8000-000000000002",
  scale: "region",
  project_id: project,
  realm_id: null,
  image_path: "original.png",
  updated_at: "2030-01-01",
};
const id = "00000000-0000-4000-8000-000000000003";
const tower = {
  id,
  project_id: project,
  realm_id: null,
  type: "landmark",
  name: "Old watchtower",
  summary: "Basalt walls",
  is_secret: false,
  updated_at: "2030-01-01",
  properties: [
    { key: "Appearance", value: "Sandstone gate" },
    { key: "Secret", value: "Hidden key" },
  ],
};
function moved() {
  return commitPatch(
    map,
    4096,
    2048,
    [{ entryId: id, before: [0.97, 0.2], after: [0.04, 0.45] }],
    [tower],
  );
}

it("keeps distant old and new sites inside one reference, preserving original map proportions", () => {
  const { patch, x, y, spanX, spanY, outW, outH } = moved();
  expect(spanX / spanY).toBeCloseTo(outW / outH);
  expect(x + patch.erase[0].point[0] * spanX).toBeCloseTo(0.97 * 4096);
  expect(y + patch.draw[0].point[1] * spanY).toBeCloseTo(0.45 * 2048);
  expect(patch.radius * spanX).toBeLessThan(120);
  expect(patch.crop).toEqual({
    x0: x / 4096,
    y0: y / 2048,
    x1: (x + spanX) / 4096,
    y1: (y + spanY) / 2048,
  });
  expect(patch.crop!.y0).toBeLessThan(0);
  expect(patch.crop!.y1).toBeGreaterThan(1);
  expect(JSON.stringify(patch)).not.toContain("Hidden key");
});
it("crops small changes, suppresses redundant erasure and retains only nearby unchanged sites", () => {
  const { patch, spanX } = commitPatch(
    map,
    2048,
    2048,
    [{ entryId: id, before: [0.1, 0.2], after: [0.1, 0.2] }],
    [tower],
    [
      { entryId: id, point: [0.1, 0.2] },
      { entryId: id, point: [0.14, 0.21] },
      { entryId: id, point: [0.95, 0.1] },
    ],
  );
  expect(spanX).toBeLessThan(1024);
  expect(patch.erase).toHaveLength(0);
  expect(patch.keep).toHaveLength(1);
});
it("can remove a former site without forwarding hidden or deleted lore", () => {
  const { patch } = commitPatch(
    map,
    2048,
    2048,
    [{ entryId: id, before: [0, 1] }],
    [{ ...tower, is_secret: true }],
  );
  expect(JSON.stringify(patch)).not.toContain(id);
  const prompt = commitPatchPrompt(map, patch, []);
  expect(prompt).toContain("former site");
  expect(prompt).not.toContain(tower.name);
});
it("excludes private, draft, distant, or nonphysical lore", () => {
  for (const item of [
    { ...tower, is_secret: true },
    { ...tower, properties: [{ key: "_canon_status", value: "draft" }] },
    { ...tower, project_id: "another" },
    { ...tower, type: "character" },
  ]) {
    expect(() => commitPatch(map, 2048, 2048, [{ entryId: id, after: [1, 1] }], [item])).toThrow();
  }
});

const town = {
  ...tower,
  type: "settlement",
  name: "Glenhaven",
  properties: [{ key: "Diameter (km)", value: "12" }],
};
function stamp(scale: string, span_km: number) {
  const target = { ...map, scale, span_km, width: 4096 };
  const { patch, spanX } = commitPatch(
    target,
    4096,
    2048,
    [{ entryId: id, after: [0.5, 0.5] }],
    [town],
  );
  return { prompt: commitPatchPrompt(target, patch, [town]), radius: patch.radius * spanX, spanX };
}

it.each([
  ["world", 40000],
  ["continent", 7000],
] as const)(
  "keeps a %s settlement in proportion even inside a small reference crop",
  (scale, km) => {
    const { prompt, radius, spanX } = stamp(scale, km);
    const record = JSON.parse(prompt.split("\n").at(-1)!).draw[0];
    expect(record.footprint).toMatchObject({ diameterKm: 12, source: "recorded width" });
    expect(record.footprint.pixels).toBeCloseTo((12 * 4096) / km, 2);
    expect(record.footprint.cropDiameterPercent).toBeCloseTo((100 * 12 * 4096) / km / spanX, 2);
    expect(prompt).toContain(mapScalePrompt(scale, km, 4096));
    expect(prompt).toContain("full original map");
    expect(prompt).toContain("Glenhaven");
    expect(prompt).not.toContain("streets and approaches");
    expect(prompt).toContain("flat grey padding");
    expect(prompt).toContain("Never invent islands");
    expect(radius).toBeLessThanOrEqual(4096 * 0.002 + 1e-6);
  },
);

it("reserves street detail for local artwork and leaves room for restoring larger former sites", () => {
  const regional = stamp("region", 600);
  const close = stamp("settlement", 8);
  expect(regional.prompt).not.toContain("streets and approaches");
  expect(close.prompt).toContain("streets and approaches");
  expect(close.radius).toBeGreaterThan(regional.radius);
  const target = { ...map, scale: "world" };
  const { patch, spanX } = commitPatch(
    target,
    4096,
    2048,
    [{ entryId: id, before: [0.2, 0.3] }],
    [town],
  );
  expect(patch.radius * spanX).toBeCloseTo(2048 * 0.015);
  expect(commitPatchPrompt(target, patch, [town])).toContain("Do not add any new sites");
});

it("leaves missing-size and subpixel towns on pins and still removes obsolete artwork", () => {
  const world = { ...map, scale: "world", width: 4096 };
  for (const item of [
    { ...town, properties: [] },
    { ...town, properties: [{ key: "Diameter (km)", value: "2" }] },
  ]) {
    expect(() =>
      commitPatch(world, 4096, 2048, [{ entryId: id, after: [0.5, 0.5] }], [item]),
    ).toThrow(/one map pixel/);
    const { patch } = commitPatch(
      world,
      4096,
      2048,
      [{ entryId: id, before: [0.5, 0.5], after: [0.5, 0.5] }],
      [item],
    );
    expect(patch.draw).toHaveLength(0);
    expect(patch.erase).toHaveLength(1);
    expect(commitPatchPrompt(world, patch, [item])).toContain("Do not add any new sites");
    const legacy = commitPatch(
      world,
      4096,
      2048,
      [{ entryId: id, after: [0.5, 0.5] }],
      [town],
    ).patch;
    expect(() => commitPatchPrompt(world, legacy, [item])).toThrow(/one map pixel/);
  }
});

it("omits unresolved towns in a mixed patch without altering a keep guide", () => {
  const world = { ...map, scale: "world", width: 4096 };
  const pin = { ...town, properties: [], id: "00000000-0000-4000-8000-000000000004" };
  const existing = { ...town, id: "00000000-0000-4000-8000-000000000005" };
  const lore = [tower, pin, existing];
  const { patch } = commitPatch(
    world,
    4096,
    2048,
    [
      { entryId: id, after: [0.5, 0.5] },
      { entryId: pin.id, after: [0.2, 0.3] },
    ],
    lore,
    [{ entryId: existing.id, point: [0.501, 0.5] }],
  );
  expect(patch.draw.map((m) => m.subject.entryId)).toEqual([id]);
  expect(patch.keep.map((m) => m.subject.entryId)).toEqual([existing.id]);
  expect(commitPatchPrompt(world, patch, lore)).toContain("Do not add any settlements");
});

function request(patch: unknown = moved().patch) {
  const form = new FormData();
  const png =
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9Wl6T7sAAAAASUVORK5CYII=";
  form.set(
    "image",
    new Blob([Uint8Array.from(atob(png), (c) => c.charCodeAt(0))], { type: "image/png" }),
    "crop.png",
  );
  for (const [field, value] of Object.entries({
    project_id: project,
    map_id: map.id,
    kind: "lore-commit",
    style_ref: "builtin:parchment",
    size: "1536x1024",
    basis_image_path: map.image_path,
    basis_updated_at: map.updated_at,
    lore_patch: JSON.stringify(patch),
  }))
    form.set(field, value);
  return new Request("https://example.org/api/generate-map", { method: "POST", body: form });
}
beforeEach(() => {
  vi.resetAllMocks();
  vi.stubEnv("OPENROUTER_API_KEY", "test");
  role.mockResolvedValue({ data: true });
  maps.mockResolvedValue({ data: map });
  entries.mockResolvedValue({ data: [tower] });
  tier.mockResolvedValue(2);
  stamps.mockResolvedValue("");
  reserve.mockResolvedValue("ledger");
  provider.mockResolvedValue(new Response("ok"));
});
afterEach(() => {
  vi.unstubAllEnvs();
});

it("bills one standard map for a move and resolves permitted facts on the server", async () => {
  expect((await handleMapArtworkRequest(request())).status).toBe(200);
  expect(reserve).toHaveBeenCalledExactlyOnceWith("owner", "map", "lite");
  const prompt = provider.mock.calls[0][1];
  for (const value of ["R1", "A1", "Old watchtower", "Sandstone gate"])
    expect(prompt).toContain(value);
  expect(prompt).not.toContain("Hidden key");
});
it("checks the placed town against server lore and the active map resolution before charging", async () => {
  const world = { ...map, scale: "world", width: 1024, height: 512, span_km: 40000 };
  const { patch } = commitPatch(world, 4096, 2048, [{ entryId: id, after: [0.5, 0.5] }], [town]);
  entries.mockResolvedValue({ data: [town] });
  maps.mockResolvedValueOnce({ data: world });
  expect((await handleMapArtworkRequest(request(patch))).status).toBe(409);
  expect(reserve).not.toHaveBeenCalled();
  maps.mockResolvedValueOnce({ data: { ...world, width: 4096, height: 2048 } });
  expect((await handleMapArtworkRequest(request(patch))).status).toBe(200);
  expect(provider.mock.calls[0][1]).toContain('"diameterKm":12');
  expect(reserve).toHaveBeenCalledOnce();
});

it("blocks malformed, stale, hidden and unauthorised requests before billing", async () => {
  expect(
    (await handleMapArtworkRequest(request({ ...moved().patch, draw: [{ point: [2, 1] }] })))
      .status,
  ).toBe(400);
  maps.mockResolvedValueOnce({ data: { ...map, updated_at: "later" } });
  expect((await handleMapArtworkRequest(request())).status).toBe(409);
  entries.mockResolvedValueOnce({ data: [{ ...tower, is_secret: true }] });
  expect((await handleMapArtworkRequest(request())).status).toBe(409);
  tier.mockResolvedValueOnce(1);
  expect((await handleMapArtworkRequest(request())).status).toBe(403);
  role.mockResolvedValueOnce({ data: false });
  expect((await handleMapArtworkRequest(request())).status).toBe(403);
  expect(provider).not.toHaveBeenCalled();
  expect(reserve).not.toHaveBeenCalled();
});

it("keeps saved scenery inside the registered lore crop including its padding", async () => {
  const { patch } = moved();
  stamps.mockResolvedValue("Forest 0.18,0.21");
  expect((await handleMapArtworkRequest(request(patch))).status).toBe(200);
  expect(stamps).toHaveBeenCalledExactlyOnceWith(
    expect.objectContaining({ rpc: role }),
    project,
    map.id,
    patch.crop,
  );
  expect(provider.mock.calls[0][1]).toContain("Forest 0.18,0.21");
  expect(provider.mock.calls[0][1]).toContain("Do not add any settlements");
  expect(provider.mock.calls[0][1]).toContain("only within the authorised edit discs");
});

it("accepts legacy lore patches without guessing their crop, rejects inconsistent bounds", async () => {
  const { crop, ...legacy } = moved().patch;
  expect((await handleMapArtworkRequest(request(legacy))).status).toBe(200);
  const invalid = { ...legacy, crop: { ...crop, x0: 0.5 } };
  expect((await handleMapArtworkRequest(request(invalid))).status).toBe(400);
  expect(stamps).not.toHaveBeenCalled();
  expect(reserve).toHaveBeenCalledTimes(1);
});

async function areaRequest(kind: "region" | "refresh", crop?: unknown) {
  const body = await request().formData();
  body.delete("lore_patch");
  body.set("kind", kind);
  body.set("terrain_stamps", "Forged settlement");
  if (crop) body.set("crop", JSON.stringify(crop));
  if (kind === "region")
    body.set(
      "detail_context",
      JSON.stringify({
        version: 1,
        anchors: [],
        subject: [],
        omitted: 0,
        registeredPhysical: false,
        geography: {
          setting: "unknown",
          elevationM: null,
          latitude: null,
          meanTemperatureC: null,
          coastKm: null,
          riverKm: null,
          lakeKm: null,
        },
      }),
    );
  return new Request("https://example.org/api/generate-map", { method: "POST", body });
}

it("requests saved stamps for a crop even without town anchors and ignores client stamp text", async () => {
  const crop = { x0: 0.3, y0: 0.2, x1: 0.65, y1: 0.7 };
  stamps.mockResolvedValue("Cave 0.4,0.9");
  expect((await handleMapArtworkRequest(await areaRequest("region", crop))).status).toBe(200);
  expect(stamps).toHaveBeenCalledExactlyOnceWith(
    expect.objectContaining({ rpc: role }),
    project,
    map.id,
    crop,
  );
  const prompt = provider.mock.calls[0][1];
  expect(prompt).toContain("Cave 0.4,0.9");
  expect(prompt).toContain("No eligible settlement placements");
  expect(prompt).not.toContain("Forged settlement");
});

it("uses the full checked parent for a refresh", async () => {
  maps.mockResolvedValue({ data: { ...map, width: 1536, height: 1024, span_km: 1500 } });
  stamps.mockResolvedValue("Rocks 0.1,0.7");
  expect((await handleMapArtworkRequest(await areaRequest("refresh"))).status).toBe(200);
  expect(stamps).toHaveBeenCalledExactlyOnceWith(
    expect.objectContaining({ rpc: role }),
    project,
    map.id,
  );
  const prompt = provider.mock.calls[0][1];
  expect(prompt).toContain("Rocks 0.1,0.7");
  expect(prompt).toContain("No eligible towns");
  expect(prompt).not.toContain("Forged settlement");
});

it("rejects invalid crop coordinates and failed stamp reads before billing", async () => {
  const crop = { x0: 0.3, y0: 0.2, x1: 0.65, y1: 0.7 };
  expect(
    (await handleMapArtworkRequest(await areaRequest("region", { ...crop, y0: 1 }))).status,
  ).toBe(400);
  expect(stamps).not.toHaveBeenCalled();
  stamps.mockRejectedValue(new Error("unavailable"));
  expect((await handleMapArtworkRequest(await areaRequest("region", crop))).status).toBe(409);
  expect(reserve).not.toHaveBeenCalled();
  expect(provider).not.toHaveBeenCalled();
});
