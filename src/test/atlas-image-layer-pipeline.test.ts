// @vitest-environment node
import {describe,it,expect} from "vitest";
import {approvedCoastlinesSchema} from "@/lib/ek/approved-coastlines";
import {REGION_WIDTH as W,REGION_HEIGHT as H,REGION_PALETTE,traceRegionOverlay,vectorizeRegionOverlay,decodeRegionCells} from "@/lib/ek/atlas-region-overlay";
import {traceTerrainOverlay,terrainOverlayPixels,terrainOverlayPrompt,TERRAIN_COLORS,physicalFromTerrainOverlay,terrainCandidateFromOverlay,decodeTerrain} from "@/lib/ek/atlas-terrain-overlay";
import {plannedLandMask} from "@/lib/ek/world-geography";
import {boundaryWithin} from "@/lib/ek/lore-drafts";
import {guidedRequestSchema,changeGuidedDraft,guidedDraftSchema} from "@/lib/ek/atlas-guided-draft";
import {padAtlasRaster,atlasLayerReferences,finalAtlasImagePrompt} from "@/lib/ek/ai/atlas-layer-image.server";
import {atlasFinalArtworkSchema,atlasFinalPath} from "@/lib/ek/atlas-final-artwork";
import {builtinStyle} from "@/lib/ek/map-styles";
import {imageSize} from "image-size";
import {cropCategoricalLayer,fillNearbyLand} from "@/lib/ek/atlas-overlay-mask";
import {encodeAtlasPng} from "@/lib/ek/ai/atlas-geography-png.server";
import {decodeAtlasMaskPng} from "@/lib/ek/ai/atlas-png-decode.server";
const coast=approvedCoastlinesSchema.parse({version:1,rings:[[[.1,.15],[.8,.15],[.8,.7],[.1,.7]],[[0,.9],[1,.9],[1,1],[0,1]]],poles:{north:"ice",south:"land"}});
describe("layered Atlas image conversion",()=>{
 it("traces selectable colour areas into bounded editable polygons",()=>{
  const mask=plannedLandMask({landmasses:coast.rings,lakes:[]},W,H),rgba=new Uint8ClampedArray(W*H*4);
  for(let i=0;i<mask.length;i++)if(mask[i]){const color=REGION_PALETTE[i%W<W/2?0:1];rgba.set([1,3,5].map(k=>parseInt(color.slice(k,k+2),16)).concat(255),i*4);}
  const converted=vectorizeRegionOverlay(traceRegionOverlay(rgba,coast),coast);
  expect(converted.coverage).toBeGreaterThanOrEqual(.7);
  expect(converted.regions.length).toBeGreaterThanOrEqual(2);
  expect(converted.regions.every(r=>coast.rings.some(c=>boundaryWithin(r.geometry,c)))).toBe(true);
 });
 it("converts mountains and inland lakes while retaining exact coastlines",()=>{
  const rgba=new Uint8ClampedArray(W*H*4);
  for(let y=28;y<34;y++)for(let x=35;x<75;x++)rgba.set([...TERRAIN_COLORS[0],255],(y*W+x)*4);
  for(let y=45;y<51;y++)for(let x=95;x<103;x++)rgba.set([...TERRAIN_COLORS[1],255],(y*W+x)*4);
  const transparent=traceTerrainOverlay(rgba,coast);
  for(let i=0;i<W*H;i++)if(!rgba[i*4+3])rgba.set([255,255,255,255],i*4);
  const overlay=traceTerrainOverlay(rgba,coast);expect(overlay).toEqual(transparent);
  const request=guidedRequestSchema.parse({projectId:"00000000-0000-4000-8000-000000000001",brief:"Original",context:"",north:90,south:-90,spanKm:40000,continentCount:2,focusEntryId:null,requestedBiomes:[],coastlineDetail:"exact",islandDensity:"lore",reliefDetail:"smooth",landBalance:"balanced",approvedCoastlines:coast,size:"2048x1024",styleRef:"builtin:parchment",regionDensity:"moderate",label:"World"});
  const physical=physicalFromTerrainOverlay(request,overlay,42);
  expect(physical.landmasses).toEqual(coast.rings);expect(physical.lakes).toHaveLength(1);expect(physical.elevation.peaks.length).toBeGreaterThan(0);
  expect(terrainOverlayPixels(overlay)[3]).toBe(0);
  const frame=padAtlasRaster(terrainOverlayPixels(overlay),W,H);expect(frame.width/frame.height).toBe(1.5);
  expect(frame.rgba.slice(0,4)).toEqual(new Uint8ClampedArray([224,224,224,255]));
  expect(terrainOverlayPrompt([],"",true)).toContain("Do not copy those colours");
  for(let y=2;y<10;y++)for(let x=5;x<18;x++)rgba.set([...TERRAIN_COLORS[1],255],(y*W+x)*4);
  const recovered=traceTerrainOverlay(rgba,coast);
  expect(recovered.cells.includes("1")).toBe(true);expect(recovered.cells.includes("2")).toBe(false);
  expect(recovered.traceReview?.lakesWithheld).toBeGreaterThan(0);
 });
});

describe("server-side categorical mask registration",()=>{
 it("round-trips the original projection and categorical pixels through PNG",()=>{
  const rgba=new Uint8ClampedArray(W*H*4);
  for(let y=15;y<60;y++)for(let x=20;x<140;x++)rgba.set([229,57,53,255],(y*W+x)*4);
  const frame=padAtlasRaster(rgba,W,H),decoded=decodeAtlasMaskPng(new Uint8Array(encodeAtlasPng(frame.width,frame.height,frame.rgba)));
  expect(Buffer.from(cropCategoricalLayer(decoded.rgba,decoded.width,decoded.height,W,H))).toEqual(Buffer.from(rgba));
  expect(Buffer.from(cropCategoricalLayer(rgba,W,H,W,H))).toEqual(Buffer.from(rgba));
 });
 it("repairs nearby land without crossing a water gap or creating new colours",()=>{
  const cells=Uint8Array.from([1,0,0,0,0,0,2]),land=Uint8Array.from([1,1,1,0,1,1,1]);
  expect(Array.from(fillNearbyLand(cells,land,7,1,2))).toEqual([1,1,1,0,2,2,2]);
 });
});

describe("partial terrain recovery",()=>{
 const request=guidedRequestSchema.parse({projectId:"00000000-0000-4000-8000-000000000001",brief:"Original",context:"",north:90,south:-90,spanKm:40000,continentCount:2,focusEntryId:null,requestedBiomes:[],coastlineDetail:"exact",islandDensity:"lore",reliefDetail:"smooth",landBalance:"balanced",approvedCoastlines:coast,size:"2048x1024",styleRef:"builtin:parchment",regionDensity:"moderate",label:"World"});
 function fixture(){
  const rgba=new Uint8ClampedArray(W*H*4);
  const paint=(x0:number,y0:number,x1:number,y1:number,color:readonly number[])=>{
   for(let y=y0;y<y1;y++)for(let x=x0;x<x1;x++)rgba.set([...color,255],(y*W+x)*4);
  };
  paint(35,28,75,34,TERRAIN_COLORS[0]); // valid mountain belt
  paint(95,45,103,51,TERRAIN_COLORS[1]); // valid inland lake
  paint(45,14,57,22,TERRAIN_COLORS[1]); // minor coastal contact, removable
  paint(80,13,88,16,TERRAIN_COLORS[1]); // mostly coastal, omit
  paint(0,90,2,95,TERRAIN_COLORS[1]); // seam, omit
  return rgba;
 }
 it("retains inland mountains and lakes, trims minor contact and reports discarded lake marks",()=>{
  const traced=traceTerrainOverlay(fixture(),coast);
  expect(traced.lakeReview).toEqual({trimmed:1,omitted:2});
  const candidate=terrainCandidateFromOverlay(request,traced,42),land=plannedLandMask({landmasses:coast.rings,lakes:[]},W,H);
  expect(candidate.physical.landmasses).toEqual(coast.rings);
  expect(candidate.physical.elevation.peaks.length).toBeGreaterThan(0);
  expect(candidate.physical.lakes).toHaveLength(2);
  const final=decodeTerrain(candidate.overlay);
  const lakeMask=plannedLandMask({landmasses:candidate.physical.lakes.map(l=>l.pts),lakes:[]},W,H);
  for(let i=0;i<final.length;i++){
   expect(final[i]===2).toBe(lakeMask[i]===1);
   if(final[i]===2){expect(land[i]).toBe(1);expect(land[i-1]).toBe(1);expect(land[i+1]).toBe(1);expect(land[i-W]).toBe(1);expect(land[i+W]).toBe(1);}
  }
  expect(candidate.overlay.lakeReview?.omitted).toBe(2);
  const locked=changeGuidedDraft(null,{kind:"captureAndLock",request:{...request,approvedCoastlines:{...coast,proceduralSeed:42}}});
  const skipped=changeGuidedDraft(locked,{kind:"skipRegionOverlay"});
  const saved=changeGuidedDraft(skipped,{kind:"setTerrainOverlay",overlay:traced,seed:42});
  expect(saved.terrainOverlay).toEqual(candidate.overlay);
  expect(saved.physical?.lakes).toHaveLength(2);
  expect(saved.approved).toEqual([]);
 },15000);
 it("recovers a terrain with more than 32 mountain fragments and keeps usable lakes",()=>{
  const rgba=new Uint8ClampedArray(W*H*4);
  const paint=(x0:number,y0:number,x1:number,y1:number,color:readonly number[])=>{
   for(let y=y0;y<y1;y++)for(let x=x0;x<x1;x++)rgba.set([...color,255],(y*W+x)*4);
  };
  paint(30,20,80,24,TERRAIN_COLORS[0]);
  // 90 separate two-by-two mountain marks: larger coherent range should
  // survive along with 79 smaller components, without losing the lake.
  for(let j=0;j<9;j++)for(let i=0;i<10;i++)paint(28+i*5,30+j*4,30+i*5,32+j*4,TERRAIN_COLORS[0]);
  paint(105,44,113,50,TERRAIN_COLORS[1]);
  paint(120,34,121,35,TERRAIN_COLORS[0]); // isolated noise
  const traced=traceTerrainOverlay(rgba,coast);
  const candidate=terrainCandidateFromOverlay(request,traced,42),final=decodeTerrain(candidate.overlay);
  expect(candidate.physical.landmasses).toEqual(coast.rings);
  expect(candidate.physical.lakes).toHaveLength(1);
  expect(candidate.physical.elevation.peaks).toHaveLength(80);
  expect(candidate.physical.elevation.ridges.length).toBeGreaterThan(0);
  expect(candidate.physical.elevation.ridges.length).toBeLessThanOrEqual(40);
  expect(candidate.overlay.mountainReview?.omitted).toBe(12);
  expect(candidate.overlay.mountainReview?.peakOnly).toBe(40);
  for(let x=30;x<80;x++)expect(final[20*W+x]).toBe(1);
  for(let i=0;i<final.length;i++)if(final[i]===1)expect(traced.cells[i]).toBe("1");
  for(const p of candidate.physical.elevation.peaks)expect(final[Math.floor(p.y*H)*W+Math.floor(p.x*W)]).toBe(1);
  const repeated=terrainCandidateFromOverlay(request,candidate.overlay,42);
  expect(repeated.overlay.mountainReview).toEqual(candidate.overlay.mountainReview);
 },30000);
 it("never invents a lake when only a coastal mark is supplied",()=>{
  const rgba=new Uint8ClampedArray(W*H*4);
  for(let y=14;y<16;y++)for(let x=45;x<65;x++)rgba.set([...TERRAIN_COLORS[1],255],(y*W+x)*4);
  expect(()=>traceTerrainOverlay(rgba,coast)).toThrow();
 });
 it("retains independent features when a dense mountain blob exceeds the combined budget",()=>{
  const rgba=new Uint8ClampedArray(W*H*4);
  const paint=(x0:number,y0:number,x1:number,y1:number,color:readonly number[])=>{
   for(let y=y0;y<y1;y++)for(let x=x0;x<x1;x++)rgba.set([...color,255],(y*W+x)*4);
  };
  paint(20,16,150,66,TERRAIN_COLORS[0]); // dense continental blob
  paint(95,45,103,51,TERRAIN_COLORS[1]); // separate usable lake
  paint(70,88,100,91,TERRAIN_COLORS[0]); // narrow independent polar belt
  const traced=traceTerrainOverlay(rgba,coast),candidate=terrainCandidateFromOverlay(request,traced,42);
  expect(traced.traceReview?.mountainsWithheld).toBeGreaterThan(0);
  expect(candidate.physical.lakes).toHaveLength(1);
  expect(candidate.physical.elevation.ridges.length).toBeGreaterThan(0);
  expect(candidate.physical.landmasses).toEqual(coast.rings);
  for(let i=0;i<traced.cells.length;i++)if(traced.cells[i]!=="0")expect(rgba[i*4+3]).toBe(255);
 },15000);
 it("recognises unambiguous pure red and blue and isolates the requested colour",()=>{
  const rgba=new Uint8ClampedArray(W*H*4);
  for(let y=28;y<32;y++)for(let x=35;x<75;x++)rgba.set([255,0,0,255],(y*W+x)*4);
  for(let y=45;y<51;y++)for(let x=95;x<103;x++)rgba.set([0,0,255,255],(y*W+x)*4);
  const mountain=traceTerrainOverlay(rgba,coast,"mountains"),lake=traceTerrainOverlay(rgba,coast,"lakes");
  expect(mountain.cells.includes("1")).toBe(true);expect(mountain.cells.includes("2")).toBe(false);
  expect(lake.cells.includes("2")).toBe(true);expect(lake.cells.includes("1")).toBe(false);
  expect(terrainOverlayPrompt([],"",false,"mountains","sparse")).toContain("MOUNTAINS ONLY");
  expect(terrainOverlayPrompt([],"",false,"lakes","sparse")).toContain("SPARSE RECOVERY");
 });
 it("saves independent mountain and lake passes and retains the other layer exactly",()=>{
  const rgba=fixture(),locked=changeGuidedDraft(null,{kind:"captureAndLock",request:{...request,approvedCoastlines:{...coast,proceduralSeed:42}}});
  const skipped=changeGuidedDraft(locked,{kind:"skipRegionOverlay"});
  const mountains=traceTerrainOverlay(rgba,coast,"mountains");
  const first=changeGuidedDraft(skipped,{kind:"setTerrainOverlay",overlay:mountains,pass:"mountains",seed:42});
  const lake=traceTerrainOverlay(rgba,coast,"lakes");
  const second=changeGuidedDraft(first,{kind:"setTerrainOverlay",overlay:lake,pass:"lakes",seed:99});
  expect(second.physical?.landmasses).toEqual(coast.rings);
  expect(second.physical?.lakes.length).toBeGreaterThan(0);
  expect(second.approved).toEqual([]);
  for(let i=0;i<mountains.cells.length;i++)expect(second.terrainOverlay?.cells[i]==="1").toBe(first.terrainOverlay?.cells[i]==="1");
  expect(second.physical?.elevation.peaks).toEqual(first.physical?.elevation.peaks);
  const conflict=new Uint8ClampedArray(W*H*4);
  for(let y=29;y<33;y++)for(let x=40;x<48;x++)conflict.set([...TERRAIN_COLORS[1],255],(y*W+x)*4);
  const overlap=traceTerrainOverlay(conflict,coast,"lakes");
  expect(()=>changeGuidedDraft(second,{kind:"setTerrainOverlay",overlay:overlap,pass:"lakes",seed:99})).toThrow(/unchanged/);
 },20000);

});


describe("exact region conversion on detailed coasts",()=>{
 it("preserves colour cells, enclosed holes, and narrow coastal land without erosion",()=>{
  const detailed=approvedCoastlinesSchema.parse({version:1,poles:{north:"ice",south:"land"},rings:[
   [[.12,.18],[.76,.18],[.76,.35],[.70,.35],[.70,.41],[.77,.41],[.77,.70],[.40,.70],[.40,.61],[.31,.61],[.31,.70],[.12,.70]],
   [[.82,.30],[.865,.30],[.865,.35],[.82,.35]],[[0,.9],[1,.9],[1,1],[0,1]]
  ]});
  const land=plannedLandMask({landmasses:detailed.rings,lakes:[]},W,H),rgba=new Uint8ClampedArray(W*H*4);
  for(let i=0;i<land.length;i++)if(land[i]){
   const x=(i%W+.5)/W,y=(Math.floor(i/W)+.5)/H;
   const id=y>.9?3:x>.81?2:x>.37&&x<.55&&y>.35&&y<.52?1:0;
   const c=REGION_PALETTE[id];rgba.set([1,3,5].map(k=>parseInt(c.slice(k,k+2),16)).concat(255),i*4);
  }
  const overlay=traceRegionOverlay(rgba,detailed),before=JSON.stringify(overlay),converted=vectorizeRegionOverlay(overlay,detailed);
  expect(converted.coverage).toBeGreaterThan(.97);expect(converted.review.missingLabels).toEqual([]);expect(JSON.stringify(overlay)).toBe(before);
  const claimed=new Uint8Array(W*H),cells=decodeRegionCells(overlay);
  for(const r of converted.regions){
   const id=Number(r.note.match(/region area (\d+)/)?.[1]),mask=plannedLandMask({landmasses:[r.geometry],lakes:[]},W,H);
   const owner=overlay.labels.find(l=>l.id===id)!;
   const parent=plannedLandMask({landmasses:[detailed.rings[owner.anchor!]],lakes:[]},W,H);
   for(let i=0;i<mask.length;i++)if(mask[i]){expect(cells[i]).toBe(id);expect(land[i]).toBe(1);expect(parent[i]).toBe(1);claimed[i]=1;}
  }
  expect(claimed.reduce((n,v)=>n+v,0)).toBe(converted.review.covered);
  const limited=vectorizeRegionOverlay(overlay,detailed,1000);
  expect(limited.regions.length).toBeGreaterThan(0);expect(limited.coverage).toBeLessThan(converted.coverage);
  expect(limited.review.covered).toBeLessThan(limited.review.marked);
 },15000);
});


it("keeps native final art metadata bounded and does not pass flat planning colours to the artist",async()=>{
 const request=guidedRequestSchema.parse({projectId:"00000000-0000-4000-8000-000000000001",brief:"Original",context:"",north:90,south:-90,spanKm:40000,continentCount:2,focusEntryId:null,requestedBiomes:[],coastlineDetail:"exact",islandDensity:"lore",reliefDetail:"smooth",landBalance:"balanced",approvedCoastlines:{...coast,proceduralSeed:42},size:"2048x1024",styleRef:"builtin:painted",regionDensity:"off",label:"World"});
 let d=changeGuidedDraft(null,{kind:"captureAndLock",request});d=changeGuidedDraft(d,{kind:"skipRegionOverlay"});
 for(const layer of ["elevation","hydrology","climate","biomes"] as const){d=changeGuidedDraft(d,{kind:"generateLayer",layer,seed:42});d=changeGuidedDraft(d,{kind:"approve",layer});}
 const refs=atlasLayerReferences(d,"final");expect(refs.map(r=>r.path)).toEqual(["atlas-final-edit"]);
 for(const r of refs){const info=imageSize(new Uint8Array(await r.image.arrayBuffer()));expect(info.width!/info.height!).toBe(2);}
 const prompt=finalAtlasImagePrompt(builtinStyle("builtin:painted")!.rules,"",d.physical!);
 expect(prompt).toContain("not a coloured diagram");expect(prompt).toContain("no padding");
 expect(prompt).toContain("Repaint the ONE attached image");expect(prompt).toContain("Never substitute Earth");expect(prompt).not.toContain("Author\u0027s world direction");
 expect(new TextEncoder().encode(prompt).length).toBeLessThanOrEqual(3500);
 const png=decodeAtlasMaskPng(new Uint8Array(await refs[0].image.arrayBuffer()));
 expect(png.width).toBe(1024);expect(png.height).toBe(512);
 const colorAt=(x:number,y:number)=>Array.from(png.rgba.slice(4*(Math.floor(y*png.height)*png.width+Math.floor(x*png.width)),4*(Math.floor(y*png.height)*png.width+Math.floor(x*png.width))+3));
 const ocean=colorAt(.02,.50),land=colorAt(.40,.40);
 expect(ocean[2]).toBeGreaterThan(ocean[0]);expect(land).not.toEqual(ocean);
 const art=atlasFinalArtworkSchema.parse({id:"00000000-0000-4000-8000-000000000002",artist:"gpt",width:3840,height:1920,mime:"image/webp",bytes:1234});
 expect(atlasFinalPath("user",art)).toBe("user/"+art.id+"/guided-final.webp");
 expect(atlasFinalArtworkSchema.safeParse({...art,width:3840,height:2160}).success).toBe(false);
 const edited=changeGuidedDraft({...d,finalArtwork:art},{kind:"reopen",layer:"biomes"});
 expect(edited.finalArtwork).toBeUndefined();expect(d.approved).toHaveLength(4);
},30000);


it("accepts native Seedream 4K-tier rectangular dimensions above 4096px without enlarging the stored image",()=>{
 const art={id:"00000000-0000-4000-8000-000000000003",artist:"seedream45",width:5760,height:2880,mime:"image/jpeg",bytes:100000};
 expect(atlasFinalArtworkSchema.parse(art).width).toBe(5760);
 expect(atlasFinalArtworkSchema.parse({...art,styleRef:"builtin:painted"}).styleRef).toBe("builtin:painted");
 expect(atlasFinalArtworkSchema.safeParse({...art,width:8192,height:4096}).success).toBe(false);
 expect(atlasFinalArtworkSchema.safeParse({...art,height:2160}).success).toBe(false);
 expect(atlasFinalArtworkSchema.safeParse({...art,artist:"gpt"}).success).toBe(false);
});

it("repairs a legacy saved region overlay for free while preserving approved physical layers",()=>{
 const request=guidedRequestSchema.parse({projectId:"00000000-0000-4000-8000-000000000001",brief:"Original",context:"",north:90,south:-90,spanKm:40000,continentCount:2,focusEntryId:null,requestedBiomes:[],coastlineDetail:"exact",islandDensity:"lore",reliefDetail:"smooth",landBalance:"balanced",approvedCoastlines:{...coast,proceduralSeed:42},size:"2048x1024",styleRef:"builtin:painted",regionDensity:"off",label:"World"});
 const land=plannedLandMask({landmasses:coast.rings,lakes:[]},W,H);
 const legacy={version:1 as const,cells:Array.from(land,(v,i)=>v?(i%W<W/2?"1":"2"):"0").join(""),labels:[{id:1,name:"Western area"},{id:2,name:"Eastern area"}]};
 const locked=changeGuidedDraft(null,{kind:"captureAndLock",request});
 const old=guidedDraftSchema.parse({...locked,regionOverlay:legacy});
 const repaired=changeGuidedDraft(old,{kind:"repairRegionOverlay"});
 expect(repaired.regionOverlay?.version).toBe(2);expect(repaired.regionOverlay?.labels).toHaveLength(4);
 expect(changeGuidedDraft(old,{kind:"approveRegionOverlay"}).regionOverlay).toEqual(repaired.regionOverlay);
 expect(old.regionOverlay).toEqual(legacy);
 let built=changeGuidedDraft(repaired,{kind:"approveRegionOverlay"});
 for(const layer of ["elevation","hydrology","climate","biomes"] as const){built=changeGuidedDraft(built,{kind:"generateLayer",layer,seed:42});built=changeGuidedDraft(built,{kind:"approve",layer});}
 const previouslyApproved=guidedDraftSchema.parse({...built,regionOverlay:legacy});
 const next=changeGuidedDraft(previouslyApproved,{kind:"repairRegionOverlay"});
 expect(next.approved).toEqual(previouslyApproved.approved);expect(next.physical).toEqual(previouslyApproved.physical);
 expect(next.request).toEqual(previouslyApproved.request);expect(next.regionStage).toBe("approved");
 expect(next.regionOverlay).toEqual(repaired.regionOverlay);
},20000);
