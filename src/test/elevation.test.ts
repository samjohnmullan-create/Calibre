import { describe, expect, it } from "vitest";
import { cleanModel, matchesMapArtwork, validateElevationLand, terrainGridSize, automaticContourInterval, contourCells, contourPaths, heightAt, heightfield, reliefImage } from "@/lib/ek/elevation";
import { childLatitudes, equatorY, cleanLatitudes } from "@/lib/ek/climate";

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
  it("keeps draft features on this artwork and rejects ranges crossing open water", () => {
    const mask = new Uint8Array(100);
    for (let y = 0; y < 10; y++) {
      for (let x = 0; x < 10; x++) mask[y * 10 + x] = x < 3 || x > 7 ? 1 : 0;
    }
    const terrain = cleanModel({
      sourceImagePath: "project/maps/current/v2.webp",
      peaks: [{ x: 0.15, y: 0.5, m: 2000, r: 0.05, name: "Land" }, { x: 0.5, y: 0.5, m: 5000, r: 0.05, name: "Ocean" }],
      ridges: [{ pts: [[0.1, 0.1], [0.2, 0.8]], m: 1000, w: 0.02 }, { pts: [[0.1, 0.1], [0.9, 0.1]], m: 3000, w: 0.02 }],
      plateaus: [{ pts: [[0.15, 0.1], [0.2, 0.8], [0.9, 0.1]], m: 3000 }],
    });
    const validated = validateElevationLand(terrain, mask, 10, 10);
    expect(validated.peaks.map((peak) => peak.name)).toEqual(["Land"]);
    expect(validated.ridges).toEqual([terrain.ridges[0]]);
    expect(validated.plateaus).toEqual([]);
    expect(validated.sourceImagePath).toBe(terrain.sourceImagePath);
    expect(terrain.peaks).toHaveLength(2);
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
  it("joins crossings along shared cells into a single continuous open line", () => {
    const slope = new Float32Array([0, 750, 0, 750, 0, 750]);
    const { minor } = contourPaths(slope, new Uint8Array(6).fill(1), 2, 3, 500);
    expect(minor).toBe("M1.17,0.50L1.17,1.50L1.17,2.50");
  });
  it("closes an isolated summit and resolves a saddle without crossing its ridges", () => {
    const summit = new Float32Array([0, 0, 0, 0, 1100, 0, 0, 0, 0]);
    expect(contourPaths(summit, new Uint8Array(9).fill(1), 3, 3, 1000).minor)
      .toMatch(/^M[^M]+Z$/);
    const saddle = new Float32Array([700, 0, 0, 700]);
    expect(contourPaths(saddle, new Uint8Array(4).fill(1), 2, 2, 500).minor)
      .toBe("M0.79,0.50L0.50,0.79M1.50,1.21L1.21,1.50");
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


it("bounds terrain raster dimensions while retaining the artwork aspect",()=>{
 expect(terrainGridSize(2048,1024)).toEqual({gw:384,gh:192});
 expect(terrainGridSize(1000,2000)).toEqual({gw:192,gh:384});
 expect(terrainGridSize(100,50000)).toEqual({gw:8,gh:384});
 expect(terrainGridSize(0,0)).toEqual({gw:384,gh:384});
});
it("keeps automatic contour intervals appropriate to the elevation range",()=>{
 expect(automaticContourInterval(30)).toBe(10);
 expect(automaticContourInterval(4000)).toBe(500);
 expect(contourPaths(new Float32Array([0,9000,0,9000]),new Uint8Array(4).fill(1),2,2,1)).toEqual({major:"",minor:""});
});
it("does not create zero-width latitude bands at the poles",()=>{
 expect(cleanLatitudes({north:90,south:90})).toEqual({version:1,north:90,south:89});
 expect(cleanLatitudes({north:-90,south:-90})).toEqual({version:1,north:-89,south:-90});
});
