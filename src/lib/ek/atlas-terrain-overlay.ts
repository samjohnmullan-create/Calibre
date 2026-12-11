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
export const terrainPassSchema=z.enum(["both","mountains","lakes"]);
export type TerrainPass=z.infer<typeof terrainPassSchema>;
export const terrainDensitySchema=z.enum(["normal","sparse"]);
export type TerrainDensity=z.infer<typeof terrainDensitySchema>;
const MAX_TERRAIN_SHARE=.45;
const terrainTraceReviewSchema=z.object({mountainsWithheld:z.number().int().min(0).max(W*H),lakesWithheld:z.number().int().min(0).max(W*H),mountainsThinned:z.number().int().min(0).max(W*H),ignoredColours:z.number().int().min(0).max(W*H)});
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
export const terrainOverlaySchema=z.object({version:z.literal(1),cells:z.string().length(W*H).regex(/^[012]+$/),lakeReview:lakeReviewSchema.optional(),mountainReview:mountainReviewSchema.optional(),traceReview:terrainTraceReviewSchema.optional()});
export type TerrainOverlay=z.infer<typeof terrainOverlaySchema>;
export const decodeTerrain=(overlay:TerrainOverlay)=>Uint8Array.from(overlay.cells,c=>Number(c));
export function validateTerrainOverlay(value:TerrainOverlay,coast:ApprovedCoastlines){
 const overlay=terrainOverlaySchema.parse(value),cells=decodeTerrain(overlay),land=plannedLandMask({landmasses:coast.rings,lakes:[]},W,H);
 let n=0,marks=0;
 for(let i=0;i<land.length;i++){n+=land[i];if(cells[i]){if(!land[i])throw Error("Terrain marks must remain on the approved land.");marks++;}}
 if(marks<4)throw Error("No traceable terrain marks remain on the locked land. Try mountains or lakes separately.");
 if(marks>n*MAX_TERRAIN_SHARE)throw Error("Terrain marks cover too much of the locked land. Use narrow mountain belts or smaller inland lakes.");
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
const withReview=(cells:Uint8Array,review:{trimmed:number;omitted:number},mountains?:TerrainOverlay["mountainReview"],traceReview?:TerrainOverlay["traceReview"]):TerrainOverlay=>({
 version:1,cells:Array.from(cells).join(""),...(review.trimmed||review.omitted?{lakeReview:review}:{}),
 ...(mountains&&(mountains.omitted||mountains.peakOnly)?{mountainReview:mountains}:{}),
 ...(traceReview&&Object.values(traceReview).some(n=>n>0)?{traceReview}:{}),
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
/** Some image providers return pure red/blue instead of our specified
 * hex values. Recognise saturated, unambiguous colour families only.
 * Neutral matte and other hues remain unmarked or unsupported. */
function terrainPixel(rgba:Uint8ClampedArray,i:number){
 const category=categoricalPixel(rgba,i,TERRAIN_COLORS,80);
 if(category>=0)return category;
 const [r,g,b]=rgba.subarray(i*4,i*4+3);
 if(r>=130&&r-g>=65&&r-b>=65)return 1;
 if(b>=130&&b-r>=65&&b-g>=40)return 2;
 return -1;
}
const emptyTraceReview=()=>({mountainsWithheld:0,lakesWithheld:0,mountainsThinned:0,ignoredColours:0});
/** Keep plausible independent features instead of rejecting a whole layer
 * for one large blob. Thin only broad elongated red belts, never lake
 * outlines; every retained mark remains a subset of the supplied pixels.
 * If nothing is usable the caller must retain the previous saved draft. */
function fitTerrainBudget(cells:Uint8Array,land:Uint8Array,review:ReturnType<typeof emptyTraceReview>,limit:number,protectedCategory=0){
 const count=()=>cells.reduce((n,v)=>n+Number(v!==0),0);
 if(count()<=limit)return;
 const dry=land.reduce((n,v)=>n+v,0);
 if(protectedCategory!==1){
  for(const c of maskComponents(cells,1,W,H)){
   if(count()<=limit)break;
   if(c.size<dry*.08)continue;
   let x0=W,y0=H,x1=0,y1=0;
   for(const i of c.indices){const x=i%W,y=Math.floor(i/W);x0=Math.min(x0,x);x1=Math.max(x1,x);y0=Math.min(y0,y);y1=Math.max(y1,y);}
   const long=Math.max(x1-x0+1,y1-y0+1),short=Math.min(x1-x0+1,y1-y0+1);
   if(long<short*2||short<3)continue;
   // Inward erosion is bounded to two cells. Keep the original if the
   // belt would split or disappear, or if most of its pixels would vanish.
   let mask=new Uint8Array(W*H);for(const i of c.indices)mask[i]=1;
   for(let pass=0;pass<2;pass++){
    const next=mask.slice();
    for(const i of c.indices)if(mask[i]&&(i%W===0||i%W===W-1||i<W||i>=W*(H-1)||!mask[i-1]||!mask[i+1]||!mask[i-W]||!mask[i+W]))next[i]=0;
    const parts=maskComponents(next,1,W,H);
    if(parts.length!==1||parts[0].size<c.size*.4)break;
    mask=next;
   }
   const kept=mask.reduce((n,v)=>n+v,0);
   if(kept<c.size){for(const i of c.indices)if(!mask[i])cells[i]=0;review.mountainsThinned++;}
  }
 }
 if(count()<=limit)return;
 // Withhold the largest oversized features first. This preserves smaller
 // independent ranges and lakes without inventing a new location.
 const parts=[...(protectedCategory===1?[]:maskComponents(cells,1,W,H).map(c=>({...c,category:1}))),...(protectedCategory===2?[]:maskComponents(cells,2,W,H).map(c=>({...c,category:2})))].sort((a,b)=>b.size-a.size);
 let total=count();
 for(const c of parts){
  if(total<=limit)break;
  for(const i of c.indices)cells[i]=0;
  total-=c.size;
  if(c.category===1)review.mountainsWithheld++;else review.lakesWithheld++;
 }
}
export function traceTerrainOverlay(rgba:Uint8ClampedArray,coast:ApprovedCoastlines,pass:TerrainPass="both"){
 if(rgba.length!==W*H*4)throw Error("Unexpected terrain overlay dimensions.");
 const land=plannedLandMask({landmasses:coast.rings,lakes:[]},W,H),cells=new Uint8Array(W*H);
 const on=[0,0,0],off=[0,0,0],review=emptyTraceReview();
 for(let i=0;i<land.length;i++){
  const category=terrainPixel(rgba,i);
  if(category<0){review.ignoredColours++;continue;}
  if(!category)continue;
  if((pass==="mountains"&&category!==1)||(pass==="lakes"&&category!==2))continue;
  if(!land[i]){off[category]++;if(category===2)cells[i]=category;continue;}
  on[category]++;cells[i]=category;
 }
 const total=on[1]+on[2]+off[1]+off[2];
 if(review.ignoredColours/Math.max(1,total+review.ignoredColours)>.20)throw Error("Terrain image contains unsupported colours rather than a red or blue overlay. Try a single sparse layer.");
 // A badly displaced category is withheld, but an independently aligned
 // category can still be reviewed. Minor lake contact is handled below.
 for(const category of [1,2]){
  if(off[category]/Math.max(1,on[category]+off[category])<=.15)continue;
  const n=maskComponents(cells,category,W,H).length;
  if(category===1)review.mountainsWithheld+=Math.max(1,n);else review.lakesWithheld+=Math.max(1,n);
  for(let i=0;i<cells.length;i++)if(cells[i]===category)cells[i]=0;
 }
 const lakes=inlandLakeMarks(cells,land);
 const mountains=mountainMarks(cells);
 fitTerrainBudget(cells,land,review,Math.floor(land.reduce((n,v)=>n+v,0)*MAX_TERRAIN_SHARE));
 if(cells.reduce((n,v)=>n+Number(v!==0),0)<4)throw Error(total?"No usable terrain remains after clipping, alignment and coverage checks. Try one sparse layer.":"The image contains no recognised "+(pass==="both"?"red mountain or blue lake":pass==="mountains"?"red mountain":"blue lake")+" marks. Try a single sparse layer.");
 return validateTerrainOverlay(withReview(cells,lakes,mountains.review,review),coast);
}
/** Replace only the requested unapproved layer. Never erase a previous
 * feature because the new image is missing or overlaps it. */
export function mergeTerrainOverlay(previous:TerrainOverlay|undefined,incoming:TerrainOverlay,coast:ApprovedCoastlines,pass:TerrainPass){
 if(pass==="both")return validateTerrainOverlay(incoming,coast);
 const keep=pass==="mountains"?2:1,add=pass==="mountains"?1:2;
 if(incoming.cells.includes(String(keep))||!incoming.cells.includes(String(add)))throw Error("The incoming overlay must contain only the requested terrain layer.");
 if(!previous)return validateTerrainOverlay(incoming,coast);
 const old=decodeTerrain(validateTerrainOverlay(previous,coast)),fresh=decodeTerrain(validateTerrainOverlay(incoming,coast));
 const cells=new Uint8Array(W*H),land=plannedLandMask({landmasses:coast.rings,lakes:[]},W,H);
 const review={...emptyTraceReview(),...incoming.traceReview};
 if(keep===1){review.mountainsWithheld=previous.traceReview?.mountainsWithheld??0;review.mountainsThinned=previous.traceReview?.mountainsThinned??0;}
 else review.lakesWithheld=previous.traceReview?.lakesWithheld??0;
 for(let i=0;i<cells.length;i++)if(old[i]===keep)cells[i]=keep;
 for(const c of maskComponents(fresh,add,W,H)){
  if(c.indices.some(i=>cells[i]===keep)){if(add===1)review.mountainsWithheld++;else review.lakesWithheld++;continue;}
  for(const i of c.indices)cells[i]=add;
 }
 fitTerrainBudget(cells,land,review,Math.floor(land.reduce((n,v)=>n+v,0)*MAX_TERRAIN_SHARE),keep);
 if(!cells.some(v=>v===add))throw Error("No new "+pass+" could be retained without conflicting with the existing layer. Your previous terrain is unchanged.");
 const lakeReview=(keep===2?previous.lakeReview:incoming.lakeReview)??{trimmed:0,omitted:0};
 const mountainReview=keep===1?previous.mountainReview:incoming.mountainReview;
 return validateTerrainOverlay(withReview(cells,lakeReview,mountainReview,review),coast);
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
export function terrainOverlayPrompt(entries:readonly CoastlineLoreEntry[],direction:string,hasRegions:boolean,pass:TerrainPass="both",density:TerrainDensity="normal"){
 return [
 "Generate ONE "+(pass==="both"?"two-colour":pass==="mountains"?"red-only":"blue-only")+" terrain-marking map for the supplied fictional coastline. All references use the same 3:2 frame with a centred 2:1 map occupying the middle 75% of the height. Preserve positions and scale. The black-and-white silhouette is immutable; never draw or change coastlines.",
 hasRegions?"The second reference contains approved region colours for placement context only. Do not copy those colours into this image.":"",
 pass==="both"?"Use only flat #D33726 (red) for mountain belts and #1970E1 (blue) for enclosed inland lakes.":pass==="mountains"?"MOUNTAINS ONLY: use flat #D33726 red for narrow mountain belts. Do not draw lakes or any blue pixels.":"LAKES ONLY: use flat #1970E1 blue for compact enclosed inland lake shapes. Do not draw mountains or red pixels.",
 pass!=="lakes"?"Draw major mountain ranges as coherent, thin continuous ribbons, not filled highland areas, scattered triangles, decorative mountain symbols, stippling or texture.":"",
 pass!=="mountains"?"Leave a generous inland margin (at least 3% of map height) between each blue lake and coast, polar edge or longitude seam. Prefer fewer compact, enclosed lakes to lagoons. Do not join lakes to the ocean.":"",
 "All coloured marks must be entirely on permanent land. Keep red and blue shapes separate. Use pure white for unmarked pixels and neutral grey padding (transparent alpha is acceptable). Atlas removes neutral background and enforces the locked land mask itself. No labels, gradients, shading, text, borders, rivers, forests or finished artwork.",
 density==="sparse"?"SPARSE RECOVERY: use only a few narrow coherent major ranges or a few compact inland lakes, never fill a continent. Aim for under 10% of permanent land marked.":"Keep the majority of land blank. Aim for under 20% of permanent land marked, with narrow belts and compact lakes.",
 "Terrain lore only: "+entries.map(e=>e.name.slice(0,100)+": "+(e.summary??"").slice(0,230)).join("; ").slice(0,3600),
 direction?"This terrain pass only: "+direction.slice(0,500):"",
 "Return only the requested "+(pass==="both"?"two-colour":pass==="mountains"?"red":"blue")+" markings on a neutral background, not the reference image."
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
 return {overlay:validateTerrainOverlay(withReview(cells,review,mountainReview,overlay.traceReview),coast),physical};
}
export function physicalFromTerrainOverlay(request:GuidedRequest,overlay:TerrainOverlay,seed:number):WorldPlan{
 return terrainCandidateFromOverlay(request,overlay,seed).physical;
}
