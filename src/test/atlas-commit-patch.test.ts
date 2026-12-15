// @vitest-environment node
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { commitPatch, commitPatchPrompt } from "@/lib/ek/ai/atlas-commit-patch";
import { handleMapArtworkRequest } from "@/lib/ek/ai/map-artwork-request.server";

const { role, reserve, refund, provider, maps, entries, tier } = vi.hoisted(() => ({
  role: vi.fn(),
  reserve: vi.fn(),
  refund: vi.fn(),
  provider: vi.fn(),
  maps: vi.fn(),
  entries: vi.fn(),
  tier: vi.fn(),
}));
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

function request(patch: unknown = moved().patch) {
  const form = new FormData();
  const png =
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9Wl6T7sAAAAASUVORK5CYII=";
  form.set(
    "image",
    new Blob([new Uint8Array(Buffer.from(png, "base64"))], { type: "image/png" }),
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
