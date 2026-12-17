// @vitest-environment node
import { expect, it } from "vitest";
import { paintInstructions } from "@/lib/ek/ai/atlas-world-mask-guide.server";
import { FULL_FRAME, guideMasks, registeredPaint } from "@/lib/ek/atlas-world-paint";
import type { WorldMask, WorldMaskCoast, WorldMaskType } from "@/lib/ek/atlas-world-masks";
import type { Pt } from "@/lib/ek/geometry";

function box(left:number,right:number):Pt[] {
  return [[left,0],[right,0],[right,1],[left,1]];
}
const coast:WorldMaskCoast={
  landmasses:[box(0,.5)], lakes:[{name:"Bay",pts:[[.2,.2],[.3,.2],[.3,.4],[.2,.4]]}],
  rivers:[{name:"River",pts:[[.1,.6],[.5,.6]],width:.025}],
};
function mask(type:WorldMaskType,geometry=box(0,1),sort=0):WorldMask {
  return {id:type,name:type,geometry,sort,loreId:null,layerId:null,
    meta:{version:1,type,mode:"area",strength:100,width:.12,feather:60}};
}
const render=(masks:WorldMask[],selection?:Pt[])=>
  registeredPaint(masks,FULL_FRAME,2048,1024,coast,{satellite:true,selection});
function rgb(data:Uint8ClampedArray,x:number,y=256) {
  const i=4*(y*1024+x);
  return Array.from(data.slice(i,i+3));
}

it("converts even a full-island sand mask into a dry-side trace and retains the authoring signature",()=>{
  const masks=[mask("forest"),mask("coastal-sand")];
  const raw=registeredPaint(masks,FULL_FRAME,2048,1024,coast);
  const paint=render(masks);
  const reference=paint.satellite!.rgba;
  expect(paint.signature).toBe(raw.signature);
  expect(Buffer.from(raw.rgba).equals(Buffer.from(paint.rgba))).toBe(true);
  expect(rgb(reference,511)[0]).toBeGreaterThan(180);
  expect(rgb(reference,506)).toEqual([53,107,72]);
  expect(rgb(reference,512)).toEqual([35,85,117]);
  expect(rgb(reference,203,172)).toEqual([53,107,72]);
  expect(rgb(reference,511,307)).toEqual([35,85,117]);
  expect(paint.satellite!.sand.get("coastal-sand")![0]).toBeGreaterThan(.496);
  const prompt=paintInstructions(paint,new Map());
  expect(prompt).toContain("thin, broken tan glint");
  expect(prompt).not.toMatch(/"type":"coastal-sand"[^}]*"bounds"/);
});

it("never treats a crop, stencil, lake or overwritten beach as ocean contact",()=>{
  const sand=mask("coastal-sand");
  const inland=registeredPaint([sand],{...FULL_FRAME,x1:.4},2048,1024,coast,{satellite:true});
  expect(guideMasks(inland)).toHaveLength(0);
  expect(inland.signature).not.toBe("empty");
  expect(guideMasks(render([sand],box(0,.42)))).toHaveLength(0);
  const delta=render([sand,mask("delta",box(.45,.5),1)]);
  expect(guideMasks(delta).map(m=>m.id)).toEqual(["delta"]);
  expect(paintInstructions(delta,new Map())).not.toContain("coastal-sand");
});

it("softens the offshore guide without coloring the beach, an inland lake or unpainted sea",()=>{
  const paint=render([mask("shallows",box(.1,.875))]);
  const data=paint.satellite!.rgba;
  expect(rgb(data,895)[1]).toBeLessThan(rgb(data,650)[1]);
  expect(rgb(data,895)[1]).toBeGreaterThan(85);
  expect(rgb(data,896)).toEqual([35,85,117]);
  expect(rgb(data,511)).toEqual([188,182,150]);
  expect(rgb(data,230,172)).toEqual([35,85,117]);
  expect(paintInstructions(paint,new Map())).toContain("irregular seabed");
});
