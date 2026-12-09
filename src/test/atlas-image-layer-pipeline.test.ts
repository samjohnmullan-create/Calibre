// @vitest-environment node
import {describe,it,expect} from "vitest";
import {approvedCoastlinesSchema} from "@/lib/ek/approved-coastlines";
import {REGION_WIDTH as W,REGION_HEIGHT as H,REGION_PALETTE,traceRegionOverlay,vectorizeRegionOverlay} from "@/lib/ek/atlas-region-overlay";
import {traceTerrainOverlay,terrainOverlayPixels,terrainOverlayPrompt,TERRAIN_COLORS,physicalFromTerrainOverlay} from "@/lib/ek/atlas-terrain-overlay";
import {plannedLandMask} from "@/lib/ek/world-geography";
import {boundaryWithin} from "@/lib/ek/lore-drafts";
import {guidedRequestSchema} from "@/lib/ek/atlas-guided-draft";
import {padAtlasRaster} from "@/lib/ek/ai/atlas-layer-image.server";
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
  expect(()=>traceTerrainOverlay(rgba,coast)).toThrow(/misaligned/);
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
