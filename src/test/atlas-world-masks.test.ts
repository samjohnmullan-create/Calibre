// @vitest-environment node
import {describe,it,expect} from "vitest";
import {WORLD_MASK_GROUPS,WORLD_MASK_TYPES,worldMasks,readWorldMask,maskHit,maskOverlaps,maskEllipse,worldMaskType,worldMaskSurface,worldMaskDisplayGroups,worldMaskCoast,maskSurfaceAt,maskSurfaceAnchor,type WorldMaskCoast,type WorldMask,type WorldMaskRow} from "@/lib/ek/atlas-world-masks";
import {registeredPaint} from "@/lib/ek/atlas-world-paint";
import {paintInstructions,semanticMaskSheet} from "@/lib/ek/ai/atlas-world-mask-guide.server";
import type {Pt} from "@/lib/ek/geometry";
const rect={x0:0,y0:0,x1:1,y1:1};
const allLand:WorldMaskCoast={landmasses:[[[0,0],[1,0],[1,1],[0,1]]],lakes:[]};
const coast:WorldMaskCoast={landmasses:[[[0,0],[.5,0],[.5,1],[0,1]]],lakes:[{name:"Lake",pts:[[.15,.4],[.3,.4],[.3,.6],[.15,.6]]}]};
function pixel(sheet:ReturnType<typeof semanticMaskSheet>,group:number,x:number,y:number){const w=sheet.width/2,h=sheet.height/3,i=((Math.floor(group/2)*h+Math.floor(y*h))*sheet.width+group%2*w+Math.floor(x*w))*4;return Array.from(sheet.rgba.slice(i,i+3)).map(v=>v.toString(16).padStart(2,"0")).join("");}
const geometry:Pt[]=[[.2,.2],[.8,.2],[.8,.8],[.2,.8]];
const mask=(type:WorldMask["meta"]["type"],id=type):WorldMask=>({id,geometry,meta:{version:1,type,mode:"area",width:.04,strength:100,feather:40},name:id,loreId:null,layerId:null,sort:0});
const row=(m:WorldMask):WorldMaskRow=>({id:m.id,geometry:m.geometry,kind:m.meta.mode==="area"?"area":"line",style:{atlas_world_mask:m.meta},label:m.name,lore_entry_id:null,layer_id:m.layerId,sort:m.sort});
describe("world terrain masks",()=>{
 it("has one unique palette entry for every terrain type",()=>{expect(WORLD_MASK_GROUPS).toHaveLength(6);expect(new Set(WORLD_MASK_TYPES.map(t=>t[3])).size).toBe(WORLD_MASK_TYPES.length);});
 it("keeps overlapping biome and fantasy regions independent in registered panels",()=>{
  const sheet=semanticMaskSheet([mask("forest"),mask("corruption")],rect,2000,1000,allLand);
  const w=sheet.width/2,h=sheet.height/3;
  const pixel=(group:number)=>{const i=((Math.floor(group/2)*h+Math.floor(h/2))*sheet.width+group%2*w+Math.floor(w/2))*4;return Array.from(sheet.rgba.slice(i,i+3)).map(v=>v.toString(16).padStart(2,"0")).join("");};
  expect(pixel(3)).toBe(worldMaskType("forest")![3].slice(1));expect(pixel(5)).toBe(worldMaskType("corruption")![3].slice(1));expect(pixel(0)).toBe("000000");
 });
 it("lets the latest stroke overpaint only its own category",()=>{
  const old={...mask("lowland"),sort:1};
  const newer={...mask("mountains"),sort:3};
  const forest={...mask("forest"),sort:2};
  const sheet=semanticMaskSheet([newer,old,forest],rect,2000,1000,allLand);
  expect(pixel(sheet,1,.5,.5)).toBe(worldMaskType("mountains")![3].slice(1));
  expect(pixel(sheet,3,.5,.5)).toBe(worldMaskType("forest")![3].slice(1));
  expect(sheet.anchors.has(old.id)).toBe(false);
  expect(sheet.anchors.has(newer.id)).toBe(true);
  expect(sheet.anchors.has(forest.id)).toBe(true);
  const groups=worldMaskDisplayGroups([newer,old,forest],"elevation",true);
  expect(groups.map(g=>g.group)).toEqual(["biomes","elevation"]);
  expect(groups[1].masks.map(m=>m.id)).toEqual([old.id,newer.id]);
  expect(worldMaskDisplayGroups([newer,old,forest],"elevation",false).map(g=>g.group)).toEqual(["elevation"]);
 });
 it("retains only the uncovered portion of older mask metadata",()=>{
  const old={...mask("lowland"),sort:1},newer={...mask("mountains"),sort:2,geometry:[[.5,.2],[.8,.2],[.8,.8],[.5,.8]] as Pt[]};
  const sheet=semanticMaskSheet([old,newer],rect,2000,1000,allLand);
  expect(sheet.anchors.get(old.id)?.[0]).toBeLessThan(.5);
  expect(sheet.anchors.get(newer.id)?.[0]).toBeGreaterThanOrEqual(.5);
 });
 it("clips land and ocean masks to different physical surfaces and retains lakes",()=>{
  const area={...mask("forest"),geometry:allLand.landmasses[0]};
  const ocean={...area,id:"reef",meta:{...area.meta,type:"reef" as const}};
  const storm={...area,id:"storm",meta:{...area.meta,type:"eternal-storm" as const}};
  const sheet=semanticMaskSheet([area,ocean,storm],rect,2000,1000,coast);
  const forest=worldMaskType("forest")![3].slice(1),reef=worldMaskType("reef")![3].slice(1),stormColor=worldMaskType("eternal-storm")![3].slice(1);
  expect(pixel(sheet,3,.1,.5)).toBe(forest);expect(pixel(sheet,3,.22,.5)).toBe("000000");expect(pixel(sheet,3,.8,.5)).toBe("000000");
  expect(pixel(sheet,4,.1,.5)).toBe("000000");expect(pixel(sheet,4,.22,.5)).toBe("000000");expect(pixel(sheet,4,.8,.5)).toBe(reef);
  expect(pixel(sheet,5,.1,.5)).toBe(stormColor);expect(pixel(sheet,5,.8,.5)).toBe(stormColor);
 });
 it("clips brush strokes and zoomed crops using the same coastline",()=>{
  const m:WorldMask={...mask("coastal-sand"),meta:{...mask("coastal-sand").meta,mode:"brush",width:.2},geometry:[[.1,.8],[.9,.8]]};
  const sheet=semanticMaskSheet([m],{x0:.25,y0:.6,x1:.75,y1:1},2000,1000,coast);
  expect(pixel(sheet,4,.25,.5)).toBe(worldMaskType("coastal-sand")![3].slice(1));expect(pixel(sheet,4,.75,.5)).toBe("000000");
  const off=semanticMaskSheet([m],{x0:.6,y0:.6,x1:.95,y1:1},2000,1000,coast);
  expect(off.anchors.size).toBe(0);
  expect(maskSurfaceAnchor(m,2000,1000,coast)?.[0]).toBeLessThan(.5);
 });
 it("protects authored river widths from land masks",()=>{
  const c={...coast,rivers:[{name:"Wide river",pts:[[.1,.1],[.1,.9]] as Pt[],width:.1}]};
  const area={...mask("forest"),geometry:allLand.landmasses[0]};
  const sheet=semanticMaskSheet([area],rect,2000,1000,c);
  expect(pixel(sheet,3,.1,.2)).toBe("000000");
  expect(pixel(sheet,3,.18,.2)).toBe(worldMaskType("forest")![3].slice(1));
  expect(maskSurfaceAt("forest",[.1,.2],c,2000,1000)).toBe(false);
 });
 it("fails closed when a coastline has not been registered",()=>{
  expect(maskSurfaceAt("forest",[.1,.5],null)).toBe(false);
  expect(maskSurfaceAt("reef",[.8,.5],null)).toBe(false);
  expect(maskSurfaceAt("eternal-storm",[.8,.5],null)).toBe(true);
  expect(semanticMaskSheet([mask("forest"),mask("reef")],rect,2000,1000,null).anchors.size).toBe(0);
 });
 it("uses registered land even when its outline layer is hidden",()=>{
  const project="p",id="m",map={id,project_id:project,scale:"world",parent_map_id:null,image_path:project+"/maps/"+id+"/blank-v1.webp"};
  const f={...row(mask("forest")),style:{},layer_id:"land",geometry:coast.landmasses[0]};
  const hidden=[{id:"land",category:"landmass",visible:false}];
  const c=worldMaskCoast(map,[f],hidden,null,{lakes:coast.lakes});
  expect(c).toEqual(coast);
  expect(worldMaskSurface("forest")).toBe("land");
  expect(worldMaskSurface("reef")).toBe("ocean");
 });
 it("adds drawn continents to a rendered world's original registered geography without replacing it",()=>{
  const map={id:"m",project_id:"p",scale:"world",parent_map_id:null,image_path:"p/maps/m/v1.webp"};
  const established:Pt[]=[[.1,.1],[.3,.1],[.3,.3],[.1,.3]];
  const newRing:Pt[]=[[.6,.6],[.8,.6],[.8,.8],[.6,.8]];
  const f:WorldMaskRow={...row(mask("forest")),style:{fill:.12,atlas_draw:{version:1,strokes:[]}} as WorldMaskRow["style"],layer_id:"land",geometry:newRing};
  const layer=[{id:"land",category:"landmass"}];
  const plan={landmasses:[established],lakes:[]};
  const result=worldMaskCoast(map,[f],layer,plan,null);
  expect(result?.landmasses).toEqual([established,newRing]);
  expect(maskSurfaceAt("forest",[.7,.7],result)).toBe(true);
  expect(worldMaskCoast(map,[{...f,geometry:established}],layer,plan,null)?.landmasses).toEqual([established]);
 });
 it("excludes secret, historical and hidden masks and rejects invalid data",()=>{
  const m=mask("reef");
  expect(readWorldMask({...row(m),is_secret:true})).toBeNull();
  expect(readWorldMask({...row(m),valid_from:10})).toBeNull();
  expect(worldMasks([{...row(m),layer_id:"hidden"}],[{id:"hidden",visible:false,category:"natural"}],1000,500)).toEqual([]);
  expect(readWorldMask({...row(m),geometry:[[NaN,.1],[.4,.5],[.5,.9]]})).toBeNull();
 });
 it("uses map units for stroke widths and crop overlap",()=>{
  const m={...mask("coastal-sand"),meta:{...mask("coastal-sand").meta,mode:"brush" as const,width:.1},geometry:[[.1,.5],[.8,.5]] as Pt[]};
  expect(maskHit(m,[.4,.54],2000,1000)).toBe(true);expect(maskHit(m,[.4,.56],2000,1000)).toBe(false);
  expect(maskOverlaps(m,{x0:.3,y0:.53,x1:.5,y1:.54},2000,1000)).toBe(true);
  expect(maskOverlaps(m,{x0:.3,y0:.6,x1:.5,y1:.8},2000,1000)).toBe(false);
 });
});

describe("registered paint supplied to the image model",()=>{
 const fineSand=(x:number):WorldMask=>({
  ...mask("coastal-sand"),geometry:[[x,.1],[x,.8]],
  meta:{...mask("coastal-sand").meta,mode:"brush",width:.002}
 });
 it("keeps the dry fraction of a minimum brush that straddles the coast between pixel centres",()=>{
  const sand=fineSand(.5+.3/1024);
  expect(maskSurfaceAnchor(sand,3840,1920,coast)).not.toBeNull();
  const guide=registeredPaint([sand],rect,3840,1920,coast);
  const extent=guide.extents.get(sand.id)!;
  expect(extent.pixels).toBeGreaterThan(350);
  expect(extent.bounds[2]).toBe(.5);
  const edge=(256*guide.width+511)*4;
  expect(Array.from(guide.rgba.slice(edge,edge+8))).toEqual([234,212,152,255,35,85,117,255]);
  expect(paintInstructions(guide,new Map())).toContain("Sandy coastline");
  const delta={...sand,id:"delta",sort:1,meta:{...sand.meta,type:"delta" as const}};
  expect(registeredPaint([sand,delta],rect,3840,1920,coast).visible.map(m=>m.id)).toEqual(["delta"]);
 });
 it("retains a minimum beach tap centred on a shoreline at a raster corner",()=>{
  const tap:WorldMask={...mask("coastal-sand"),geometry:maskEllipse([.5,.5],.002,3840,1920)};
  expect(maskSurfaceAnchor(tap,3840,1920,coast)).not.toBeNull();
  const extent=registeredPaint([tap],rect,3840,1920,coast).extents.get(tap.id)!;
  expect(extent.pixels).toBe(2);
  expect(extent.bounds[2]).toBe(.5);
 });
 it("does not rescue offshore paint, clipped halos, hidden land or inland water",()=>{
  const sand=fineSand(.5+.3/1024);
  const noCoast:Pt[]=[[0,0],[.4,0],[.4,1],[0,1]];
  expect(registeredPaint([fineSand(.5+.55/1024)],rect,3840,1920,coast).signature).toBe("empty");
  expect(registeredPaint([sand],{...rect,x1:.5},3840,1920,coast).signature).toBe("empty");
  expect(registeredPaint([sand],rect,3840,1920,coast,{selection:noCoast}).signature).toBe("empty");
  const river={name:"Estuary",pts:[[.1,0],[.1,1]] as Pt[],width:.01};
  const lakeTap={...mask("coastal-sand"),geometry:maskEllipse([.2,.5],.002,3840,1920)};
  expect(registeredPaint([fineSand(.1),lakeTap],rect,3840,1920,{...coast,rivers:[river]}).signature).toBe("empty");
 });
 it("keeps minimum-width horizontal strokes at world scale and resolves coincident terrain layers",()=>{
  const small:WorldMask={...mask("coastal-sand"),geometry:[[.1,.5],[.9,.5]],meta:{...mask("coastal-sand").meta,mode:"brush",width:.002}};
  const guide=registeredPaint([small,mask("mountains"),mask("forest")],rect,4000,2000,allLand);
  expect([guide.width,guide.height]).toEqual([1024,512]);
  expect(guide.extents.get("coastal-sand")!.pixels).toBeGreaterThan(800);
  expect(guide.anchors.get("coastal-sand")![0]).toBeCloseTo(.5,2);
  const prompt=paintInstructions(guide,new Map());
  expect(prompt).toContain("Mountain range");
  expect(prompt).toContain("Temperate forest");
  expect(prompt).toContain("Sandy coastline");
  expect(prompt).not.toMatch(/six.panel/i);
 });
 it("omits broad exterior brush halos, exterior stamp centres and text on a clipped through-stroke",()=>{
  const frame={x0:.25,y0:.25,x1:.75,y1:.75};
  const through:WorldMask={...mask("forest"),geometry:[[0,.5],[1,.5]],meta:{...mask("forest").meta,mode:"brush",width:.1},loreId:"route",name:"Far shore"};
  const outside:WorldMask={...mask("rift"),geometry:[[.24,.35],[.24,.55]],meta:{...mask("rift").meta,mode:"brush",width:.25}};
  const stamp:WorldMask={...mask("crystals"),legacy:true,centre:[.24,.5]};
  const guide=registeredPaint([outside,through,stamp],frame,4000,2000,allLand);
  expect(guide.visible.map(m=>m.id)).toEqual(["forest"]);
  expect(guide.extents.get("forest")!.bounds).toEqual([0,expect.any(Number),1,expect.any(Number)]);
  expect(guide.signature).toBe(registeredPaint([through],frame,4000,2000,allLand).signature);
  expect(paintInstructions(guide,new Map([["route",{name:"Off-frame island"}]]))).not.toMatch(/Off-frame|Far shore|crystal|rift/i);
 });
 it("never reads a neighbouring island in a padded single-land render",()=>{
  const neighbour:WorldMask={...mask("desert"),geometry:[[.7,.2],[.95,.2],[.95,.8],[.7,.8]]};
  const guide=registeredPaint([mask("forest"),neighbour],rect,4000,2000,allLand,{selection:coast.landmasses[0]});
  expect(guide.visible.map(m=>m.id)).toEqual(["forest"]);
  expect(guide.extents.get("forest")!.bounds[2]).toBe(.5);
  expect(paintInstructions(guide,new Map(),true)).not.toContain("desert");
 });
});
