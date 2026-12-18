import { ATLAS_TERRAIN_ONLY } from "../world-artwork-prompt";
import {encodeAtlasPng} from "./atlas-geography-png.server";
import {layeredRaster} from "../atlas-layered-render";
import {SHORE_SAND,SHORE_ESTUARY} from "../atlas-coastal-materials";
import {atlasEnvironmentPrompt,DEFAULT_ATLAS_ENVIRONMENT,type AtlasEnvironmentStyle} from "../atlas-environment-style";
import {paddedRegionReference,regionOverlayPixels,scopeRegionOverlay,REGION_WIDTH,REGION_HEIGHT} from "../atlas-region-overlay";
import type {GuidedDraft} from "../atlas-guided-draft";
import type {LoadedReference} from "./artwork-reference.server";
import {rulesToPrompt,type StyleRules} from "../map-styles";
import {plannedLandCoverage} from "../world-land-balance";
import {polarDirection} from "../polar-settings";
import type {WorldPlan} from "../world-plan";
/** Native GPT 3:2 frame with the 2:1 map in its central 75%. Exact
 * frame shared by silhouette, categorical overlays and rendered terrain. */
export function padAtlasRaster(rgba:Uint8ClampedArray,w:number,h:number){
 if(w!==h*2||rgba.length!==w*h*4)throw Error("Invalid Atlas reference raster.");
 const width=768,height=512,offset=64,mapH=384,out=new Uint8ClampedArray(width*height*4);
 for(let y=0;y<height;y++)for(let x=0;x<width;x++){
  const i=(y*width+x)*4;
  if(y<offset||y>=offset+mapH){out.set([224,224,224,255],i);continue;}
  const j=(Math.min(h-1,Math.floor((y-offset+.5)*h/mapH))*w+Math.min(w-1,Math.floor((x+.5)*w/width)))*4;
  out.set(rgba.subarray(j,j+4),i);
 }
 return {width,height,rgba:out};
}
export function layerReference(frame:{width:number;height:number;rgba:Uint8ClampedArray},path:string,label:string):LoadedReference{
 return {path,label,image:new Blob([new Uint8Array(encodeAtlasPng(frame.width,frame.height,frame.rgba))],{type:"image/png"})};
}
/** One finished-looking, registered source image for an image-edit request.
 * Exact pixel-centre land/lake masks are composited with smoothly shaded
 * terrain. The guide is not the final output and is never imported instead
 * of the native AI result. All artists see the same source and orientation. */
export function atlasFinalEditRaster(plan:WorldPlan,environment:AtlasEnvironmentStyle=DEFAULT_ATLAS_ENVIRONMENT){
 const {width,height,land,water,mainland,wet,shoreMaterials}=layeredRaster(plan,"builtin:painted",1024,undefined,environment);
 const rgba=water.slice();
 for(let i=0;i<wet.length;i++){
  if(wet[i])rgba.set(land.subarray(i*4,i*4+4),i*4);
  else if(mainland[i])rgba.set([45,109,147,255],i*4);
 }
 // A crisp, one-pixel ink outline on the inside of the accepted land.
 // Preserve every source pixel's land/water ownership and the world seam.
 for(let y=0;y<height;y++)for(let x=0;x<width;x++){
  const i=y*width+x;
  if(!wet[i])continue;
  if(wet[y*width+(x+width-1)%width]&&wet[y*width+(x+1)%width]&&(y===0||wet[i-width])&&(y===height-1||wet[i+width]))continue;
  // Do not bury a beach beneath an equally wide dark ink stroke.
  const material=shoreMaterials?.[i],ink=material===SHORE_SAND?.04:material===SHORE_ESTUARY?.13:.32;
  for(let c=0;c<3;c++)rgba[i*4+c]=Math.round(rgba[i*4+c]*(1-ink)+[62,55,40][c]*ink);
 }
 // Keep river lines in the registered guide, at their approved locations.
 // Do not put political, regional, grid or annotation marks in the image.
 for(const river of plan.rivers)for(let j=1;j<river.pts.length;j++){
  const a=river.pts[j-1],b=river.pts[j],dx=(b[0]-a[0])*width,dy=(b[1]-a[1])*height;
  const steps=Math.max(1,Math.ceil(Math.hypot(dx,dy)*2));
  for(let k=0;k<=steps;k++){
   const x=Math.min(width-1,Math.max(0,Math.floor(a[0]*width+dx*k/steps))),y=Math.min(height-1,Math.max(0,Math.floor(a[1]*height+dy*k/steps))),i=y*width+x;
   if(wet[i])rgba.set([43,105,143,255],i*4);
  }
 }
 return {width,height,rgba};
}
export function atlasLayerReferences(draft:GuidedDraft,stage:"regions"|"terrain"|"final",environment?:AtlasEnvironmentStyle){
 if(stage==="final"){
  if(!draft.physical)throw Error("Approved terrain missing.");
  return [layerReference(atlasFinalEditRaster(draft.physical,environment),"atlas-final-edit","The approved world with climate-specific land materials, coastal sand and modelled water depths; preserve its geography and local environments")];
 }
 const refs=[layerReference(paddedRegionReference(draft.request.approvedCoastlines),"atlas-coastline","Immutable coastline reference")];
 if(stage!=="regions"&&draft.regionStage==="approved"&&draft.regionOverlay)refs.push(layerReference(padAtlasRaster(regionOverlayPixels(scopeRegionOverlay(draft.regionOverlay,draft.request.approvedCoastlines)),REGION_WIDTH,REGION_HEIGHT),"atlas-regions","Approved planning regions; do not paint these colours"));

 return refs;
}
/** Keep the decisive edit instructions first and compact enough for
 * Seedream's local prompt budget. Do not include a world-generation brief,
 * lore review summaries, references to other worlds, or region boxes. */
function bounded(value:string,max:number){
 const encoder=new TextEncoder();let out="",bytes=0;
 for(const c of value){const n=encoder.encode(c).length;if(bytes+n>max)break;out+=c;bytes+=n;}
 return out;
}
export function finalAtlasImagePrompt(rules:StyleRules,direction:string,plan?:WorldPlan,environment:AtlasEnvironmentStyle=DEFAULT_ATLAS_ENVIRONMENT){
 const coverage=plan?plannedLandCoverage(plan):null;
 const styleRules=rulesToPrompt(rules);
 const satellite=/sensor-captured|photoreal orbital|satellite photograph/i.test(rules.terrain);
 const authored=(plan?.customBiomes??[]).filter(b=>plan?.biomes.some(zone=>zone.kind===b.id)).map(b=>b.name+": "+b.color+(b.look?" "+b.look:"")).join("; ");
 const core=[
 (satellite?"PHOTOGRAPHIC IMAGE EDIT. Reconstruct the approved fictional world as a sensor-captured nadir photograph, not a painting. ":"IMAGE EDIT. Repaint the ONE attached image, the approved fictional world. ")+"Preserve every continent, island, peninsula, bay, lake, river and ridge at its exact position, shape and scale. Keep each vegetation zone in its designated area, with soft organic edges. Change appearance only; never redraw, move, mirror, rotate or resize geography. Never substitute Earth.",
 (satellite?"Output true-colour satellite photography. No brushwork or pigment; fantasy colours are natural materials. At orbital scale use fine, low-contrast variation. No individual trees, leaves, rocks, ripples or repeating tiles. Ocean fills all open water. No black or transparent background. ":"Output a polished cartographic illustration, not a coloured diagram or height map. ")+"Full-frame 2:1 equirectangular projection with no padding, border or cropping. Left/right edges join. No text, grid, region borders, symbols, legend or compass. Coastlines override style conflicts.",
 plan?("Preserve "+(plan.landmasses?.length??0)+" land outlines"+(coverage===null?"":", about "+Math.round(coverage*100)+"% land")+". Follow the attached image rather than inventing geography."):"",
 plan?.polarSettings?polarDirection(plan.polarSettings)+" Floating sea ice is water.":"",
 "Render existing mountains as fine coherent ridges with valleys and foothills. Preserve local environmental colours and differences instead of a uniform global colour scheme.",
 atlasEnvironmentPrompt(environment),
 ATLAS_TERRAIN_ONLY,
 "Respect the selected art medium; muted or monochrome styles express the same differences through tones and texture. Do not output a generic world map."
 ].filter(Boolean).join("\n");
 const extra=direction?"Styling only, never new geography: "+bounded(direction,250):"";
 const lore=authored?"Authored biome appearances: "+bounded(authored,200):"";
 const bytes=(v:string)=>new TextEncoder().encode(v).length;
 // Allocate style space deliberately; keep the decisive geography and
 // environment constraints intact, even for custom verbose styles.
 const rest=[extra,lore].filter(Boolean).join("\n");
 const available=Math.max(0,3500-bytes(core)-bytes(rest)-3);
 return [core,bounded(styleRules,available),rest].filter(Boolean).join("\n");
}
