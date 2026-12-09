import {z} from "zod";
import {categoricalPixel,fillNearbyLand} from "./atlas-overlay-mask";
import type {ApprovedCoastlines} from "./approved-coastlines";
import {plannedLandMask} from "./world-geography";
import type {CoastlineLoreEntry} from "./atlas-silhouette-lore";
import {coastlineLoreScope} from "./atlas-silhouette-lore";
import {maskComponents,componentPolygon} from "./atlas-mask-vectors";
import type {ProposedRegion} from "./world-regions";
import {proposedNaturalRegionsSchema} from "./atlas-overlay-proposals";

export const REGION_WIDTH=192,REGION_HEIGHT=96;
export const REGION_PALETTE=[
 "#E53935","#1E88E5","#43A047","#F9A825","#8E24AA","#00ACC1",
 "#FB8C00","#D81B60","#3949AB","#7CB342","#795548","#00897B",
] as const;
const colors=REGION_PALETTE.map(c=>[1,3,5].map(p=>parseInt(c.slice(p,p+2),16)));
export const regionOverlaySchema=z.object({
 version:z.literal(1),cells:z.string().length(REGION_WIDTH*REGION_HEIGHT).regex(/^[0-9abc]+$/),
 labels:z.array(z.object({id:z.number().int().min(1).max(REGION_PALETTE.length),name:z.string().trim().min(1).max(120)})).min(2).max(REGION_PALETTE.length),
});
export type RegionOverlay=z.infer<typeof regionOverlaySchema>;
export const decodeRegionCells=(v:RegionOverlay)=>Uint8Array.from(v.cells,c=>parseInt(c,16));
export function validateRegionOverlay(v:RegionOverlay,coast:ApprovedCoastlines){
 const overlay=regionOverlaySchema.parse(v),cells=decodeRegionCells(overlay),land=plannedLandMask({landmasses:coast.rings,lakes:[]},REGION_WIDTH,REGION_HEIGHT),counts=new Uint32Array(REGION_PALETTE.length+1);
 let total=0,marked=0;
 for(let i=0;i<land.length;i++){
  if(land[i])total++;
  if(cells[i]){if(!land[i])throw Error("A region extends outside the locked coastline.");marked++;counts[cells[i]]++;}
 }
 const ids=Array.from(counts).flatMap((n,i)=>i&&n?[i]:[]);
 if(!total||marked/total<.75||ids.length<2||ids.some(i=>counts[i]<8)||overlay.labels.length!==ids.length||new Set(overlay.labels.map(l=>l.id)).size!==ids.length||overlay.labels.some(l=>!ids.includes(l.id)))throw Error("The region proposal is incomplete or has invalid area labels. Review or generate a new proposal.");
 return overlay;
}
/** The provider proposes colours, not coastlines or alpha. Discard
 * neutral matte and modest coastal overspill; reject genuinely displaced
 * or incomplete regions before saving any new draft. */
export function traceRegionOverlay(rgba:Uint8ClampedArray,coast:ApprovedCoastlines):RegionOverlay{
 if(rgba.length!==REGION_WIDTH*REGION_HEIGHT*4)throw Error("Invalid region preview dimensions.");
 const land=plannedLandMask({landmasses:coast.rings,lakes:[]},REGION_WIDTH,REGION_HEIGHT),cells=new Uint8Array(land.length),counts=new Uint32Array(REGION_PALETTE.length+1);
 let totalLand=0,inside=0,outside=0,unknown=0;
 for(let i=0;i<land.length;i++){
  totalLand+=land[i];
  const category=categoricalPixel(rgba,i,colors,70);
  if(category<0){unknown++;continue;}
  if(!category)continue;
  if(!land[i]){outside++;continue;}
  cells[i]=category;counts[category]++;inside++;
 }
 if(!totalLand||inside/totalLand<.70||outside/Math.max(1,inside+outside)>.20||unknown/Math.max(1,inside+outside+unknown)>.20)
  throw Error("The proposed region colours do not match enough of the locked land. The coastline is unchanged. Try broader solid regions.");
 for(let i=0;i<cells.length;i++)if(counts[cells[i]]<8)cells[i]=0;
 const ids=[...new Set(cells)].filter(Boolean).sort((a,b)=>a-b);
 fillNearbyLand(cells,land,REGION_WIDTH,REGION_HEIGHT,2);
 return validateRegionOverlay({version:1,cells:Array.from(cells,c=>c.toString(16)).join(""),labels:ids.map(id=>({id,name:"Region "+String(id).padStart(2,"0")}))},coast);
}
export function regionOverlayPixels(overlay:RegionOverlay,selected?:number|null){
 const cells=decodeRegionCells(overlay),rgba=new Uint8ClampedArray(cells.length*4);
 for(let i=0;i<cells.length;i++)if(cells[i]){
  const c=colors[cells[i]-1];rgba.set([...c,selected&&cells[i]!==selected?90:255],i*4);
 }
 return rgba;
}
/** Fixed padded 3:2 GPT Image reference. The central 2:1 rectangle
 * occupies 75% of the height; all later extraction uses that same frame. */
export function paddedRegionReference(coast:ApprovedCoastlines,w=768,h=512){
 if(w%2||h!==w*2/3||w*h>1048576||(h-w/2)%2)throw Error("Invalid padded overlay reference.");
 const mapHeight=w/2,offset=(h-mapHeight)/2,land=plannedLandMask({landmasses:coast.rings,lakes:[]},w,mapHeight),rgba=new Uint8ClampedArray(w*h*4);
 for(let y=0;y<h;y++)for(let x=0;x<w;x++){
  const inMap=y>=offset&&y<offset+mapHeight,value=inMap?(land[(y-offset)*w+x]?0:255):224;
  rgba.set([value,value,value,255],(y*w+x)*4);
 }
 return {width:w,height:h,rgba};
}
export function regionLoreScope(entries:readonly CoastlineLoreEntry[],focus:string|null){
 const coast=coastlineLoreScope(entries,focus),world=coast.find(e=>e.type==="world");
 const realms=new Set(coast.map(e=>e.realm_id));
 if(!coast.length||realms.size!==1)return [];
 const realm=world?.realm_id??coast[0].realm_id;
 return entries.filter(e=>!e.is_secret&&e.type==="region"&&e.realm_id===realm).sort((a,b)=>a.name.localeCompare(b.name)).slice(0,12);
}
export function regionOverlayPrompt(lore:readonly CoastlineLoreEntry[],direction:string,density:string){
 return [
 "Generate ONE flat categorical colour map for the supplied fictional coastline silhouette. The attached image is a 3:2 frame containing a 2:1 map exactly centred vertically, from 12.5% to 87.5% of its height. Preserve that exact frame and every coastline; never substitute Earth.",
 "Fill land with broad, connected, distinct geographic planning areas. Use solid flat colours only from this palette: "+REGION_PALETTE.join(", ")+". Use roughly "+(density==="sparse"?"3–5":density==="dense"?"9–12":"5–8")+" colours where practical. No outlines, gradients, text, symbols, textures, rivers, lakes, mountains, territories or artwork. Use pure white ocean and leave both padding bands neutral grey, just like the input. Transparent alpha is optional; Atlas will clip the colours to the exact locked coastline and create the transparent overlay itself. Do not colour the ocean, move or resize the map.",
 "Regional lore (geographic context only; no ownership claims): "+lore.map(e=>e.name.slice(0,100)+": "+(e.summary??"").slice(0,200)).join("; ").slice(0,3000),
 direction?"This layer's direction: "+direction.slice(0,500):"",
 "Return only the region colour map. Do not print region names; the author will assign the names to selectable colours separately."
 ].filter(Boolean).join("\n");
}
export function regionOverlaySummary(overlay:RegionOverlay){
 const cells=decodeRegionCells(overlay);
 return overlay.labels.map(l=>{
  let n=0,x0=REGION_WIDTH,y0=REGION_HEIGHT,x1=0,y1=0;
  for(let i=0;i<cells.length;i++)if(cells[i]===l.id){const x=i%REGION_WIDTH,y=Math.floor(i/REGION_WIDTH);n++;x0=Math.min(x0,x);y0=Math.min(y0,y);x1=Math.max(x1,x);y1=Math.max(y1,y);}
  return {name:l.name,cells:n,bounds:[x0/REGION_WIDTH,y0/REGION_HEIGHT,(x1+1)/REGION_WIDTH,(y1+1)/REGION_HEIGHT].map(v=>Math.round(v*100)/100)};
 });
}

/** Trace the approved colour groups into the same editable region format
 * used by existing Atlas imports and historical territory anchors.
 * Disconnected components receive their own selectable polygons. */
export function vectorizeRegionOverlay(overlay:RegionOverlay,coast:ApprovedCoastlines){
 const clean=validateRegionOverlay(overlay,coast),cells=decodeRegionCells(clean),regions:ProposedRegion[]=[];
 let covered=0,vertices=0,marked=0,omitted=0;const represented=new Set<number>();
 for(const v of cells)if(v)marked++;
 for(const label of clean.labels){
  let part=0;
  for(const component of maskComponents(cells,label.id,REGION_WIDTH,REGION_HEIGHT)){
   if(component.size<8){omitted++;continue;}
   const candidate=componentPolygon(component.indices,REGION_WIDTH,REGION_HEIGHT,coast.rings,400);
   if(!candidate||regions.length>=60||vertices+candidate.geometry.length>10000){omitted++;continue;}
   part++;represented.add(label.id);vertices+=candidate.geometry.length;covered+=candidate.inside;
   regions.push({label:(label.name+(part>1?" · "+part:"")).slice(0,120),geometry:candidate.geometry,note:"Traced from the approved GPT Image region mask. Boundary is a conservative vector approximation; review before import. No political ownership assigned."});
  }
 }
 const coverage=covered/Math.max(1,marked);
 if(!regions.length||coverage<.70||clean.labels.some(l=>!represented.has(l.id)))throw Error("The coloured regions could not be traced faithfully enough. Review a new region overlay or explicitly use natural geographic regions instead.");
 return {regions:proposedNaturalRegionsSchema.parse(regions),coverage,omitted};
}
