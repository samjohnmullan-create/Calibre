// @vitest-environment node
import {describe,it,expect} from "vitest";
import {REGION_WIDTH,REGION_HEIGHT,REGION_PALETTE,traceRegionOverlay,validateRegionOverlay,regionOverlayPixels,paddedRegionReference,regionOverlayPrompt,regionLoreScope,scopeRegionOverlay,decodeRegionCells,regionDisplayColor,regionOverlaySummary,type RegionOverlay} from "@/lib/ek/atlas-region-overlay";
import {plannedLandMask} from "@/lib/ek/world-geography";
import {approvedCoastlinesSchema} from "@/lib/ek/approved-coastlines";
const coast=approvedCoastlinesSchema.parse({version:1,rings:[[[.12,.2],[.82,.2],[.82,.6],[.12,.6]],[[0,.9],[1,.9],[1,1],[0,1]]],poles:{north:"ice",south:"land"}});
function fixture(){
 const land=plannedLandMask({landmasses:coast.rings,lakes:[]},REGION_WIDTH,REGION_HEIGHT),rgba=new Uint8ClampedArray(land.length*4);
 for(let i=0;i<land.length;i++)if(land[i]){const color=REGION_PALETTE[i%REGION_WIDTH<REGION_WIDTH/2?0:1];rgba.set([1,3,5].map(p=>parseInt(color.slice(p,p+2),16)).concat(255),i*4);}
 return {land,rgba};
}
describe("GPT region proposal",()=>{
 it("quantises selectable colours with transparent oceans and validates the saved mask",()=>{
  const {land,rgba}=fixture(),overlay=traceRegionOverlay(rgba,coast);
  expect(overlay.version).toBe(2);expect(overlay.labels).toHaveLength(4);expect(validateRegionOverlay(overlay,coast)).toEqual(overlay);
  const out=regionOverlayPixels(overlay);
  for(let i=0;i<land.length;i++)expect(out[i*4+3]).toBe(land[i]?255:0);
  expect(()=>validateRegionOverlay({...overlay,cells:"01"+overlay.cells.slice(2)},coast)).toThrow(/outside/);
 });
 it("clips opaque neutral background and minor colour spill but rejects displaced or missing areas",()=>{
  const {land,rgba}=fixture(),expected=traceRegionOverlay(rgba,coast);
  for(let i=0;i<land.length;i++)if(!land[i])rgba.set([255,255,255,255],i*4);
  expect(traceRegionOverlay(rgba,coast)).toEqual(expected);
  for(let i=0;i<land.length;i++)if(!land[i]&&i%13===0)rgba.set([229,57,53,255],i*4);
  expect(traceRegionOverlay(rgba,coast)).toEqual(expected);
  for(let i=0;i<land.length;i++)if(!land[i])rgba.set([229,57,53,255],i*4);
  expect(()=>traceRegionOverlay(rgba,coast)).toThrow(/locked land/);
  expect(()=>traceRegionOverlay(new Uint8ClampedArray(rgba.length),coast)).toThrow();
 });
 it("constructs a fixed padded 3:2 reference and isolates region lore",()=>{
  const p=paddedRegionReference(coast);expect(p.width/p.height).toBe(1.5);expect(p.rgba[0]).toBe(224);
  const entries=[{id:"w",type:"world",name:"A",realm_id:"a"},{id:"r",type:"region",name:"Northern reaches",realm_id:"a"},{id:"other",type:"region",name:"Other world",realm_id:"b"},{id:"secret",type:"region",name:"Secret",realm_id:"a",is_secret:true},{id:"k",type:"kingdom",name:"Kingdom",realm_id:"a"}];
  const lore=regionLoreScope(entries,"w");expect(lore.map(e=>e.id)).toEqual(["r"]);
  const prompt=regionOverlayPrompt(lore,"","moderate");expect(prompt).toContain("Northern reaches");expect(prompt).not.toContain("Other world");expect(prompt).toContain("Transparent alpha is optional");expect(prompt).toContain("ONE land outline");
 });
});

function legacy():RegionOverlay{
 const {land}=fixture();
 return {version:1,cells:Array.from(land,(v,i)=>v?(i%REGION_WIDTH<REGION_WIDTH/2?"1":"2"):"0").join(""),labels:[{id:1,name:"Western forest"},{id:2,name:"Eastern plains"}]};
}
describe("continent-scoped region identities",()=>{
 it("recovers saved shared colours without changing any marked pixel and gives each land outline its own selectable identity",()=>{
  const old=legacy(),before=JSON.stringify(old),scoped=scopeRegionOverlay(old,coast),cells=decodeRegionCells(scoped),raw=decodeRegionCells(old);
  expect(scoped.version).toBe(2);expect(scoped.labels).toHaveLength(4);
  expect(new Set(scoped.labels.map(l=>regionDisplayColor(l.id))).size).toBe(4);
  for(let i=0;i<cells.length;i++)expect(!!cells[i]).toBe(!!raw[i]);
  const main=48*REGION_WIDTH+40,pole=92*REGION_WIDTH+40;
  expect(raw[main]).toBe(raw[pole]);expect(cells[main]).not.toBe(cells[pole]);
  const a=scoped.labels.find(l=>l.id===cells[main])!,b=scoped.labels.find(l=>l.id===cells[pole])!;
  expect(a.anchor).toBe(0);expect(b.anchor).toBe(1);
  expect(a.sourceColor).toBe(b.sourceColor);expect(a.name).toContain("Western forest");expect(b.name).toContain("Western forest");
  const rgba=regionOverlayPixels(scoped,a.id);
  expect(rgba[main*4+3]).toBe(255);expect(rgba[pole*4+3]).toBe(90);
  expect(regionOverlaySummary(scoped).map(s=>s.landOutline)).toEqual([1,1,2,2]);
  expect(scopeRegionOverlay(scoped,coast)).toEqual(scoped);expect(JSON.stringify(old)).toBe(before);
  const tampered={...scoped,cells:scoped.cells.slice(0,pole*2)+cells[main].toString(36).padStart(2,"0")+scoped.cells.slice(pole*2+2)};
  expect(()=>validateRegionOverlay(tampered,coast)).toThrow(/shares land outlines/);
 });
 it("separates neighbouring and disconnected coast rings even when the source colour is identical and keeps tiny marked island pixels",()=>{
  const many=approvedCoastlinesSchema.parse({version:1,poles:{north:"ice",south:"ocean"},rings:[
   [[.10,.15],[.40,.15],[.40,.72],[.10,.72]],[[.401,.15],[.72,.15],[.72,.72],[.401,.72]],[[.86,.46],[.875,.46],[.875,.48],[.86,.48]]
  ]});
  const land=plannedLandMask({landmasses:many.rings,lakes:[]},REGION_WIDTH,REGION_HEIGHT),rgba=new Uint8ClampedArray(land.length*4);
  for(let i=0;i<land.length;i++)if(land[i]){const c=REGION_PALETTE[Math.floor(i/REGION_WIDTH)<38?1:0];rgba.set([1,3,5].map(p=>parseInt(c.slice(p,p+2),16)).concat(255),i*4);}
  const scoped=traceRegionOverlay(rgba,many),cells=decodeRegionCells(scoped);
  expect(scoped.labels.filter(l=>l.sourceColor===1)).toHaveLength(3);
  expect(scoped.labels.some(l=>l.anchor===2)).toBe(true);
  for(let i=0;i<land.length;i++)expect(!!cells[i]).toBe(!!land[i]);
 });
});
