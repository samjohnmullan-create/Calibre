import { describe, expect, it } from "vitest";
import { cleanModel, matchesMapArtwork, contourCells, contourPaths, heightAt, heightfield, reliefImage } from "@/lib/ek/elevation";
import { childLatitudes, equatorY } from "@/lib/ek/climate";

const model = cleanModel({ lowlandM: 100, peaks: [{ x: 0.5, y: 0.5, m: 4000, r: 0.05, name: "Spire" }], ridges: [{ pts: [[0.1, 0.1], [0.3, 0.1]], m: 2000, w: 0.02 }], plateaus: [{ pts: [[0.7, 0.7], [0.9, 0.7], [0.9, 0.9], [0.7, 0.9]], m: 900 }] });

describe("elevation", () => {
  it("projects a northern child into its parent's latitude band rather than both poles", () => {
    const lat = childLatitudes({ version: 1, north: 90, south: -90 }, [0.2, 0, 0.3, 0, 0.2, 0.1]);
    if (!lat) throw new Error("Missing latitude band");
    expect(lat.north).toBeCloseTo(72);
    expect(lat.south).toBeCloseTo(36);
    expect(equatorY(lat)).toBeNull();
  });
  it("never reuses another map's terrain or the previous artwork's terrain", () => {
    const terrain = cleanModel({ ...model, sourceImagePath: "project/maps/new/v1.webp" });
    expect(matchesMapArtwork(terrain, "project/maps/new/v1.webp")).toBe(true);
    expect(matchesMapArtwork(terrain, "project/maps/old/v1.webp")).toBe(false);
    expect(matchesMapArtwork(terrain, "project/maps/new/v2.webp")).toBe(false);
  });
  it("keeps legacy first-image data but does not apply it to a replacement", () => {
    expect(matchesMapArtwork(model, "project/maps/map/v1.webp")).toBe(true);
    expect(matchesMapArtwork(model, "project/maps/map/v2.webp")).toBe(false);
  });
  it("flat relief preserves the supplied elevation color without background tinting", () => {
    const px = reliefImage(new Float32Array([100, 100, 100, 100]), new Uint8Array([1, 1, 1, 1]), 2, 2, 1000, [[0, [20, 118, 180]], [1000, [20, 118, 180]]]);
    expect(Array.from(px.slice(0, 4))).toEqual([20, 118, 180, 255]);
  });
  it("interpolates contour crossings and excludes water edges", () => {
    const hf = new Float32Array([0, 1000, 0, 1000]);
    expect(contourPaths(hf, new Uint8Array([1, 1, 1, 1]), 2, 2, 500).minor).toContain("M1.00,0.50L1.00,1.50");
    expect(contourPaths(hf, new Uint8Array([0, 1, 1, 1]), 2, 2, 500)).toEqual({ major: "", minor: "" });
  });
  it("peak summit reaches its stated height", () => expect(heightAt(model, 0.5, 0.5)).toBeCloseTo(4000, 0));
  it("far from features is lowland", () => expect(heightAt(model, 0.5, 0.95)).toBeCloseTo(100, 0));
  it("ridge crest hits its height", () => expect(heightAt(model, 0.2, 0.1)).toBeCloseTo(2000, 0));
  it("plateau interior is at least its height", () => expect(heightAt(model, 0.8, 0.8)).toBeGreaterThanOrEqual(900));
  it("clamps silly altitudes", () => expect(cleanModel({ peaks: [{ x: 2, y: -1, m: 99999, r: 9, name: "" }] }).peaks[0]).toMatchObject({ x: 1, y: 0, m: 9000, r: 0.5 }));
  it("water cells stay at sea level and transparent", () => {
    const mask = new Uint8Array([0, 1, 1, 1]);
    const hf = heightfield(model, mask, 2, 2);
    expect(hf[0]).toBe(0);
    expect(reliefImage(hf, mask, 2, 2, 1000)[3]).toBe(0);
    expect(contourCells(hf, 2, 2, 500).length).toBe(4);
  });
});
