// @vitest-environment node
import { expect, it } from "vitest";
import { oceanZones } from "@/lib/ek/atlas-ocean-zones";
import { maskEllipse, type WorldMask, type WorldMaskType } from "@/lib/ek/atlas-world-masks";
import type { Pt } from "@/lib/ek/geometry";

const full: Pt[] = [[0,0],[1,0],[1,1],[0,1]];
const half: Pt[] = [[.5,0],[1,0],[1,1],[.5,1]];
const crop = { x0: .25, y0: .25, x1: .75, y1: .75 };
function mask(type: WorldMaskType, geometry: Pt[] = full, sort = 1, strength = 100, feather = 0): WorldMask {
  return { id: type + sort, sort, name: type, geometry, loreId: null, layerId: null,
    meta: { type, version: 1, mode: geometry.length === 2 ? "brush" : "area", strength, width: .2, feather } };
}

it("omits land-only masks and bounds the memory used by three signed channels", () => {
  expect(oceanZones(4096,2048,[])).toBeNull();
  expect(oceanZones(4096,2048,[mask("coastal-sand"),mask("delta")])).toBeNull();
  const zones = oceanZones(4096,2048,[mask("shelf")])!;
  expect([zones.width,zones.height,zones.depth.byteLength]).toEqual([768,384,768*384]);
});

it("takes the latest strength per channel and keeps the other layers independent", () => {
  const {depth, reef, magic} = oceanZones(100,100,[
    mask("deep-ocean",half,3,23), mask("shelf",full,1,85),
    mask("reef",full,1,67), mask("shallows",half,2,55),
    mask("eternal-storm",full,1,41), mask("magical-sea",half,2,59),
  ])!;
  expect([depth[5025], reef[5025], magic[5025]]).toEqual([85,67,-41]);
  expect([depth[5075], reef[5075], magic[5075]]).toEqual([-23,-55,59]);
});

it("feathers inward, without outlining the edge of the crop", () => {
  const {depth} = oceanZones(100,100,[mask("shelf",half,1,80,100)],crop)!;
  expect(depth[5049]).toBe(0);
  expect(depth[5054]).toBeGreaterThan(0);
  expect(depth[5054]).toBeLessThan(depth[5065]);
  expect(depth[5099]).toBe(80);
  expect(depth[99]).toBe(80);
});

it("clips brush centrelines, ignores external marker halos and respects parent brush size", () => {
  const outside = mask("reef",[[.2,.24],[.8,.24]]);
  const legacy = {...mask("shelf"), centre: [.24,.5] as Pt, legacy: true};
  expect(oceanZones(100,100,[outside,legacy],crop)).toBeNull();
  const brush = mask("reef",[[0,.5],[1,.5],[.5,.5]],3,90,80);
  brush.meta.mode = "brush";
  const {reef} = oceanZones(100,100,[brush,mask("shallows")],crop)!;
  expect(reef[5050]).toBe(90);
  expect(reef[5099]).toBe(90);
  expect(reef[6750]).toBeGreaterThan(0);
  expect(reef[6750]).toBeLessThan(reef[5050]);
  expect(reef[7050]).toBe(-100);
});

it("retains subpixel taps without expanding their footprint", () => {
  const tap = mask("reef",maskEllipse([.5,.5],.002,3840,1920));
  const {reef,width,height} = oceanZones(3840,1920,[tap])!;
  const centre = width * height / 2 + width / 2;
  expect(reef[centre]).toBeGreaterThan(0);
  expect(reef[centre]).toBeLessThan(100);
  expect(reef.filter(v => v !== 0)).toHaveLength(4);
});

it("mixes the transition into the previous depth once and retains the latest core under retracing", () => {
  const prior = mask("deep-ocean", full, 1, 65);
  const ridge = mask("shelf", [[.2,.5],[.8,.5]], 2, 80);
  const current = () => .5;
  const once = oceanZones(100,100,[prior,ridge],undefined,current)!;
  const retraced = {...ridge,geometry:[...ridge.geometry,ridge.geometry[0]]};
  const twice = oceanZones(100,100,[prior,retraced],undefined,current)!;
  expect(twice.depth).toEqual(once.depth);
  expect(once.depth[5050]).toBe(80);
  expect(once.depth[6050]).toBe(-65);
  expect(once.depth[5950]).toBeLessThan(-45);
  expect(once.depth[5650]).toBeGreaterThan(-30);
  expect(once.depth[5650]).toBeLessThan(65);
});
