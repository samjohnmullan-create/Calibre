import { describe, it, expect } from "vitest";
import {
  allowed,
  recipe,
  library,
  pattern,
  paintSummary,
} from "../components/ek/atlas/terrain-biomes";
import {
  readDocument,
  filename,
  revision,
} from "../components/ek/atlas/terrain-document";
import { detailWindow } from "../components/ek/atlas/terrain-detail";
import {
  sampleFrame,
  scaleDefaults,
} from "../components/ek/atlas/terrain-scale";
import type { Mark } from "../components/ek/atlas/terrain-lab";
const id = "faa1a161-fa43-40a4-9e10-123456789012";
const m: Mark = {
  kind: "Biome",
  recipe: { ...recipe("Rainforest"), protect: true },
  entry: "north",
  points: [[0.5, 0.7]],
  size: 30,
};
const doc = {
  version: 1,
  project: id,
  name: "Y Tir Mawr",
  source: "ocean",
  history: [m],
  redo: [m],
  hidden: ["Water"],
  scale: scaleDefaults(sampleFrame),
  baseShore: "Automatic",
  satellite: true,
  scene: {
    tilt: 35,
    sun: 135,
    relief: 90,
    hour: 12,
    cycle: false,
    clouds: 32,
    waves: 65,
    foam: 75,
    speed: 100,
  },
};
describe("Terrain Lab saved worlds", () => {
  it("round trips paint metadata, history, visibility and scale", () => {
    expect(readDocument(JSON.parse(JSON.stringify(doc)), id)).toEqual(doc);
    expect(() => readDocument(doc, "different")).toThrow();
    expect(() =>
      readDocument({ ...doc, history: [{ ...m, points: [[2, -1]] }] }, id),
    ).toThrow();
  });
  it("keeps independent revisions even within the same millisecond", () => {
    const a = filename(id, "A / β"),
      b = filename(id, "A / β");
    expect(a).not.toBe(b);
    expect(revision(a)?.name).toBe("A / β");
    expect(revision("../" + a)).toBeNull();
  });
  it("reports the latest visible paint area in square metres", () => {
    const summary = paintSummary(new Uint16Array([1, 0, 1, 1]), [m], 2);
    expect(summary[0].areaM2).toBe(12);
  });
  it("has four deterministic patterns per texture and enforces the surface", () => {
    expect(new Set(library.map((b) => b.name)).size).toBe(40);
    for (const b of library) {
      const variants = [0, 1, 2, 3].map((v) =>
        pattern(b.family, 0.45, 0.4, v, b.density),
      );
      expect(new Set(variants).size).toBe(4);
      expect(allowed(recipe(b.name), 0.3, 10, true)).toBe(b.family === "Water");
    }
    expect(allowed({ ...recipe("Granite"), min: 45 }, 0.2, 0, false)).toBe(
      false,
    );
    expect(allowed({ ...recipe("Meadow"), slope: 15 }, 0.25, 18, false)).toBe(
      false,
    );
  });
  it("clamps detail windows at all map edges and caps memory", () => {
    expect(detailWindow(2048, 1024, 1, 0.5, 0.5)).toBeNull();
    for (const z of [2, 3, 5])
      for (const c of [-1, 0.5, 2]) {
        const b = detailWindow(2048, 1024, z, c, c)!;
        expect(b.factor).toBe(z === 2 ? 2 : 4);
        expect(b.x).toBeGreaterThanOrEqual(0);
        expect(b.y + b.height).toBeLessThanOrEqual(1024);
        expect(b.width * b.factor).toBeLessThanOrEqual(1536);
      }
  });
});
