// @vitest-environment node
import { afterEach, expect, it, vi } from "vitest";
import {
  drawReliefPixels,
  loadDrawGeography,
  paintPhysicalGuide,
} from "@/lib/ek/ai/atlas-draw-relief";
import { DRAW_BRUSH_COLOURS, drawFrame } from "@/lib/ek/ai/atlas-draw-palette";
import { cleanModel } from "@/lib/ek/elevation";
import { encodeSculpt } from "@/lib/ek/sculpt-grid";
import { blankAssetPath } from "@/lib/ek/atlas-blank";
import { landDigest, type DrawLand } from "@/lib/ek/atlas-drawing";
import { prepareDrawLand } from "@/lib/ek/ai/atlas-draw-request.server";

const reads = vi.hoisted(() => ({ loadElevation: vi.fn(), loadWater: vi.fn() }));
vi.mock("@/lib/ek/map-files", () => reads);
afterEach(() => {
  vi.unstubAllGlobals();
  vi.resetAllMocks();
});

const mapId = "00000000-0000-4000-8000-000000000001";
const src = blankAssetPath("project", mapId, "image/png");
const map = { id: mapId, project_id: "project", image_path: src };
const land: DrawLand = {
  id: "00000000-0000-4000-8000-000000000002",
  name: "Vale",
  ring: [
    [0.17, 0.66],
    [0.33, 0.66],
    [0.33, 0.84],
    [0.17, 0.84],
  ],
  strokes: [
    {
      brush: "river",
      width: 0.01,
      points: [
        [0.2, 0.68],
        [0.24, 0.72],
      ],
    },
    { brush: "erase", width: 0.01, points: [[0.22, 0.7]] },
    { brush: "beach", width: 0.04, points: [[0.25, 0.75]] },
  ],
};
const river = {
  name: "River",
  pts: [
    [0.25, 0.75],
    [0.31, 0.78],
  ],
};
const water = { sourceImagePath: src, lakes: [], rivers: [river] };
const elevation = cleanModel({ sourceImagePath: src, lowlandM: 120 });

it("uses matching saved elevation and water, excluding older artwork and failing reads before rendering", async () => {
  reads.loadWater.mockResolvedValue(water);
  reads.loadElevation.mockResolvedValue(elevation);
  expect(await loadDrawGeography(map)).toEqual({ elevation, water });
  expect(reads.loadElevation).toHaveBeenCalledWith("project/elevation/" + mapId + ".json");
  expect(reads.loadWater).toHaveBeenCalledWith("project/hydrology/" + mapId + ".json");
  expect(await loadDrawGeography({ ...map, image_path: "other" })).toEqual({
    elevation: null,
    water: null,
  });
  reads.loadElevation.mockRejectedValueOnce(Error("Unavailable"));
  await expect(loadDrawGeography(map)).rejects.toThrow("Unavailable");
});

it("registers sculpted heights to an off-centre crop and preserves the underlying anchors", () => {
  const size = 100;
  const offsets = new Float32Array(size * size);
  for (let y = 73; y < 77; y++) for (let x = 23; x < 27; x++) offsets[y * size + x] = 3200;
  const model = { ...elevation, sculpt: encodeSculpt(offsets, size, size) };
  const before = drawReliefPixels(elevation, land, 40000, 40, 20);
  const after = drawReliefPixels(model, land, 40000, 40, 20);
  const sample = (rgba: Uint8ClampedArray, x: number, y: number) =>
    rgba.slice((y * 40 + x) * 4, (y * 40 + x + 1) * 4);
  expect(sample(after, 20, 10)).not.toEqual(sample(before, 20, 10));
  expect(sample(after, 7, 10)).toEqual(sample(before, 7, 10));
  expect(sample(after, 20, 10)[3]).toBe(255);
  expect(model.peaks).toEqual([]);
});

it("clips the relief and draws saved water after overlapping paint and erasure", () => {
  const pattern = { setTransform: vi.fn() };
  const widths: number[] = [];
  const base = {
    fillRect: vi.fn(),
    beginPath: vi.fn(),
    moveTo: vi.fn(),
    lineTo: vi.fn(),
    stroke: vi.fn(),
    lineWidth: 0,
    canvas: { width: 1024 },
  };
  vi.stubGlobal("document", { createElement: () => ({ getContext: () => base }) });
  const guide = {
    canvas: { width: 2048, height: 1024 },
    save: vi.fn(),
    translate: vi.fn(),
    restore: vi.fn(),
    createPattern: vi.fn(() => pattern),
    beginPath: vi.fn(),
    closePath: vi.fn(),
    clip: vi.fn(),
    fillRect: vi.fn(),
    moveTo: vi.fn(),
    lineTo: vi.fn(),
    stroke: vi.fn(function(this: { lineWidth: number }) { widths.push(this.lineWidth); }),
    fill: vi.fn(),
    arc: vi.fn(),
    strokeStyle: "",
    fillStyle: "",
  };
  paintPhysicalGuide(
    guide as unknown as CanvasRenderingContext2D,
    land,
    {
      elevation: null,
      water: {
        version: 1,
        sourceImagePath: src,
        lakes: [],
        rivers: [
          {
            name: "River",
            width: 0.012,
            pts: [
              [0.25, 0.75],
              [0.31, 0.78],
            ],
          },
          {
            name: "Older course",
            pts: [
              [0.23, 0.74],
              [0.25, 0.75],
            ],
          },
        ],
      },
    },
    null,
  );
  const { x, y, span } = drawFrame(land);
  expect(widths.slice(-2)).toEqual([(0.012 * 1024) / span, 4]);
  expect(base.stroke).not.toHaveBeenCalled();
  expect(guide.moveTo).toHaveBeenCalledWith(0.25 * (2048 / span), 0.75 * (1024 / span));
  expect(guide.fill.mock.invocationCallOrder.at(-1)).toBeLessThan(
    guide.stroke.mock.invocationCallOrder.at(-2)!,
  );
  expect(guide.clip).toHaveBeenCalledTimes(2);
  expect(pattern.setTransform).toHaveBeenCalledWith({
    a: 2,
    d: 2,
    e: x * (2048 / span),
    f: y * (1024 / span),
  });
  expect(guide.translate).toHaveBeenCalledWith(-x * (2048 / span), -y * (1024 / span));
  expect(guide.clip).toHaveBeenCalledBefore(guide.fillRect);
  expect(guide.strokeStyle).toBe(DRAW_BRUSH_COLOURS.river);
  expect(guide.fillStyle).toBe(DRAW_BRUSH_COLOURS.lake);
});

it.each([
  [40000, "Do not enlarge rapids or waterfalls"],
  [120, "abrupt downhill step"],
])("describes the height guide and water at a world width of %i km", async (span_km, warning) => {
  const db = {
    from: (t: string) => {
      const q = {
        select: () => q,
        eq: () => q,
        is: () => q,
        like: () => q,
        order: () => q,
        range: async () => ({data:[]}),
        maybeSingle: () =>
          Promise.resolve({
            data:
              t === "maps"
                ? { ...map, updated_at: "now", scale: "world", width: 3840, height: 1920, span_km }
                : t === "map_features"
                  ? {
                      id: land.id,
                      kind: "area",
                      label: land.name,
                      layer_id: "layer",
                      is_secret: false,
                      geometry: land.ring,
                      style: { atlas_draw: { version: 1, strokes: land.strokes } },
                    }
                  : { visible: true, locked: false, category: "landmass" },
          }),
      };
      return q;
    },
  };
  const form: Record<string, string> = {
    map_id: mapId,
    land_id: land.id,
    basis_updated_at: "now",
    basis_image_path: src,
    land_digest: landDigest(land),
    water_guide: "1",
    relief_guide: "1",
  };
  const result = await prepareDrawLand(db as never, map.project_id, (k) => form[k] ?? "");
  if (result instanceof Response) throw Error(await result.text());
  expect(result.prompt).toContain("incised valleys");
  expect(result.prompt).toContain("Saved watercourses");
  expect(result.prompt).toContain("pale sandy beach visibly distinct");
  expect(result.prompt).toContain("Keep painted beaches visibly sandy");
  expect(result.prompt).toContain(warning);
  expect(result.prompt).toContain("Do not add towns");
  expect(result.mask.type).toBe("image/png");
});
