import {z} from "zod";
import {categoricalPixel} from "./atlas-overlay-mask";
import type {Pt} from "./geometry";
import type {ApprovedCoastlines} from "./approved-coastlines";
import type {GuidedRequest} from "./atlas-guided-draft";
import {initialStagedWorld} from "./atlas-staged-geography";
import {plannedLandMask,physicalGrid} from "./world-geography";
import {maskComponents,componentPolygon} from "./atlas-mask-vectors";
import {drainageModel} from "./geography-planning";
import {prepareWorldTerrain} from "./terrain-detail";
import {worldPlanInputSchema,type WorldPlan} from "./world-plan";
import {assertWorldLandBalance,plannedLandCoverage,worldLandBalanceTarget} from "./world-land-balance";
import {coastlineLoreScope,type CoastlineLoreEntry} from "./atlas-silhouette-lore";
import {REGION_WIDTH as W,REGION_HEIGHT as H} from "./atlas-region-overlay";
import {validateElevationLand} from "./elevation";
import {isCanonical} from "./canon-status";

export const TERRAIN_COLORS=[[211,55,38],[25,112,225]] as const;
const lakeReviewSchema=z.object({
 trimmed:z.number().int().min(0).max(W*H),
 omitted:z.number().int().min(0).max(W*H),
});
// The persisted elevation model supports 80 summit anchors and 40 ridges.
// Do not reject an entire usable image because it contains smaller fragments.
const MAX_MOUNTAIN_PEAKS=80,MAX_MOUNTAIN_RIDGES=40;
const mountainReviewSchema=z.object({
 omitted:z.number().int().min(0).max(W*H),
 peakOnly:z.number().int().min(0).max(MAX_MOUNTAIN_PEAKS),
});
export const terrainOverlaySchema=z.object({version:z.literal(1),cells:z.string().length(W*H).regex(/^[012]+$/),lakeReview:lakeReviewSchema.optional(),mountainReview:mountainReviewSchema.optional()});
export type TerrainOverlay=z.infer<typeof terrainOverlaySchema>;
export const decodeTerrain=(overlay:TerrainOverlay)=>Uint8Array.from(overlay.cells,c=>Number(c));
export function validateTerrainOverlay(value:TerrainOverlay,coast:ApprovedCoastlines){
 const overlay=terrainOverlaySchema.parse(value),cells=decodeTerrain(overlay),land=plannedLandMask({landmasses:coast.rings,lakes:[]},W,H);
 let n=0,marks=0;
 for(let i=0;i<land.length;i++){n+=land[i];if(cells[i]){if(!land[i])throw Error("Terrain marks must remain on the approved land.");marks++;}}
 if(marks<8||marks>n*.45)throw Error("The terrain overlay is empty or covers too much land. Use sparse mountain belts and inland lakes.");
 return overlay;
}
/** Repair only small coastal errors, never relocate an inland water body.
 * Preserve the largest connected inland part if it retains >=70% of the
 * proposed blue pixels. Otherwise omit the whole mark and report it.
 * This is also applied to manually submitted masks before vectorisation. */
function inlandLakeMarks(cells:Uint8Array,land:Uint8Array,previous?:TerrainOverlay["lakeReview"]){
 const review={trimmed:previous?.trimmed??0,omitted:previous?.omitted??0};
 const interior=(i:number)=>{
  const x=i%W,y=Math.floor(i/W);
  if(x===0||x===W-1||y===0||y===H-1)return false;
  for(let dy=-1;dy<=1;dy++)for(let dx=-1;dx<=1;dx++)if(!land[i+dy*W+dx])return false;
  return true;
 };
 const components=maskComponents(cells,2,W,H);
 const safe=new Uint8Array(W*H),owner=new Int32Array(W*H).fill(-1);
 // Label the original components once, then find their largest surviving
 // inland fragments in one pass. Thousands of stray blue pixels must not
 // trigger a full raster scan for each speck.
 for(let k=0;k<components.length;k++)for(const i of components[k].indices){
  cells[i]=0;owner[i]=k;if(interior(i))safe[i]=2;
 }
 const largest=new Map<number,{size:number;indices:number[]}>();
 for(const c of maskComponents(safe,2,W,H)){
  const k=owner[c.indices[0]];
  if(!largest.has(k))largest.set(k,c);
 }
 for(let k=0;k<components.length;k++){
  const c=components[k],kept=largest.get(k);
  if(!kept||kept.size<4||kept.size/c.size<.70){review.omitted++;continue;}
  if(kept.size!==c.size)review.trimmed++;
  for(const i of kept.indices)cells[i]=2;
 }
 return review;
}
const withReview=(cells:Uint8Array,review:{trimmed:number;omitted:number},mountains?:TerrainOverlay["mountainReview"]):TerrainOverlay=>({
 version:1,cells:Array.from(cells).join(""),...(review.trimmed||review.omitted?{lakeReview:review}:{}),
 ...(mountains&&(mountains.omitted||mountains.peakOnly)?{mountainReview:mountains}:{}),
});
/** Connected components are ranked by original marked area. Remove only
 * unrepresentable noise or excess small marks, without joining across
 * unmarked land, rivers, lakes or ocean. Retain the accepted red raster. */
function mountainMarks(cells:Uint8Array,previous?:TerrainOverlay["mountainReview"]){
 const review={omitted:previous?.omitted??0,peakOnly:0};
 const components=maskComponents(cells,1,W,H),kept:typeof components=[];
 for(const c of components){
  if(c.size<4||kept.length>=MAX_MOUNTAIN_PEAKS){review.omitted++;for(const i of c.indices)cells[i]=0;}
  else kept.push(c);
 }
 return {kept,review};
}
export function traceTerrainOverlay(rgba:Uint8ClampedArray,coast:ApprovedCoastlines){
 if(rgba.length!==W*H*4)throw Error("Unexpected terrain overlay dimensions.");
 const land=plannedLandMask({landmasses:coast.rings,lakes:[]},W,H),cells=new Uint8Array(W*H);
 let marks=0,off=0,unknown=0;
 for(let i=0;i<land.length;i++){
  const category=categoricalPixel(rgba,i,TERRAIN_COLORS,80);
  if(category<0){unknown++;continue;}
  if(!category)continue;
  if(!land[i]){off++;if(category===2)cells[i]=category;continue;}
  marks++;cells[i]=category;
 }
 // Large image displacement is still an invalid proposal, not something
 // to repair. Keep offshore blue pixels until individual lakes are assessed.
 if(off/Math.max(1,marks+off)>.15||unknown/Math.max(1,marks+off+unknown)>.20)throw Error("Terrain marks are misaligned with the locked land or contain unsupported colours.");
 const review=inlandLakeMarks(cells,land);
 const mountains=mountainMarks(cells);
 return validateTerrainOverlay(withReview(cells,review,mountains.review),coast);
}
export function terrainOverlayPixels(overlay:TerrainOverlay){
 const cells=decodeTerrain(overlay),rgba=new Uint8ClampedArray(cells.length*4);
 for(let i=0;i<cells.length;i++)if(cells[i])rgba.set([...TERRAIN_COLORS[cells[i]-1],255],i*4);
 return rgba;
}
export function terrainLoreScope(entries:readonly CoastlineLoreEntry[],focus:string|null){
 const scope=coastlineLoreScope(entries,focus);
 if(!scope.length||new Set(scope.map(e=>e.realm_id)).size!==1)return [];
 const realm=scope[0].realm_id;
 const terrain=/mountain|ridge|range|summit|volcan|plateau|lake|inland sea|highland|valley|glacier/i;
 return entries.filter(e=>!e.is_secret&&e.realm_id===realm&&isCanonical(e.properties)&&["world","continent","region","landmark"].includes(e.type)&&terrain.test(e.name+" "+(e.summary??""))).slice(0,18);
}
export function terrainOverlayPrompt(entries:readonly CoastlineLoreEntry[],direction:string,hasRegions:boolean){
 return [
 "Generate ONE two-colour terrain-marking map for the supplied fictional coastline. All references use the same 3:2 frame with a centred 2:1 map occupying the middle 75% of the height. Preserve positions and scale. The black-and-white silhouette is immutable; never draw or change coastlines.",
 hasRegions?"The second reference contains approved region colours for placement context only. Do not copy those colours into this image.":"",
 "Use only flat #D33726 (red) for narrow connected major mountain belts and #1970E1 (blue) for compact enclosed inland lake shapes. Draw each named mountain range as a coherent continuous ribbon of terrain, with separate ranges only where geography warrants them. Do not use stippling, scattered individual triangles, decorative mountain symbols, broken dashed strokes or texture. Place marks entirely on permanent land. Leave a generous inland margin (at least 3% of map height) of unmarked land between each blue lake and the coastline, polar edge or longitude seam. Prefer fewer, compact, clearly enclosed lakes to coastal lagoons. Keep blue lake shapes separate from red mountain areas. Use pure white for all remaining pixels and neutral grey padding (transparent alpha is also acceptable). Atlas removes neutral background and enforces the locked land mask itself. No labels, gradients, shading, text, borders, rivers, forests or finished artwork.",
 "Terrain lore only: "+entries.map(e=>e.name.slice(0,100)+": "+(e.summary??"").slice(0,230)).join("; ").slice(0,3600),
 direction?"This terrain pass only: "+direction.slice(0,500):"",
 "Return only the two-colour markings on a neutral background, not the reference image."
 ].filter(Boolean).join("\n");
}
const point=(i:number):Pt=>[(i%W+.5)/W,(Math.floor(i/W)+.5)/H];
/** Four-connected in-mask path; no straight shortcut across water. */
function componentPath(indices:number[]){
 const allowed=new Uint8Array(W*H);for(const i of indices)allowed[i]=1;
 function walk(start:number){
  const prev=new Int32Array(W*H).fill(-1),dist=new Int32Array(W*H).fill(-1),q=[start];dist[start]=0;
  for(let k=0;k<q.length;k++){const i=q[k],x=i%W,y=Math.floor(i/W);
   for(const j of [x?i-1:-1,x<W-1?i+1:-1,y?i-W:-1,y<H-1?i+W:-1])if(j>=0&&allowed[j]&&dist[j]<0){dist[j]=dist[i]+1;prev[j]=i;q.push(j);}
  }
  return {last:q[q.length-1],prev};
 }
 const a=walk(indices[0]).last,b=walk(a),path:number[]=[];
 for(let i=b.last;i!==-1;i=b.prev[i])path.push(i);
 const reduced=path.filter((i,k)=>k===0||k===path.length-1||i-path[k-1]!==path[k+1]-i);
 // If the staircase path is too complex, simplify only where every
 // sampled cell remains in this exact red component. No water shortcuts.
 if(reduced.length>40){
  const follows=(a:number,b:number)=>{
   const ax=a%W,ay=Math.floor(a/W),bx=b%W,by=Math.floor(b/W);
   const steps=Math.max(1,Math.ceil(Math.hypot(bx-ax,by-ay)*2));
   for(let i=0;i<=steps;i++){
    const x=Math.floor(ax+.5+(bx-ax)*i/steps),y=Math.floor(ay+.5+(by-ay)*i/steps);
    if(!allowed[y*W+x])return false;
   }
   return true;
  };
  const simplified=[reduced[0]];let i=0;
  while(i<reduced.length-1&&simplified.length<=40){
   // Bound search cost even for a very long, convoluted mask.
   let j=Math.min(i+64,reduced.length-1);
   while(j>i+1&&!follows(reduced[i],reduced[j]))j--;
   simplified.push(reduced[j]);i=j;
  }
  if(i===reduced.length-1&&simplified.length<=40)return {path,points:simplified.map(point)};
 }
 return {path,points:reduced.length<=40?reduced.map(point):null};
}
/** Convert a visual proposal to a physical candidate. Elevations are
 * estimated; inland lake vectors and the saved blue mask use the same
 * accepted geometry. Report any lake corrections before author approval. */
export function terrainCandidateFromOverlay(request:GuidedRequest,overlay:TerrainOverlay,seed:number):{overlay:TerrainOverlay;physical:WorldPlan}{
 const coast=request.approvedCoastlines,cells=decodeTerrain(validateTerrainOverlay(overlay,coast));
 const base=initialStagedWorld(request,seed),land=plannedLandMask(base,W,H),review=inlandLakeMarks(cells,land,overlay.lakeReview);
 const {kept:mountains,review:mountainReview}=mountainMarks(cells,overlay.mountainReview),wet=maskComponents(cells,2,W,H).filter(c=>c.size>=4);
 const peaks:WorldPlan["elevation"]["peaks"]=[],ridges:WorldPlan["elevation"]["ridges"]=[],lakes:WorldPlan["lakes"]=[];
 const extra:typeof peaks=[];
 for(const m of mountains){
  const {path,points}=componentPath(m.indices),center=point(path[Math.floor(path.length/2)]),height=1800+Math.min(2800,Math.round(Math.sqrt(m.size)*140)),width=Math.min(.035,Math.max(.008,m.size/Math.max(path.length,1)/H*.55));
  const ridge=points&&points.length>=2&&ridges.length<MAX_MOUNTAIN_RIDGES;
  if(ridge)ridges.push({pts:points!,m:height,w:width});
  else mountainReview.peakOnly++;
  const peak=(p:Pt)=>({x:p[0],y:p[1],m:Math.min(7800,height+450),r:width,name:""});
  // Reserve one anchor for every retained fragment before giving any
  // complex range additional summits. A large fragmented image must not
  // silently consume the whole peak budget on its first few components.
  peaks.push(peak(center));
  if(!ridge&&m.size>=8){
   for(const fraction of [.2,.8]){
    const p=point(path[Math.floor(path.length*fraction)]);
    if(p[0]!==center[0]||p[1]!==center[1])extra.push(peak(p));
   }
  }
 }
 peaks.push(...extra.slice(0,MAX_MOUNTAIN_PEAKS-peaks.length));
 peaks.forEach((p,i)=>p.name="Proposed summit "+(i+1));
 // Review each independent lake instead of rejecting the whole terrain.
 // Do not let conversion add water pixels, connect to the ocean or shrink
 // dry land below the selected balance. Preserve the other valid features.
 const target=worldLandBalanceTarget(request.landBalance);
 for(const c of wet){
  for(const i of c.indices)cells[i]=0;
  if(lakes.length>=20){review.omitted++;continue;}
  const poly=componentPolygon(c.indices,W,H,coast.rings,40);
  if(!poly||poly.inside/c.size<.70){review.omitted++;continue;}
  const lake={name:"Proposed lake "+(lakes.length+1),pts:poly.geometry};
  if(target&&(plannedLandCoverage({...base,lakes:[...lakes,lake]})??0)<target.min){review.omitted++;continue;}
  const accepted=plannedLandMask({landmasses:[poly.geometry],lakes:[]},W,H);
  if(c.indices.some(i=>accepted[i]&&land[i]!==1)){review.omitted++;continue;}
  if(poly.inside<c.size)review.trimmed++;
  lakes.push(lake);
  for(const i of c.indices)if(accepted[i])cells[i]=2;
 }
 if(!peaks.length&&!lakes.length)throw Error("No usable mountains or lakes were found.");
 const checked=validateElevationLand({...base.elevation,lowlandM:100,peaks,ridges,plateaus:[],notes:"GPT Image terrain marks converted to estimated elevation anchors and inland lake outlines. "+(mountainReview.omitted?mountainReview.omitted+" minor/excess mountain marks omitted. ":"")+(mountainReview.peakOnly?mountainReview.peakOnly+" mountain marks represented by summits instead of continuous ridges. ":"")+"Review geological consistency."},land,W,H);
 if(checked.peaks.length!==peaks.length||checked.ridges.length!==ridges.length)throw Error("A mountain belt crosses the approved coast.");
 const wetPlan={...base,elevation:checked,lakes,rivers:[],biomes:[]};
 assertWorldLandBalance(wetPlan,request.landBalance);
 const rivers=drainageModel(physicalGrid(wetPlan,2,true,160),{routeFlats:true}).streams;
 const physical=worldPlanInputSchema.parse(prepareWorldTerrain({...wetPlan,rivers},request.reliefDetail,seed,2,true));
 return {overlay:validateTerrainOverlay(withReview(cells,review,mountainReview),coast),physical};
}
export function physicalFromTerrainOverlay(request:GuidedRequest,overlay:TerrainOverlay,seed:number):WorldPlan{
 return terrainCandidateFromOverlay(request,overlay,seed).physical;
}
