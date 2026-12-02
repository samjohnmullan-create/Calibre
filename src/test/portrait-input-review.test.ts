// @vitest-environment node
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { handleArtworkRequest } from "@/lib/ek/ai/artwork-request.server";
import { TENCENT_IMAGE_MODEL } from "@/lib/ek/ai/cloud-artwork-models";

const { rpc, loadReferences, reserveCoins } = vi.hoisted(() => ({
  rpc: vi.fn(async () => ({ data: true, error: null })),
  loadReferences: vi.fn(),
  reserveCoins: vi.fn(),
}));
const project = "00000000-0000-4000-8000-000000000001";
const entry = "00000000-0000-4000-8000-000000000002";
const requestId = "00000000-0000-4000-8000-000000000003";
const facePath = project + "/gallery/face.png";
const stylePath = project + "/gallery/lighting.png";
const posePath = project + "/gallery/pose.png";
const lore = {
  name: "Iria", type: "character", summary: "An archivist", body_text: "Iria has a white streak over her left temple.",
  properties: [{ key: "Eye colour", value: "Copper" }, { key: "Sex", value: "Female" }], cover_path: facePath,
};
vi.mock("@/lib/ek/ai/user-client.server", () => ({
  clientFromRequest: async () => ({ userId: "owner", supabase: {
    rpc,
    from: (table: string) => {
      const query = {
        select: () => query, eq: () => query, in: () => query, order: () => query,
        limit: async () => ({ data: [], error: null }),
        maybeSingle: async () => ({ data: table === "lore_entries" ? lore : null, error: null }),
      };
      return query;
    },
  } }),
}));
vi.mock("@/lib/ek/ai/artwork-reference.server", () => ({
  loadArtworkReferences: loadReferences, appendSpeciesReferences: vi.fn(), applyArtworkFaceCrop: vi.fn(),
}));
vi.mock("@/lib/ek/ai/visual-lore.server", () => ({
  loadVisualSpecies: async () => ({
    name: "Sablekin", type: "species", properties: [{ key: "Covering", value: "Fine black fur" }],
  }),
}));
vi.mock("@/lib/ek/ai/coins.server", () => ({ reserveCoins }));
vi.mock("@/lib/ek/ai/visual-guide.server", () => ({
  loadVisualGuide: () => ({ path: "inline", label: "Standing pose", kind: "pose", image: new Blob(["pose"], { type: "image/jpeg" }) }),
}));

function request(options: Record<string, unknown>) {
  return new Request("https://calibreco.com.au/api/generate-artwork", {
    method: "POST",
    body: JSON.stringify({
      project_id: project, entry_id: entry, reviewInputs: true, cloudModel: TENCENT_IMAGE_MODEL,
      tencent: { referenceMode: "identity", aspectRatio: "2:3" }, cloudResolution: "2K",
      portrait: { preset: "studio", framing: "full body", pose: "side profile", expression: "determined", wardrobe: "Dark wool cloak" },
      cloudReferencePaths: [facePath], styleReferencePath: stylePath,
      ...options,
    }),
  });
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubEnv("OPENROUTER_API_KEY", "mock");
  vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "mock");
  loadReferences.mockImplementation(async (_client, _project, _entry, _lore, _exclude, selection) =>
    selection.paths.map((path: string) => ({ path, label: path === facePath ? "Face" : path === posePath ? "Saved stance" : "Lighting study",
      image: new Blob(["image"], { type: "image/png" }),
    })));
});
afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); });

it("reviews the compiled portrait and its separate identity, style and pose inputs without charging", async () => {
  const send = vi.fn();
  vi.stubGlobal("fetch", send);
  const response = await handleArtworkRequest(request({ visualGuide: { kind: "pose", jpeg: "AAAAAAAAAAAAAAAA" } }));
  expect(response.status).toBe(200);
  expect(response.headers.get("Cache-Control")).toContain("no-store");
  const preview = await response.json();
  expect(preview).toMatchObject({
    model: TENCENT_IMAGE_MODEL, delivery: "foreground", subject: "Iria",
    appearance: expect.arrayContaining([{ key: "Sex", value: "Female" }]),
    species: "Sablekin", inherited: expect.arrayContaining([{ key: "Covering", value: "Fine black fur" }]),
    outfit: expect.stringContaining("Dark wool cloak"), composition: expect.stringContaining("full body"),
    references: [
      { label: "Face", role: "subject identity only" },
      { label: "Lighting study", role: "lighting, palette and rendering style only" },
      { label: "Standing pose", role: "body pose and geometry only" },
    ],
  });
  expect(preview.prompt).toContain("white streak over her left temple");
  expect(preview.prompt).toContain("Full-length photographic shot");
  expect(preview.prompt).toContain("The selected art medium and explicit creator direction take precedence.");
  expect(JSON.stringify(preview)).not.toContain(facePath);
  expect(send).not.toHaveBeenCalled();
  expect(reserveCoins).not.toHaveBeenCalled();
});

it("previews a background portrait without queueing it and rejects a duplicate reference role", async () => {
  const queued = await handleArtworkRequest(request({ background: true, request_id: requestId }));
  expect(queued.status).toBe(200);
  expect(await queued.json()).toMatchObject({ delivery: "background" });
  const conflict = await handleArtworkRequest(request({ styleReferencePath: facePath }));
  expect(conflict.status).toBe(400);
  expect(reserveCoins).not.toHaveBeenCalled();
});


it("uses a saved pose image without also selecting it as identity or style", async () => {
  const reviewed = await handleArtworkRequest(request({ poseReferencePath: posePath }));
  expect(reviewed.status).toBe(200);
  expect((await reviewed.json()).references).toContainEqual({ label: "Saved stance", role: "body pose and geometry only" });
  expect(loadReferences.mock.calls[0][4]).toEqual([stylePath, posePath]);
  const duplicate = await handleArtworkRequest(request({ poseReferencePath: stylePath }));
  expect(duplicate.status).toBe(400);
  expect(reserveCoins).not.toHaveBeenCalled();
});
