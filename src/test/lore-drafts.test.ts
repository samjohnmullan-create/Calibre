import { describe, expect, it } from "vitest";
import { areaCategory, boundaryWithin, cleanRing, continentDrafts, habitatDrafts, hull, landmassMarks, loreBoundary, newLandOutlines, roughBoundary, spreadPoints } from "@/lib/ek/lore-drafts";
import { clipTo, cutOut, limitPoints } from "@/lib/ek/clip";
import { mapGrid } from "@/lib/ek/map-grid";
import { pointInPolygon, type Pt } from "@/lib/ek/geometry";

const sq = (x: number, y: number, s: number): Pt[] => [[x, y], [x + s, y], [x + s, y + s], [x, y + s]];
const fox = { id: "fox", name: "Moon Fox", type: "fauna", properties: [{ key: "Habitat", value: "Forest" }] };
const lily = { id: "lily", name: "Lily", type: "flora", properties: [{ key: "Habitat", value: "Wetlands" }] };

describe("existing lore boundaries", () => {
  it.each(["continent", "kingdom", "region", "territory"])("accepts an independent %s boundary without modifying its points", (type) => {
    const points = sq(0.1, 0.1, 0.2);
    const before = JSON.stringify(points);
    const result = loreBoundary(type, points);
    expect(result).toEqual(points);
    expect(result).not.toBe(points);
    expect(JSON.stringify(points)).toBe(before);
  });
  it("rejects self-crossing, degenerate and out-of-map borders", () => {
    expect(loreBoundary("region", [[0, 0], [1, 1], [0, 1], [1, 0]])).toBeUndefined();
    expect(loreBoundary("region", [[0, 0], [0.1, 0.1], [0.2, 0.2]])).toBeUndefined();
    expect(loreBoundary("region", sq(-0.1, 0, 0.2))).toBeUndefined();
    expect(loreBoundary("region", [[0, 0], [NaN, 1], [1, 0]])).toBeUndefined();
  });
  it("does not turn fauna markers into borders", () => {
    expect(loreBoundary("fauna", sq(0, 0, 1))).toBeUndefined();
  });
  it("keeps states inside a continent, including a concave coast", () => {
    const parent: Pt[] = [[0, 0], [1, 0], [1, 1], [0.6, 1], [0.6, 0.4], [0.4, 0.4], [0.4, 1], [0, 1]];
    expect(boundaryWithin(sq(0.1, 0.1, 0.2), parent)).toBe(true);
    expect(boundaryWithin([[0.2, 0.8], [0.8, 0.8], [0.5, 0.2]], parent)).toBe(false);
    expect(boundaryWithin(sq(0.9, 0.1, 0.2), parent)).toBe(false);
  });
});

describe("habitat drafts", () => {
  it("places fauna inside an area whose name matches its habitat", () => {
    const d = habitatDrafts([fox, lily], [{ id: "a", geometry: sq(0.1, 0.1, 0.2), lore_entry_id: null, text: "Ashenwood Forest" }], new Set());
    expect(d.map((x) => x.entryId)).toEqual(["fox"]);
    expect(pointInPolygon([d[0]!.x, d[0]!.y], sq(0.1, 0.1, 0.2))).toBe(true);
  });
  it("skips entries already placed", () => {
    expect(habitatDrafts([fox], [{ id: "a", geometry: sq(0, 0, 1), lore_entry_id: null, text: "forest" }], new Set(["fox"]))).toEqual([]);
  });
  it("spreads several pins apart", () => {
    const pts = spreadPoints(sq(0, 0, 1), 3);
    expect(new Set(pts.map((p) => p.join())).size).toBe(3);
  });
});

describe("continent drafts", () => {
  const grid = mapGrid(1000, 1000);
  const area = (id: string, geometry: Pt[], lore: string | null = null) => ({ id, geometry, lore_entry_id: lore, text: "" });
  const big = area("big", sq(0, 0, 0.6));
  const small = area("small", sq(0.7, 0.7, 0.2));
  const entry = (id: string, name: string) => ({ id, name, type: "continent", properties: [] });
  const veyrath = entry("c1", "Veyrath"), ostmere = entry("c2", "Ostmere"), sund = entry("c3", "Sund");

  it("numbers landmasses largest first and skips specks and linked ones", () => {
    const marks = landmassMarks([small, big, area("speck", sq(0.9, 0.1, 0.01)), area("linked", sq(0.62, 0.1, 0.2), "c1")], grid);
    expect(marks.map((m) => [m.n, m.id])).toEqual([[1, "big"], [2, "small"]]);
    expect(marks[0]!.cells).toBe("A1–H8");
    expect(pointInPolygon(marks[0]!.at, big.geometry)).toBe(true);
  });
  it("follows what Spark saw, not size order", () => {
    // The old rule paired the first continent with the largest landmass; here lore says otherwise.
    const marks = landmassMarks([big, small], grid);
    const d = continentDrafts(marks, [veyrath, ostmere], [{ n: 1, continents: [{ entryId: "c2", x: 0.3, y: 0.3 }] }, { n: 2, continents: [{ entryId: "c1", x: 0.8, y: 0.8 }] }], new Set());
    expect(d).toMatchObject([{ entryId: "c2", areaId: "big" }, { entryId: "c1", areaId: "small" }]);
    expect(d.every((x) => !x.geometry && !x.relink)).toBe(true);
  });
  it("never guesses: an unmatched landmass stays unlinked", () => {
    const marks = landmassMarks([big, small], grid);
    expect(continentDrafts(marks, [veyrath, ostmere], [{ n: 1, continents: [{ entryId: "c1", x: 0.3, y: 0.3 }] }], new Set())).toMatchObject([{ entryId: "c1", areaId: "big" }]);
    expect(continentDrafts(marks, [veyrath], [], new Set())).toEqual([]);
  });
  it("uses a continent once and ignores ones already on the map", () => {
    const marks = landmassMarks([big, small], grid);
    const twice = [{ n: 1, continents: [{ entryId: "c1", x: 0.3, y: 0.3 }] }, { n: 2, continents: [{ entryId: "c1", x: 0.8, y: 0.8 }] }];
    expect(continentDrafts(marks, [veyrath], twice, new Set()).map((d) => d.areaId)).toEqual(["big"]);
    expect(continentDrafts(marks, [veyrath], twice, new Set(["c1"]))).toEqual([]);
  });
  it("divides one landmass between continents without changing its coast", () => {
    const marks = landmassMarks([big], grid);
    const before = JSON.stringify(big.geometry);
    // Rough outlines spill over the sea on purpose; each is trimmed to the traced coast.
    const d = continentDrafts(marks, [veyrath, ostmere], [{ n: 1, continents: [
      { entryId: "c1", x: 0.15, y: 0.3, geometry: [[-0.2, -0.2], [0.3, -0.2], [0.3, 0.8], [-0.2, 0.8]] },
      { entryId: "c2", x: 0.45, y: 0.3, geometry: [[0.3, -0.2], [0.9, -0.2], [0.9, 0.8], [0.3, 0.8]] },
    ] }], new Set());
    expect(d.map((x) => x.entryId)).toEqual(["c1", "c2"]);
    expect(d.every((x) => !x.areaId && x.geometry && x.geometry.every((p) => p[0] >= -1e-9 && p[0] <= 0.6 + 1e-9 && p[1] >= -1e-9 && p[1] <= 0.6 + 1e-9))).toBe(true);
    expect(d[0]!.geometry!.every((p) => p[0] <= 0.3 + 1e-9)).toBe(true);
    expect(d[0]!.summary).toContain("Ostmere");
    expect(pointInPolygon([d[1]!.x, d[1]!.y], d[1]!.geometry!)).toBe(true);
    expect(JSON.stringify(big.geometry)).toBe(before);
  });
  it("offers a new name only for continent-sized land nobody claimed", () => {
    const marks = landmassMarks([big, area("isle", sq(0.8, 0.1, 0.08))], grid);
    const d = continentDrafts(marks, [], [{ n: 1, continents: [], name: "Ostmere" }, { n: 2, continents: [], name: "Tiny Rock" }], new Set());
    expect(d).toMatchObject([{ name: "Ostmere", areaId: "big" }]);
    expect(d[0]!.entryId).toBeUndefined();
  });
  it("treats a landmass that already holds continent pieces as taken", () => {
    const piece = area("piece", sq(0.05, 0.05, 0.2), "c1");
    expect(landmassMarks([big, piece], grid)).toEqual([]);
    expect(landmassMarks([big, piece], grid, { recheck: true }).map((m) => m.id)).toEqual(["big"]);
  });
  it("re-checks existing links and drafts only the corrections", () => {
    const wrongBig = area("big", big.geometry, "c1"), rightSmall = area("small", small.geometry, "c3");
    const marks = landmassMarks([wrongBig, rightSmall], grid, { recheck: true });
    const d = continentDrafts(marks, [veyrath, ostmere, sund], [{ n: 1, continents: [{ entryId: "c2", x: 0.3, y: 0.3 }] }, { n: 2, continents: [{ entryId: "c3", x: 0.8, y: 0.8 }] }], new Set(["c1", "c3"]), { recheck: true, pieces: [wrongBig, rightSmall] });
    expect(d).toMatchObject([{ entryId: "c2", areaId: "big", relink: true }]);
    expect(d[0]!.summary).toContain("Currently linked to Veyrath");
  });
});

describe("outlining missing land", () => {
  it("adds only land that is not outlined yet and never traces over existing outlines", () => {
    const mainland = sq(0.1, 0.1, 0.4), island = sq(0.7, 0.7, 0.1);
    // The author reshaped the mainland; a fresh trace of the same land must not be added on top of it.
    const reshaped = sq(0.15, 0.15, 0.3);
    expect(newLandOutlines([mainland, island], [reshaped])).toEqual([island]);
    expect(newLandOutlines([mainland, island], [])).toEqual([mainland, island]);
    // A small piece drawn inside a traced landmass (a divided continent) also counts as outlined.
    expect(newLandOutlines([mainland], [sq(0.2, 0.2, 0.05)])).toEqual([]);
    expect(newLandOutlines([mainland, island], [mainland, island])).toEqual([]);
  });
});

describe("rough outlines", () => {
  it("keeps a simple outline and rescues a crossed one with its hull", () => {
    expect(roughBoundary("region", sq(0.1, 0.1, 0.2))).toEqual(sq(0.1, 0.1, 0.2));
    const bow = roughBoundary("region", [[0, 0], [1, 1], [0, 1], [1, 0]]);
    expect(bow).toHaveLength(4);
    expect(hull([[0, 0], [1, 0], [0.5, 0.5], [1, 1], [0, 1]])).toHaveLength(4);
    expect(roughBoundary("fauna", sq(0, 0, 1))).toBeUndefined();
    expect(roughBoundary("region", [[0, 0], [0.5, 0.5]])).toBeUndefined();
  });
  it("accepts biome outlines on their own layer", () => {
    expect(loreBoundary("biome", sq(0.1, 0.1, 0.2))).toEqual(sq(0.1, 0.1, 0.2));
    expect(areaCategory("biome")).toBe("biomes");
    expect(areaCategory("continent")).toBe("landmass");
    expect(areaCategory("kingdom")).toBe("political");
  });
  it("cleans a traced coastline without demanding it be simple", () => {
    expect(cleanRing([[0, 0], [1.2, 0], [1, 1], [-0.1, 1]])).toEqual([[0, 0], [1, 0], [1, 1], [0, 1]]);
    expect(cleanRing([[0, 0], [0.5, 0.5], [1, 1]])).toBeUndefined();
    expect(cleanRing([[0, 0], [Number.NaN, 1], [1, 0]])).toBeUndefined();
  });
});

describe("trimming borders", () => {
  const land: Pt[] = [[0.2, 0.2], [0.8, 0.2], [0.8, 0.8], [0.2, 0.8]];
  it("cuts an outline to the land it sits on", () => {
    const out = clipTo(sq(0, 0, 0.5), land)!;
    expect(out.every((p) => p[0] >= 0.2 - 1e-9 && p[1] >= 0.2 - 1e-9 && p[0] <= 0.5 + 1e-9 && p[1] <= 0.5 + 1e-9)).toBe(true);
    expect(boundaryWithin(out, land)).toBe(true);
  });
  it("returns nothing when the outline misses the land", () => {
    expect(clipTo(sq(0, 0, 0.1), land)).toBeUndefined();
  });
  it("makes neighbours meet instead of overlapping", () => {
    const b = cutOut(sq(0.4, 0.2, 0.3), [sq(0.2, 0.2, 0.3)]);
    expect(b.every((p) => p[0] >= 0.5 - 1e-9)).toBe(true);
    // A neighbour that would swallow most of it is ignored rather than leaving a sliver.
    expect(cutOut(sq(0.4, 0.2, 0.3), [sq(0.2, 0.1, 0.48)])).toEqual(sq(0.4, 0.2, 0.3));
  });
  it("limits how many points a border keeps", () => {
    const circle: Pt[] = Array.from({ length: 400 }, (_, i) => [0.5 + 0.3 * Math.cos((i / 400) * 2 * Math.PI), 0.5 + 0.3 * Math.sin((i / 400) * 2 * Math.PI)]);
    const out = limitPoints(circle, 60);
    expect(out.length).toBeLessThanOrEqual(60);
    expect(out.length).toBeGreaterThan(12);
  });
});
