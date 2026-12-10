import { describe, expect, it } from "vitest";
import { globeMapFit, globeOpticalDetail, initialGlobeView, projectOnGlobe, turnGlobe } from "@/lib/ek/globe";

describe("Atlas globe projection", () => {
  it("fits wide and narrow artwork without stretching or cropping", () => {
    expect(globeMapFit(4096, 2048)).toEqual([1, 1]);
    expect(globeMapFit(1920, 1080)).toEqual([8 / 9, 1]);
    expect(globeMapFit(4096, 1024)).toEqual([1, 0.5]);
  });

  it("projects pins onto the fitted artwork at the same positions as the texture", () => {
    const narrow = projectOnGlobe([0.75, 0.5], initialGlobeView, globeMapFit(1920, 1080));
    const reference = projectOnGlobe([0.5 + 0.25 * 8 / 9, 0.5], initialGlobeView);
    expect(narrow.x).toBeCloseTo(reference.x);
    expect(narrow.depth).toBeCloseTo(reference.depth);
    expect(projectOnGlobe([0.5, 0], initialGlobeView, globeMapFit(4096, 1024)).y).toBeCloseTo(Math.SQRT1_2);
  });

  it("keeps points on either edge of the map together at the same meridian", () => {
    const view = turnGlobe(initialGlobeView, Math.PI, 0);
    const west = projectOnGlobe([0, 0.5], view);
    const east = projectOnGlobe([1, 0.5], view);
    expect(west.x).toBeCloseTo(east.x);
    expect(west.depth).toBeCloseTo(1);
    expect(projectOnGlobe([0.5, 0.5], view).depth).toBeCloseTo(-1);
  });

  it("can centre a pole without flipping the globe upside down", () => {
    const view = turnGlobe(initialGlobeView, 3 * Math.PI, Math.PI);
    expect(view.latitude).toBe(Math.PI / 2);
    expect(Math.abs(view.longitude)).toBeCloseTo(Math.PI);
    const north = projectOnGlobe([0.12, 0], view);
    expect(north.x).toBeCloseTo(0);
    expect(north.y).toBeCloseTo(0);
    expect(north.depth).toBeCloseTo(1);
    expect(projectOnGlobe([0.12, 1], view).depth).toBeCloseTo(-1);
  });
});

describe("Orbital rendering detail",()=>{
 it("suppresses individual ocean detail at world scale and fades it in only at close projected radii",()=>{
  expect(globeOpticalDetail(80)).toEqual([0,0]);
  expect(globeOpticalDetail(320)[0]).toBe(0);
  expect(globeOpticalDetail(500)[0]).toBeGreaterThan(0);
  expect(globeOpticalDetail(500)[0]).toBeLessThan(.25);
  expect(globeOpticalDetail(1000)).toEqual([1,1]);
  const values=Array.from({length:30},(_,i)=>globeOpticalDetail(i*45));
  expect(values.every((v,i)=>i===0||v.every((n,j)=>n>=values[i-1][j]&&n<=1))).toBe(true);
 });
});
