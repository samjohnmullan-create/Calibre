// @vitest-environment node
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { expect, it, vi } from "vitest";
import { imageSize } from "image-size";
import {
  drawLandSchema,
  landDigest,
  type DrawLand,
  type Brush,
  type Stroke,
} from "@/lib/ek/atlas-drawing";
import { GRAIN_SIZE, PATCHES, mixTerrainGrain, terrainTileSpan } from "@/lib/ek/terrain-grain";
import { scatterDabs } from "@/lib/ek/atlas-scatter";
import { layerRevision } from "@/lib/ek/atlas-layer-model";
import { DRAW_BRUSH_COLOURS, paintLandGuide } from "@/lib/ek/ai/atlas-draw-palette";
import {
  textureUrl,
  renderedPrefix,
  renderTerrain,
  paintTerrainStroke,
} from "@/lib/ek/atlas-textures";

const dot: Stroke = { brush: "forest", points: [[0.25, 0.25]], width: 0.08 };
const swipe: Stroke = {
  ...dot,
  texture: true,
  points: [
    [0.15, 0.23],
    [0.7, 0.62],
  ],
};
const land: DrawLand = {
  id: "884b77ae-197c-4f14-9db9-f9f36de93041",
  name: "Barrow",
  ring: [
    [0.1, 0.1],
    [0.9, 0.1],
    [0.9, 0.9],
    [0.1, 0.9],
  ],
  strokes: [dot, swipe],
};
const sprite = { width: 254 } as HTMLCanvasElement;
const tiles = new Map<Brush, HTMLCanvasElement>([["forest", sprite]]);

function surface(height = 1000) {
  const pattern = { setTransform: vi.fn() };
  const actions: string[] = [];
  const ctx = {
    canvas: { width: height * 2, height },
    save: vi.fn(),
    restore: vi.fn(),
    beginPath: vi.fn(),
    moveTo: vi.fn(),
    lineTo: vi.fn(),
    closePath: vi.fn(),
    clip: () => actions.push("clip"),
    arc: vi.fn(),
    fillRect: () => actions.push("ground"),
    createPattern: vi.fn(() => pattern),
    strokeStyle: "",
    fillStyle: "",
    globalCompositeOperation: "source-over",
    stroke: vi.fn(() => actions.push("stroke")),
    fill: vi.fn(() => actions.push("dot")),
  };
  return { ctx: ctx as unknown as CanvasRenderingContext2D, pattern, actions };
}
it("covers every material with its own trusted, locally bundled texture", () => {
  const hashes = new Set<string>();
  for (const brush of Object.keys(DRAW_BRUSH_COLOURS) as Brush[]) {
    if (brush === "erase") continue;
    const path = textureUrl(brush);
    expect(path).toBe("/atlas-textures/" + brush + ".webp");
    const bytes = readFileSync("public" + path);
    expect(imageSize(bytes)).toMatchObject({ width: 304, height: 304, type: "webp" });
    hashes.add(createHash("sha256").update(bytes).digest("hex"));
    const stroke = { ...swipe, brush };
    expect(drawLandSchema.parse({ ...land, strokes: [stroke] }).strokes[0]).toEqual(stroke);
  }
  expect(hashes.size).toBe(32);
  for (const name of ["erase", "../../some/path", "constructor", "__proto__"])
    expect(textureUrl(name as Brush)).toBeUndefined();
  expect(
    drawLandSchema.safeParse({ ...land, strokes: [{ ...dot, texture: "https://other.invalid" }] })
      .success,
  ).toBe(false);
});

it("keeps old digests valid, detects an edited finish and identifies previously rendered strokes", () => {
  const old = { ...land, strokes: [dot] };
  const hash = layerRevision({ ring: land.ring, strokes: [dot], loreId: null });
  expect(landDigest(old)).toBe(hash);
  expect(landDigest({ ...old, strokes: [{ ...dot, texture: true }] })).not.toBe(hash);
  const long = { ...land, strokes: [dot, ...Array<Stroke>(36).fill(swipe)] };
  for (const n of [0, 1, 2, 18, 36, 37]) {
    const prefix = { ...long, strokes: long.strokes.slice(0, n) };
    expect(renderedPrefix(long, landDigest(prefix))).toBe(n);
  }
  expect(
    renderedPrefix(land, landDigest({ ...old, strokes: [{ ...dot, width: 0.09 }] })),
  ).toBeNull();
  expect(renderedPrefix(land, "bad")).toBeNull();
});

it("locks pattern scale to map height and clips both live and saved strokes to the coast", () => {
  for (const h of [960, 1000]) {
    const live = surface(h),
      saved = surface(h);
    paintTerrainStroke(live.ctx, land, swipe, tiles);
    renderTerrain(saved.ctx, land, tiles);
    expect(saved.actions.slice(0, 3)).toEqual(["clip", "ground", "dot"]);
    expect(saved.actions.filter((a) => a === "dot")).toHaveLength(5);
    expect(saved.actions.filter((a) => a === "stroke")).toHaveLength(5);
    expect(live.actions[0]).toBe("clip");
    expect(saved.pattern.setTransform).toHaveBeenCalledWith({
      a: (h * terrainTileSpan("forest")) / 254,
      d: (h * terrainTileSpan("forest")) / 254,
      b: 0,
      c: 0,
      e: 0,
      f: 0,
    });
    expect(saved.pattern.setTransform.mock.calls).toEqual(live.pattern.setTransform.mock.calls);
    expect(saved.ctx.strokeStyle).toBe(saved.pattern);
  }
});

it("paints additions transparently on finished artwork, erasing back to the image", () => {
  const s = surface();
  renderTerrain(s.ctx, land, tiles, landDigest(land));
  expect(s.actions).toEqual([]);
  renderTerrain(
    s.ctx,
    { ...land, strokes: [...land.strokes, { ...dot, brush: "erase" }] },
    tiles,
    landDigest({ ...land, strokes: [dot] }),
  );
  expect(s.actions).not.toContain("ground");
  expect(s.actions[1]).toBe("stroke");
  expect(s.actions.at(-1)).toBe("dot");
  expect(s.ctx.globalCompositeOperation).toBe("destination-out");
});

it("uses the same semantic colour for a missing tile and the generation guide", () => {
  for (const textured of [true, false]) {
    const { ctx } = surface();
    if (textured) renderTerrain(ctx, land, new Map());
    else paintLandGuide(ctx, land);
    expect(ctx.createPattern).not.toHaveBeenCalled();
    expect(ctx.strokeStyle).toBe(DRAW_BRUSH_COLOURS.forest);
  }
});

it("textures the ground, restores that material on erase and remembers old colour strokes without rewriting them", () => {
  const { ctx, pattern } = surface();
  const original = JSON.stringify(dot);
  const ground = { width: 304 } as HTMLCanvasElement;
  const blank = { ...land, strokes: [] };
  const materials = new Map<Brush, HTMLCanvasElement>([
    ["forest", sprite],
    ["grassland", ground],
  ]);
  renderTerrain(ctx, blank, materials);
  expect(ctx.fillStyle).toBe(pattern);
  expect(ctx.createPattern).toHaveBeenCalledWith(ground, "repeat");
  renderTerrain(ctx, { ...blank, strokes: [dot, { ...dot, brush: "erase" }] }, materials);
  expect(ctx.createPattern).toHaveBeenCalledWith(sprite, "repeat");
  expect(ctx.createPattern).toHaveBeenLastCalledWith(ground, "repeat");
  expect(pattern.setTransform.mock.calls.at(-1)).toEqual(pattern.setTransform.mock.calls[0]);
  expect(JSON.stringify(dot)).toBe(original);
});

it("keeps crisp paint solid and scatter patches identical across preview, saved map and model guide", () => {
  const sharp = surface();
  paintTerrainStroke(sharp.ctx, land, { ...swipe, tip: "crisp" }, tiles);
  expect(sharp.actions).toEqual(["clip", "stroke"]);
  const spray: Stroke = { ...swipe, tip: "scatter" };
  const preview = surface(),
    saved = surface(),
    guide = surface();
  paintTerrainStroke(preview.ctx, land, spray, tiles);
  renderTerrain(saved.ctx, { ...land, strokes: [spray] }, tiles);
  paintLandGuide(guide.ctx, { ...land, strokes: [spray] });
  const arcs = vi.mocked(preview.ctx.arc).mock.calls;
  expect(arcs.length).toBeGreaterThan(12);
  expect(vi.mocked(saved.ctx.arc).mock.calls).toEqual(arcs);
  expect(vi.mocked(guide.ctx.arc).mock.calls).toEqual(arcs);
  expect(preview.actions).toEqual(["clip", "dot"]);
  expect(saved.ctx.fillStyle).toBe(saved.pattern);
  const dabs = scatterDabs(dot);
  for (const {
    point: [x, y],
    radius,
  } of dabs)
    expect(Math.hypot((x - 0.25) * 2, y - 0.25) + radius).toBeLessThanOrEqual(dot.width / 2);
  const long: Stroke = {
    ...spray,
    width: 0.005,
    points: Array.from({ length: 1024 }, (_, i) => [i % 2, 0.5]),
  };
  expect(scatterDabs(long).length).toBeLessThanOrEqual(1536);
});

it("uses finer grain for every material and reserves broad detail for ridges", () => {
  for (const brush of Object.keys(DRAW_BRUSH_COLOURS) as Brush[]) {
    expect(terrainTileSpan(brush)).toBeGreaterThan(0);
    expect(terrainTileSpan(brush)).toBeLessThan(0.16);
  }
  expect(terrainTileSpan("forest")).toBeLessThan(terrainTileSpan("desert"));
  expect(terrainTileSpan("desert")).toBeLessThan(terrainTileSpan("mountain"));
  expect(terrainTileSpan("lake")).toBeLessThan(terrainTileSpan("forest"));
});

it("keeps grain repeatable without duplicating consecutive patches or exposing seams", () => {
  const square = (width: number) =>
    ({ width, height: width, data: new Uint8ClampedArray(width * width * 4) }) as ImageData;
  const source = square(254);
  // A smooth periodic input exposes any abrupt jump across a tile boundary.
  for (let i = 0; i < source.width ** 2; i++) {
    source.data[i * 4] = 128 + 100 * Math.sin((2 * Math.PI * (i % source.width)) / source.width);
    source.data[i * 4 + 1] =
      128 + 100 * Math.cos((2 * Math.PI * Math.floor(i / source.width)) / source.width);
  }
  const bake = () => {
    const tile = square(GRAIN_SIZE),
      edge = square(GRAIN_SIZE / 2);
    mixTerrainGrain(source, tile, edge);
    return { tile: Buffer.from(tile.data), edge: Buffer.from(edge.data) };
  };
  const first = bake(),
    second = bake();
  expect(first.tile.equals(second.tile)).toBe(true);
  expect(first.edge.equals(second.edge)).toBe(true);
  const row = 4 * GRAIN_SIZE;
  const patch = row / PATCHES;
  expect(first.tile.subarray(0, patch).equals(first.tile.subarray(patch, patch * 2))).toBe(false);
  let seam = 0;
  for (let i = 0; i < GRAIN_SIZE; i++) {
    for (const channel of [0, 1]) {
      const x = 4 * i + channel,
        y = row * i + channel;
      seam = Math.max(
        seam,
        Math.abs(first.tile[x] - first.tile[x + row * (GRAIN_SIZE - 1)]),
        Math.abs(first.tile[y] - first.tile[y + row - 4]),
      );
    }
  }
  expect(seam).toBeLessThan(15);
  expect(first.tile.every((v, i) => i % 4 !== 3 || v === 255)).toBe(true);
  expect(first.edge.some((v, i) => i % 4 === 3 && v < 100)).toBe(true);
  expect(first.edge.every((v, i) => i % 4 !== 3 || v > 0)).toBe(true);
});

it.each([0, 25, 75, 100])("matches live, saved and guide falloff for %i%% feather", (feather) => {
  for (const stroke of [dot, swipe, { ...dot, tip: "scatter" as const }]) {
    const sample = { ...stroke, feather };
    const drawing = { ...land, strokes: [sample] };
    const passes = (mode: "live" | "saved" | "guide") => {
      const { ctx } = surface();
      const marks: number[][] = [];
      vi.mocked(ctx.arc).mockImplementation((x, y, r) => {
        marks.push([x, y, r, ctx.globalAlpha]);
      });
      vi.mocked(ctx.stroke).mockImplementation(() => {
        marks.push([ctx.lineWidth / 2, ctx.globalAlpha]);
      });
      if (mode === "live") paintTerrainStroke(ctx, drawing, sample, tiles);
      if (mode === "saved") renderTerrain(ctx, drawing, tiles);
      if (mode === "guide") paintLandGuide(ctx, drawing);
      return marks;
    };
    const marks = passes("live");
    expect(passes("saved")).toEqual(marks);
    expect(passes("guide")).toEqual(marks);
    const count = sample.tip === "scatter" ? scatterDabs(sample).length : 1;
    const outer = marks[0].at(-2)!;
    if (sample.tip !== "scatter") expect(outer).toBe(sample.width * 500);
    let alpha = 0;
    for (let i = 0; i < marks.length; i += count) {
      const radius = marks[i].at(-2)!;
      expect(radius).toBeGreaterThan(0);
      expect(radius).toBeLessThanOrEqual(outer);
      alpha += (1 - alpha) * marks[i].at(-1)!;
    }
    expect(alpha).toBeGreaterThan(0.97);
    if (feather === 0) expect(marks).toHaveLength(count);
    else {
      expect(marks[0].at(-1)).toBeLessThan(0.05);
      if (feather < 100) expect(marks.at(-count)!.at(-2)).toBeCloseTo(outer * (1 - feather / 100));
    }
  }
});
