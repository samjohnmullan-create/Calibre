// @vitest-environment node
import { expect, it, vi } from "vitest";
import type { Feature, MapRow } from "@/lib/ek/api";
import { blankAssetPath } from "@/lib/ek/atlas-blank";
import { landDigest } from "@/lib/ek/atlas-drawing";
import { detailCoast, detailGeometryGuide, coastStrip, restoreWaterPixels, projectRegisteredCoast, worldOceanTreatments } from "@/lib/ek/atlas-detail-ocean";
import type { WorldMask, WorldMaskType } from "@/lib/ek/atlas-world-masks";
import { applyAffine, pointInPolygon, type Affine, type Pt } from "@/lib/ek/geometry";

vi.mock("@/integrations/supabase/client", () => ({ supabase: {} }));

const planned = {
  id: "world",
  project_id: "project",
  scale: "world",
  parent_map_id: null,
  image_path: "project/maps/world/planet.webp",
  width: 3840,
  height: 1920,
} as MapRow;
const rect = (l: number, t: number, r: number, b: number): Pt[] => [
  [l, t],
  [r, t],
  [r, b],
  [l, b],
];
const area = (n: number, geometry: Pt[]) =>
  ({
    id: "774d099b-0ac9-445e-8698-e92498c3f71" + n,
    label: "Coast " + n,
    map_id: planned.id,
    project_id: planned.project_id,
    geometry,
    kind: "area",
    lore_entry_id: null,
    style: { atlas_draw: { version: 1, strokes: [] } },
  }) as unknown as Feature;
function drawn(...features: Feature[]) {
  const image_path = blankAssetPath(planned.project_id, planned.id, "image/webp");
  const id = "c6cc8288-df67-48ea-93c1-d698877bb7c8";
  const terrain = Object.fromEntries(
    features.map((f) => [
      f.id,
      landDigest({
        id: f.id,
        name: f.label!,
        ring: f.geometry,
        strokes: [],
        loreId: null,
      }),
    ]),
  );
  return {
    ...planned,
    image_path,
    visual_artwork: {
      version: 1,
      basis: image_path,
      active: id,
      revisions: [
        {
          id,
          kind: "terrain",
          path: "project/maps/world/visual-" + id + ".png",
          width: 3840,
          height: 1920,
          createdAt: "2026-10-01T00:00:00Z",
          children: [],
          terrain,
        },
      ],
    },
  } as MapRow;
}
const raster = (...colors: number[][]) => Uint8ClampedArray.from(colors.flat());
const black = [0, 0, 0, 255],
  ocean = [30, 105, 138, 255],
  land = [86, 106, 53, 255];

it("replaces black water and an offshore rectangle but retains rendered islands and dark land", () => {
  const w = 24,
    h = 18;
  const mainland = area(1, rect(2 / w, 3 / h, 15 / w, 17 / h));
  const island = area(2, rect(18 / w, 11 / h, 21 / w, 14 / h));
  const coast = detailCoast(drawn(mainland, island), [mainland, island], null)!;
  const mask = coastStrip(coast, w, h, 0, h);
  const base = new Uint8ClampedArray(w * h * 4),
    result = base.slice(),
    expected = base.slice();
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const k = (y * w + x) * 4;
      const water = [30, 69 + y, 135 + x, 255];
      const real =
        (x >= 2 && x < 15 && y >= 3 && y < 17) || (x >= 18 && x < 21 && y >= 11 && y < 14);
      const phantom = x >= 18 && x < 21 && y >= 2 && y < 5;
      const pixel = real && x === 6 ? black : real || phantom ? land : black;
      base.set(water, k);
      result.set(pixel, k);
      expected.set(real ? pixel : water, k);
    }
  expect(restoreWaterPixels(result, base, mask)).toBe(w * h - 13 * 14 - 3 * 3);
  expect(result).toEqual(expected);
});

it("does not infer hidden, secret or uncharted coastlines from revision IDs or unrelated features", () => {
  const shown = area(1, rect(0.1, 0.1, 0.5, 0.7));
  const hidden = area(2, rect(0.6, 0.2, 0.7, 0.4));
  const secret = { ...area(3, rect(0.7, 0.7, 0.8, 0.8)), is_secret: true };
  const draft = area(4, rect(0.5, 0.8, 0.6, 0.9));
  const world = drawn(shown, hidden, secret);
  // Hidden layers are absent from the visible features supplied by the editor.
  const others = [secret, draft, { ...hidden, map_id: "other" }];
  expect(detailCoast(world, [shown, ...others], null)?.landmasses).toEqual([shown.geometry]);
  expect(() => detailCoast(world, others, null)).toThrow();
  expect(() => detailCoast({ ...world, visual_artwork: null }, [shown], null)).toThrow();
});

it("keeps a rotated crop aligned with a concave parent coast and lake over strip boundaries", () => {
  const tf: Affine = [0.47, -0.09, 0.27, 0.13, 0.61, 0.11];
  const shore: Pt[] = [
    [0.02, 0.02],
    [0.65, 0.05],
    [0.51, 0.59],
    [0.72, 0.92],
    [0.04, 0.91],
  ];
  const lake = rect(0.34, 0.38, 0.46, 0.59);
  const plan = { landmasses: [shore], lakes: [{ name: "Spring", pts: lake }] };
  const coast = detailCoast(planned, [], plan, tf)!;
  const w = 29,
    h = 257;
  const mask = new Uint8Array(w * h);
  for (const [top, rows] of [
    [0, 128],
    [128, 127],
    [255, 2],
  ])
    mask.set(coastStrip(coast, w, h, top, rows), w * top);
  // Compare with independent forward mapping of each pixel centre to the parent.
  let sea = 0,
    fresh = 0;
  const expected = Uint8Array.from({ length: w * h }, (_, i) => {
    const p = applyAffine(tf, [((i % w) + 0.5) / w, (Math.floor(i / w) + 0.5) / h]);
    if (!pointInPolygon(p, shore)) {
      sea++;
      return 0;
    }
    if (pointInPolygon(p, lake)) {
      fresh++;
      return 0;
    }
    return 1;
  });
  expect(sea).toBeGreaterThan(0);
  expect(fresh).toBeGreaterThan(0);
  expect(mask).toEqual(expected);
  expect(() => detailCoast(planned, [], plan, [0, 0, 0, 0, 0, 0])).toThrow();
});

it("retains enclosing land even when all the coastline vertices fall outside the crop", () => {
  const coast = detailCoast(
    planned,
    [],
    { landmasses: [rect(0, 0, 1, 1)], lakes: [] },
    [0.2, 0, 0.3, 0, 0.1, 0.35],
  )!;
  const mask = coastStrip(coast, 8, 8, 0, 8);
  expect(mask.every(Boolean)).toBe(true);
  const pixels = raster(...Array(64).fill(black));
  expect(restoreWaterPixels(pixels, raster(...Array(64).fill(ocean)), mask)).toBe(0);
});

it("uses the unregistered fallback only for missing pixels over visibly blue opaque parent water", () => {
  expect(detailCoast(planned, [], null)).toBeNull();
  expect(detailCoast(planned, [], { landmasses: [], lakes: [] })).toBeNull();
  const navy = [21, 47, 74, 255];
  const candidate = raster(black, [200, 120, 50, 0], black, black, land, navy);
  const base = raster(ocean, ocean, land, [...ocean.slice(0, 3), 40], ocean, ocean);
  expect(restoreWaterPixels(candidate, base, null)).toBe(2);
  expect(candidate).toEqual(raster(ocean, ocean, black, black, land, navy));
});

it("respects registered water colours outside the blue palette and ignores missing parent pixels", () => {
  const paper = [180, 192, 177, 255];
  const result = raster(land, black, black);
  const base = raster(paper, paper, [0, 0, 0, 0]);
  expect(restoreWaterPixels(result, base, Uint8Array.of(0, 1, 0))).toBe(1);
  expect(result).toEqual(raster(paper, black, black));
});


it("registers inland drawn crops and saved water without a full world plan", () => {
  const mainland = area(1, rect(.1,.1,.9,.9));
  const tf: Affine = [.5,0,.25,0,.5,.25];
  const water = { lakes: [{name:"Lake",pts:rect(.4,.4,.6,.6)}], rivers: [{name:"River",pts:[[.15,.35],[.85,.35]] as Pt[]}] };
  const coast = detailCoast(drawn(mainland), [mainland], null, tf, water)!;
  const guide = detailGeometryGuide(coast,water,tf)!;
  expect(guide.landmasses![0][0][0]).toBeLessThan(0);
  expect(guide.lakes).toHaveLength(1);
  expect(guide.rivers[0].pts[0][0]).toBeLessThan(0);
  const mask = coastStrip(coast,10,10,0,10);
  expect(mask[0]).toBe(1);
  expect(mask[55]).toBe(0);
});

it("always clips a completely invented land halo to the registered continent and keeps its lake",()=>{
  const coast={landmasses:[rect(.2,.2,.8,.8)],lakes:[{name:"Lake",pts:rect(.4,.4,.6,.6)}]};
  const w=20,h=20,mask=coastStrip(coast,w,h,0,h);
  const safeOcean=[46,124,151,255],candidate=raster(...Array(w*h).fill(land)),original=raster(...Array(w*h).fill(safeOcean));
  expect(restoreWaterPixels(candidate,original,mask)).toBe(w*h-mask.reduce((a,b)=>a+b,0));
  for(let i=0;i<mask.length;i++)expect(Array.from(candidate.subarray(i*4,i*4+4))).toEqual(mask[i]?land:safeOcean);
  expect(mask[10*w+10]).toBe(0);
});

it("ocean mask treatments cannot use land materials and have stable latest-paint ordering",()=>{
  const make=(id:string,type:WorldMaskType,sort:number):WorldMask=>({id,geometry:rect(.1,.1,.9,.9),meta:{version:1,type,mode:"area",width:.05,strength:100,feather:30},name:id,loreId:null,sort,layerId:null});
  const types=worldOceanTreatments([make("latest","reef",4),make("mountains","mountains",5),make("older","shallows",1),make("storm","eternal-storm",2),make("sand","coastal-sand",6)]);
  expect(types.map(x=>x.mask.id)).toEqual(["older","storm","latest"]);
  expect(types.every(x=>/^#[0-9a-f]{6}$/i.test(x.tone))).toBe(true);
});

it("projects registered world coast into a child without relying on visual revision IDs",()=>{
  const shape=rect(.2,.1,.8,.9),lake=rect(.4,.4,.5,.5);
  const tf:Affine=[.5,0,.25,0,.5,.25];
  const result=projectRegisteredCoast({landmasses:[shape],lakes:[{name:"Lake",pts:lake}]},tf);
  expect(result.landmasses![0][0][0]).toBeCloseTo(-.1);
  expect(result.lakes[0].pts[0][0]).toBeCloseTo(.3);
});
