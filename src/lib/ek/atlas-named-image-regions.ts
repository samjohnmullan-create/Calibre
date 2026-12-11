import {bbox,type Pt,type Rect} from "./geometry";
import {plannedLandMask} from "./world-geography";
import {categoricalPixel} from "./atlas-overlay-mask";
import {traceSphericalMask,simplifySphericalRing} from "./spherical-crust";
import {loreBoundary} from "./lore-drafts";
import {clipBiomeProposalToDryLand} from "./map-biome-clipping";
import {polygonArea} from "./landmass";
import type {NamedAreaLayer} from "./atlas-named-geography-schema";

export const NAMED_IMAGE_WIDTH=1024,NAMED_IMAGE_HEIGHT=512;
export const NAMED_IMAGE_COLORS=["#E53935","#1E88E5","#43A047","#F9A825","#8E24AA","#00ACC1"] as const;
const palette=NAMED_IMAGE_COLORS.map(c=>[1,3,5].map(p=>parseInt(c.slice(p,p+2),16)));
const whole:Pt[]=[[0,0],[1,0],[1,1],[0,1]];
export function namedImageBatchLimit(layer:NamedAreaLayer){return layer==="region"||layer==="state"||layer==="ocean"?NAMED_IMAGE_COLORS.length:1;}
export type NamedImageGuide={frame:Rect,marine:boolean,width:number,height:number,rgba:Uint8ClampedArray,eligible:Uint8Array,land:Pt[][],blocked:Pt[][]};
function local(p:Pt,f:Rect):Pt{return [(p[0]-f.x0)/(f.x1-f.x0),(p[1]-f.y0)/(f.y1-f.y0)];}
function global(p:Pt,f:Rect):Pt{return [f.x0+p[0]*(f.x1-f.x0),f.y0+p[1]*(f.y1-f.y0)];}
/** A continent-local 2:1 projection, with unchanged aspect and some water around the coast. */
export function namedImageFrame(parents:Pt[][],marine:boolean):Rect{
 if(marine)return {x0:0,y0:0,x1:1,y1:1};
 if(!parents.length||parents.some(p=>p.length<3))throw Error("Map the parent continent first.");
 const b=bbox(parents.flat()),span=Math.min(1,Math.max(b.x1-b.x0,b.y1-b.y0)*1.12);
 if(!Number.isFinite(span)||span<=0)throw Error("Invalid parent continent bounds.");
 const x0=Math.max(0,Math.min(1-span,(b.x0+b.x1-span)/2)),y0=Math.max(0,Math.min(1-span,(b.y0+b.y1-span)/2));
 return {x0,y0,x1:x0+span,y1:y0+span};
}
export function makeNamedImageGuide(coasts:Pt[][],parents:Pt[][],blocked:Pt[][],marine:boolean,width=NAMED_IMAGE_WIDTH,height=NAMED_IMAGE_HEIGHT):NamedImageGuide{
 const frame=namedImageFrame(parents,marine),land=marine?coasts:parents;
 const mask=plannedLandMask({landmasses:land.map(p=>p.map(v=>local(v,frame))),lakes:[]},width,height);
 const occupied=plannedLandMask({landmasses:blocked.map(p=>p.map(v=>local(v,frame))),lakes:[]},width,height);
 const eligible=new Uint8Array(mask.length),rgba=new Uint8ClampedArray(mask.length*4);
 for(let i=0;i<mask.length;i++){eligible[i]=Number((marine?!mask[i]:!!mask[i])&&!occupied[i]);const tone=occupied[i]?155:mask[i]?0:255;rgba.set([tone,tone,tone,255],i*4);}
 return {frame,marine,width,height,rgba,eligible,land,blocked};
}
/** Retain only a substantial, representable part of each assigned colour.
 * No convex hull, global-coordinate guess, forced coverage or invented name.
 * Geometry is clipped exactly and checked against the original raster again. */
export function traceNamedImageRegions(rgba:Uint8ClampedArray,guide:NamedImageGuide,count:number){
 const {width:w,height:h,frame,eligible,marine,land,blocked}=guide;
 if(count<1||count>palette.length||rgba.length!==w*h*4)throw Error("Invalid named-region image frame.");
 const cells=new Uint8Array(w*h),inside=new Uint32Array(count),outside=new Uint32Array(count);
 for(let i=0;i<cells.length;i++){
  const c=categoricalPixel(rgba,i,palette.slice(0,count),72);
  if(c<1)continue;
  if(eligible[i]){cells[i]=c;inside[c-1]++;}else outside[c-1]++;
 }
 const accepted:Pt[][]=[];
 return Array.from({length:count},(_,index)=>{
  const n=inside[index];if(n<Math.max(12,w*h*.00008)||outside[index]>Math.max(8,n*.25))return null;
  const mask=Uint8Array.from(cells,c=>Number(c===index+1));
  let contour:Pt[]|undefined;
  try{contour=traceSphericalMask(mask,w,h)[0];}catch{return null;}
  if(!contour)return null;
  for(const eps of [.0005,.001,.002,.003,.005,.008,.012,.018]){
   const candidate=loreBoundary("region",simplifySphericalRing(contour,eps).map(p=>global(p,frame)),400);
   if(!candidate)continue;
   const geometry=clipBiomeProposalToDryLand(candidate,marine?[whole]:land,[...(marine?land:[]),...blocked,...accepted]);
   if(!geometry||polygonArea(geometry)<1e-6)continue;
   const actual=plannedLandMask({landmasses:[geometry.map(p=>local(p,frame))],lakes:[]},w,h);
   let correct=0,extra=0;
   for(let i=0;i<actual.length;i++)if(actual[i]){if(mask[i])correct++;else extra++;}
   if(correct/n<.75||extra>Math.max(8,correct*.025))continue;
   accepted.push(geometry);return {geometry,coverage:correct/n};
  }
  return null;
 });
}
