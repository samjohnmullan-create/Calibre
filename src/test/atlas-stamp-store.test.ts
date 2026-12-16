// @vitest-environment node
import { QueryClient } from "@tanstack/react-query";
import { beforeEach, expect, it, vi } from "vitest";
import { qk, type Feature, type Layer, type MapRow } from "@/lib/ek/api";
import { stampRotation } from "@/lib/ek/marker-editing";
import { saveMapStamps } from "@/lib/ek/atlas-stamp-store";
import { stampIcon, type StampPlacement } from "@/lib/ek/atlas-stamps";

const { from, insert, insertLayers } = vi.hoisted(() => ({ from: vi.fn(), insert: vi.fn(), insertLayers: vi.fn() }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: { from } }));

const map = {
  id: "map",
  project_id: "world",
  width: 2000,
  height: 1000,
  image_path: "world/maps/map/v1.webp",
  visual_artwork: null,
} as MapRow;
const stamps: StampPlacement[] = [
  { icon: stampIcon("forest", 3), point: [0, 0.8], scale: 0.5 },
  { icon: stampIcon("cave", 1), point: [0.5, 1], scale: 3 },
];
const featureKey = qk.features(map.id);
const old = [{ id: "existing", sort: 8 }] as Feature[];
const layer = (category: string, patch: Partial<Layer> = {}) =>
  ({
    id: category,
    project_id: map.project_id,
    category,
    visible: true,
    locked: false,
    sort: 0,
    name: category,
    ...patch,
  }) as Layer;
let qc: QueryClient;
let artwork: MapRow;
let layers: Layer[];

beforeEach(() => {
  vi.resetAllMocks();
  qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  qc.setQueryData(featureKey, old);
  artwork = map;
  layers = [layer("custom"), layer("natural")];
  insert.mockImplementation((rows: Feature[]) => ({
    select: async () => ({
      data: rows.map((row) => ({ ...row, updated_at: "saved" })).reverse(),
      error: null,
    }),
  }));
  insertLayers.mockImplementation((rows: Layer[]) => ({
    select: async () => {
      const created = rows.map((row) => ({ ...row, visible: true, locked: false }));
      layers.push(...created);
      return { data: created, error: null };
    },
  }));
  from.mockImplementation((table: string) => {
    if (table === "map_features") return { insert };
    if (table === "overlay_layers")
      return {
        select: () => ({ eq: () => ({ order: async () => ({ data: layers, error: null }) }) }),
        insert: insertLayers,
      };
    if (table !== "maps") throw Error("Unexpected table");
    const read = {
      select: () => read,
      eq: () => read,
      single: async () => ({ data: artwork, error: null }),
    };
    return read;
  });
});

it("persists only the new public markers in one request and returns their original order", async () => {
  qc.setQueryData(["childFeatures", "map"], []);
  const saved = await saveMapStamps(qc, map, stamps);
  expect(insert).toHaveBeenCalledOnce();
  expect(saved).toHaveLength(2);
  for (let i = 0; i < saved.length; i++) {
    const stamp = stamps[i];
    expect(saved[i]).toEqual({
      id: expect.any(String),
      project_id: map.project_id,
      map_id: map.id,
      kind: "marker",
      label: null,
      is_secret: false,
      lore_entry_id: null,
      layer_id: "natural",
      geometry: [stamp.point],
      style: { icon: stamp.icon, marker_scale: stamp.scale },
      sort: 9 + i,
      updated_at: "saved",
    });
  }
  expect(saved[0].id).not.toEqual(saved[1].id);
  expect(qc.getQueryData(featureKey)).toEqual([...old, ...saved]);
  expect(qc.getQueryState(["childFeatures", "map"])?.isInvalidated).toBe(true);
});

it("rechecks layers and does not bypass a hidden or locked natural layer", async () => {
  qc.setQueryData(qk.layers(map.project_id), [layer("natural")]);
  layers = [
    layer("natural", { locked: true }),
    layer("natural", { visible: false }),
    layer("custom"),
    layer("natural", { project_id: "other" }),
  ];
  await expect(saveMapStamps(qc, map, stamps)).rejects.toThrow(/unlock/i);
  expect(insert).not.toHaveBeenCalled();
});

it("uses a suitable unlocked fallback on older maps and never writes to fog or settlements", async () => {
  layers = [layer("fog"), layer("settlements"), layer("biomes", { locked: true }), layer("custom")];
  expect((await saveMapStamps(qc, map, stamps))[0].layer_id).toBe("custom");
  layers = [layer("fog"), layer("settlements")];
  expect((await saveMapStamps(qc, map, stamps))[0].layer_id).toBeNull();
});

it("refuses stale base images, dimensions and active visual revisions", async () => {
  const id = "0b73dfbc-67cf-4363-8d23-ceae4be69c26";
  const visual_artwork = {
    version: 1,
    basis: map.image_path,
    active: id,
    revisions: [
      {
        id,
        path: "world/maps/map/visual-" + id + ".webp",
        kind: "terrain",
        createdAt: "2026-12-15T00:00:00Z",
        width: 2000,
        height: 1000,
        children: [],
      },
    ],
  };
  for (const changed of [{ image_path: "other.webp" }, { width: 1024 }, { visual_artwork }]) {
    artwork = { ...map, ...changed };
    await expect(saveMapStamps(qc, map, stamps)).rejects.toThrow(/artwork/);
  }
  expect(insert).not.toHaveBeenCalled();
});

it("rejects unknown artwork, invalid scales and positions, and oversized batches before any write", async () => {
  for (const patch of [
    { icon: "https://bad.example/user.png" },
    { icon: stampIcon("cave", 4) },
    { rotation: NaN },
    { rotation: -15 },
    { rotation: 360 },
    { rotation: 22.5 },
    { scale: NaN },
    { scale: 0.4 },
    { scale: 3.1 },
    { point: [0, Infinity] },
    { point: Array(2) },
    { point: [0, 1.1] },
  ]) {
    const entry = { ...stamps[1], ...patch } as StampPlacement;
    await expect(saveMapStamps(qc, map, [stamps[0], entry])).rejects.toThrow();
  }
  await expect(saveMapStamps(qc, map, [])).rejects.toThrow();
  await expect(saveMapStamps(qc, map, Array(201).fill(stamps[1]))).rejects.toThrow();
  expect(from).not.toHaveBeenCalled();
});

it("never adds unconfirmed or denied inserts to the local marker list", async () => {
  insert.mockReturnValueOnce({
    select: async () => ({ data: null, error: { message: "Access denied" } }),
  });
  await expect(saveMapStamps(qc, map, stamps)).rejects.toThrow("Access denied");
  expect(qc.getQueryData(featureKey)).toEqual(old);
  insert.mockReturnValueOnce({ select: async () => ({ data: [], error: null }) });
  await expect(saveMapStamps(qc, map, stamps)).rejects.toThrow("confirm");
  expect(qc.getQueryData(featureKey)).toEqual(old);
  expect(qc.getQueryState(featureKey)?.isInvalidated).toBe(true);
});

it("keeps an angled bridge in place through persistence and treats old stamps as unrotated", async () => {
  const [bridge, original] = await saveMapStamps(qc, map, [
    { ...stamps[0], icon: stampIcon("bridge", 1), rotation: 75 },
    stamps[1],
  ]);
  expect(bridge.geometry).toEqual([stamps[0].point]);
  expect(stampRotation(bridge.style)).toBe(75);
  expect(stampRotation(original.style)).toBe(0);
  expect(stampRotation({ stamp_rotation: "rotate(20)" })).toBe(0);
});

it("gives each satellite landform family a persistent separate layer and reuses it", async () => {
  const satellite: StampPlacement[] = [
    { ...stamps[0], icon: stampIcon("riverdelta", 0) },
    { ...stamps[1], icon: stampIcon("karst", 1) },
    { ...stamps[0], icon: stampIcon("riverdelta", 3) },
    stamps[0],
  ];
  const saved = await saveMapStamps(qc, map, satellite);
  expect(insertLayers).toHaveBeenCalledOnce();
  const [delta, karst] = insertLayers.mock.calls[0][0] as Layer[];
  expect(delta.name).toBe("Satellite · River deltas");
  expect(karst.name).toBe("Satellite · Karst formations");
  expect(saved.map((row) => row.layer_id)).toEqual([delta.id, karst.id, delta.id, "natural"]);
  expect((await saveMapStamps(qc, map, [satellite[1]]))[0].layer_id).toBe(karst.id);
  expect(insertLayers).toHaveBeenCalledOnce();
  layers = layers.map((row) => row.id === delta.id ? { ...row, locked: true } : row);
  await expect(saveMapStamps(qc, map, [satellite[0]])).rejects.toThrow(/unlock.*Satellite/);
  expect(insertLayers).toHaveBeenCalledOnce();
});
