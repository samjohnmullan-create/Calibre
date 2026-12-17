// @vitest-environment node
import { expect, it, vi } from "vitest";
import type { Pt } from "@/lib/ek/geometry";
import type { WorldMask, WorldMaskCoast } from "@/lib/ek/atlas-world-masks";
import { FULL_FRAME, registeredPaint } from "@/lib/ek/atlas-world-paint";
import { parchmentGuide } from "@/lib/ek/atlas-parchment";
import { parchmentWash } from "@/lib/ek/atlas-parchment-wash";

vi.mock("@/lib/ek/ai/map-gen-client", () => ({ loadImage: vi.fn() }));
const rectangle = (x: number, y: number, right: number, bottom: number): Pt[] =>
  [[x,y],[right,y],[right,bottom],[x,bottom]];
const coast: WorldMaskCoast = {
  landmasses: [rectangle(0,0,.8,1)],
  lakes: [{ name:"Lake", pts:rectangle(.3,.3,.4,.6) }],
  rivers: [{ name:"River", pts:[[.6,0],[.6,1]], width:.04 }],
};
const base: WorldMask = {
  id:"desert", name:"Desert", geometry:rectangle(.15,.2,.78,.8), loreId:null, layerId:null, sort:1,
  meta:{ version:1, type:"desert", mode:"area", width:.04, strength:100, feather:80 },
};

it("loosens broad zones only after ownership, water and selection are resolved", () => {
  const forest: WorldMask = { ...base, id:"trees", sort:2, meta:{ ...base.meta, type:"forest" } };
  const narrow: WorldMask = { ...base, id:"detail", sort:3, geometry:[[.1,.9],[.55,.9]],
    meta:{ ...base.meta, type:"mountains", mode:"brush", width:.002 } };
  const masks = [narrow,forest,base];
  const selection = rectangle(.12,0,.75,1);
  const raw = registeredPaint(masks,FULL_FRAME,2000,1000,coast,{selection});
  const paint = registeredPaint(masks,FULL_FRAME,2000,1000,coast,{selection,parchment:true});
  const guide = parchmentGuide(paint);
  expect(paint.signature).toBe(raw.signature);
  expect(paint.extents.has("desert")).toBe(false);
  expect(paint.extents.has("detail")).toBe(true);
  expect(Buffer.from(paint.rgba).equals(Buffer.from(raw.rgba))).toBe(true);
  expect(Buffer.from(guide).equals(Buffer.from(parchmentGuide(paint)))).toBe(true);
  expect(parchmentGuide(raw)).toBe(raw.rgba);
  const changed = (x:number,y:number) => {
    const i = 4*(Math.floor(y*paint.height)*paint.width+Math.floor(x*paint.width));
    return guide.slice(i,i+4).some((v,c)=>v!==raw.rgba[i+c]);
  };
  expect(changed(.15,.5)).toBe(true);
  for(const x of [.11,.35,.6,.76,.85]) expect(changed(x,.5)).toBe(false);
  expect(changed(.24,.9)).toBe(false);
});

it("honours brush strength and feather without recolouring the centre of a full-strength zone", () => {
  function pixel(strength:number,feather:number,x:number) {
    const m = {...base,meta:{...base.meta,strength,feather}};
    const paint = registeredPaint([m],FULL_FRAME,2000,1000,coast,{parchment:true});
    const i = (256*1024+x)*4;
    return Array.from(parchmentGuide(paint).slice(i,i+3));
  }
  expect(pixel(100,100,220)).toEqual([213,138,70]);
  expect(pixel(25,100,220)).not.toEqual(pixel(100,100,220));
  expect(pixel(100,0,160)).not.toEqual(pixel(100,100,160));
});

it("softens colour bands in strips without moving ink, lakes, channels or the crop edge", () => {
  const w=200,h=100,src=new Uint8ClampedArray(w*h*4);
  const at=(x:number,y:number)=>(y*w+x)*4;
  for(let y=0;y<h;y++)for(let x=0;x<w;x++)
    src.set(y<50?[230,146,65,255]:[140,167,87,255],at(x,y));
  src.set([20,14,11,255],at(20,50));
  src.set([56,155,185,255],at(40,50));
  const blend=parchmentWash(src,w,h,coast,w,h,{inset:true});
  const a=src.slice(),b=src.slice();
  blend(a,0);
  for(let y=0;y<h;y+=13)blend(b.subarray(at(0,y),at(0,y+13)),y);
  expect(Buffer.from(a).equals(Buffer.from(b))).toBe(true);
  for(const x of [0,20,40,68,120,170]) {
    const i=at(x,50);
    expect(a.slice(i,i+4)).toEqual(src.slice(i,i+4));
  }
  expect(Math.abs(a[at(95,49)]-a[at(95,50)])).toBeLessThan(45);
});
