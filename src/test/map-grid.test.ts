import { describe, expect, it } from "vitest";
import { cellAt, cellCentre, cellRef, clipSegment, gridLegend, liftPoint, mapGrid, parentGridOnChild, parseCell, refRange, resolveGridPoint } from "@/lib/ek/map-grid";
import { rectToAffine, type Pt } from "@/lib/ek/geometry";

describe("map reference grid", () => {
  it("keeps squares roughly square and columns within the alphabet", () => {
    expect(mapGrid(1536, 1024)).toEqual({ cols: 15, rows: 10 });
    expect(mapGrid(1024, 1024)).toEqual({ cols: 13, rows: 13 });
    expect(mapGrid(1024, 1536)).toEqual({ cols: 10, rows: 15 });
    expect(mapGrid(8000, 500).cols).toBe(26);
    expect(mapGrid(null, null)).toEqual({ cols: 13, rows: 13 });
  });
  it("names squares by lettered column and numbered row", () => {
    const g = mapGrid(1536, 1024);
    expect(cellRef(g, [0, 0])).toBe("A1");
    expect(cellRef(g, [0.99, 0.99])).toBe("O10");
    expect(cellRef(g, [1, 1])).toBe("O10");
    expect(cellRef(g, [3.5 / 15, 3.5 / 10])).toBe("D4");
    expect(cellRef(g, [1.2, 0.5])).toBeNull();
    expect(cellAt(g, [Number.NaN, 0.5])).toBeNull();
  });
  it("reads references back, ignoring case and spacing, and rejects squares off the grid", () => {
    const g = mapGrid(1536, 1024);
    expect(parseCell(g, "d4")).toEqual({ col: 3, row: 3 });
    expect(parseCell(g, " D-4 ")).toEqual({ col: 3, row: 3 });
    expect(parseCell(g, "P4")).toBeNull();
    expect(parseCell(g, "D11")).toBeNull();
    expect(parseCell(g, "4D")).toBeNull();
    expect(parseCell(g, null)).toBeNull();
  });
  it("gives the span of squares a shape covers", () => {
    const g = mapGrid(1000, 1000);
    const sq = (x: number, y: number, s: number): Pt[] => [[x, y], [x + s, y], [x + s, y + s], [x, y + s]];
    expect(refRange(g, [[0.01, 0.01]])).toBe("A1");
    expect(refRange(g, sq(2 / 13, 2 / 13, 2 / 13))).toBe("C3–D4");
    expect(refRange(g, sq(2 / 13, 2 / 13, 1 / 13))).toBe("C3");
    expect(refRange(g, sq(-0.5, -0.5, 0.6))).toBe("A1–B2");
    expect(refRange(g, sq(2, 2, 1))).toBeNull();
    expect(refRange(g, [])).toBeNull();
  });
  it("trusts an AI point inside or beside its stated square, otherwise uses the square's centre", () => {
    const g = mapGrid(1000, 1000);
    expect(resolveGridPoint(g, "C3", 2.5 / 13, 2.2 / 13)).toEqual([2.5 / 13, 2.2 / 13]);
    expect(resolveGridPoint(g, "C3", 0.9, 0.9)).toEqual(cellCentre(g, { col: 2, row: 2 }));
    expect(resolveGridPoint(g, "C3", Number.NaN, 2)).toEqual(cellCentre(g, { col: 2, row: 2 }));
    expect(resolveGridPoint(g, "nonsense", 0.4, 0.6)).toEqual([0.4, 0.6]);
    expect(resolveGridPoint(g, "", 4, 0.6)).toBeNull();
  });
  it("describes the grid for a vision model", () => {
    expect(gridLegend(mapGrid(1536, 1024))).toContain("15 columns lettered A–O");
    expect(gridLegend(mapGrid(1536, 1024))).toContain("10 rows numbered 1–10");
  });
});

describe("grid across nested maps", () => {
  const parent = mapGrid(1000, 1000);
  const child = rectToAffine({ x0: 2 / 13, y0: 2 / 13, x1: 4 / 13, y1: 4 / 13 });
  it("lifts a child point to its parent square", () => {
    expect(cellRef(parent, liftPoint([0.25, 0.25], [child])!)).toBe("C3");
    expect(cellRef(parent, liftPoint([0.75, 0.75], [child])!)).toBe("D4");
    expect(liftPoint([0.5, 0.5], [child, null])).toBeNull();
  });
  it("follows several levels up to the world map", () => {
    const town = rectToAffine({ x0: 0.5, y0: 0.5, x1: 1, y1: 1 });
    expect(cellRef(parent, liftPoint([0.5, 0.5], [town, child])!)).toBe("D4");
  });
  it("draws the parent's lines and names across the child", () => {
    const { lines, labels } = parentGridOnChild(parent, child);
    // Child covers C3–D4: the shared line between C and D, and between 3 and 4, plus the four frame edges.
    expect(lines).toHaveLength(6);
    expect(lines.some(([a, b]) => Math.abs(a[0] - 0.5) < 1e-9 && Math.abs(b[0] - 0.5) < 1e-9)).toBe(true);
    expect(labels.map((l) => l.ref).sort()).toEqual(["C3", "C4", "D3", "D4"]);
    expect(labels.find((l) => l.ref === "C3")!.at).toEqual([0.25, 0.25]);
  });
  it("labels the single parent square a small child sits inside", () => {
    const tiny = rectToAffine({ x0: 2.2 / 13, y0: 2.2 / 13, x1: 2.6 / 13, y1: 2.6 / 13 });
    const { lines, labels } = parentGridOnChild(parent, tiny);
    expect(lines).toHaveLength(0);
    expect(labels).toEqual([{ at: [0.5, 0.5], ref: "C3" }]);
  });
  it("clips guide lines to the map frame", () => {
    expect(clipSegment([-1, 0.5], [2, 0.5])).toEqual([[0, 0.5], [1, 0.5]]);
    expect(clipSegment([-1, 2], [2, 2])).toBeNull();
  });
});
