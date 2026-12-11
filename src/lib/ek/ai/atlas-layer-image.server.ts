import {encodeAtlasPng} from "./atlas-geography-png.server";
import {layeredRaster} from "../atlas-layered-render";
import {atlasEnvironmentPrompt,DEFAULT_ATLAS_ENVIRONMENT,type AtlasEnvironmentStyle} from "../atlas-environment-style";
import {paddedRegionReference,regionOverlayPixels,REGION_WIDTH,REGION_HEIGHT} from "../atlas-region-overlay";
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
 const {width,height,land,water,mainland,wet}=layeredRaster(plan,"builtin:painted",1024,undefined,environment);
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
  for(let c=0;c<3;c++)rgba[i*4+c]=Math.round(rgba[i*4+c]*.68+[62,55,40][c]*.32);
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
  return [layerReference(atlasFinalEditRaster(draft.physical,environment),"atlas-final-edit","The approved world with its climate-specific land materials and modelled coastal depths; preserve its geography and local environments")];
 }
 const refs=[layerReference(paddedRegionReference(draft.request.approvedCoastlines),"atlas-coastline","Immutable coastline reference")];
 if(stage!=="regions"&&draft.regionStage==="approved"&&draft.regionOverlay)refs.push(layerReference(padAtlasRaster(regionOverlayPixels(draft.regionOverlay),REGION_WIDTH,REGION_HEIGHT),"atlas-regions","Approved planning regions; do not paint these colours"));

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
 // Treat the palette as anchors rather than forcing one colour for all land.
 const paletteRules=rulesToPrompt(rules).replace(/MUST use this palette: ([^\n]*)/, "Use these style palette anchors, with local environmental colours and tones from the reference rather than uniform land/water fills: $1");
 const authored=(plan?.customBiomes??[]).filter(b=>plan?.biomes.some(zone=>zone.kind===b.id)).map(b=>b.name+": "+b.color+(b.look?" "+b.look:"")).join("; ");
 const core=[
 "IMAGE EDIT. Repaint the ONE attached image. It is the actual approved map of a fictional planet, not an example or style reference. Preserve the position, shape, size, orientation and complete silhouette of EVERY continent, island, peninsula, bay and inland lake in that image. Preserve the exact ocean gaps and river courses, and keep terrain features and vegetation in their existing locations. Change visual treatment only. Do not create a different map, move land, rotate, mirror, resize or redraw coastlines. Never substitute Earth's continents, familiar world geography or another planet.",
 "Output a polished, high-detail cartographic illustration, not a coloured diagram or height map. Use the same full-frame 2:1 equirectangular projection edge to edge, with no padding, border or cropping. The left and right edges are the same meridian. Preserve the visible sea/land boundary even if a style instruction conflicts.",
 plan?("Retain all "+(plan.landmasses?.length??0)+" source land outlines"+(coverage===null?"":", about "+Math.round(coverage*100)+"% land in the rectangular frame")+". These numbers are verification hints only; follow the attached image."):"",
 plan?.polarSettings?polarDirection(plan.polarSettings)+" Keep existing sea ice floating over water, not as new land.":"",
 "Render the existing mountains as fine continuous ridgelines, natural valleys and foothills; refine vegetation and habitat transitions organically without creating new features. No labels, grids, political or region borders, text, markers, symbols, legend or compass. Use detailed native artwork, not flat planning colours.",
 atlasEnvironmentPrompt(environment),
 "Respect the requested art medium. For intentionally monochrome or muted styles, express regional differences through tonal values and texture instead of saturation. The reference controls where climates and materials occur.",
 "Final check: preserve exact land/water boundaries and local environments. Do not output a generic world map."
 ].filter(Boolean).join("\n");
 const extra=direction?"Styling only, never new geography: "+bounded(direction,250):"";
 const lore=authored?"Authored biome appearances: "+bounded(authored,200):"";
 // Keep the full prompt within the strictest supported artist's app budget.
 const bytes=(v:string)=>new TextEncoder().encode(v).length;
 const rest=[extra,lore].filter(Boolean).join("\n");
 const available=Math.max(0,3500-bytes(core)-bytes(rest)-3);
 return [core,bounded(paletteRules,available),rest].filter(Boolean).join("\n");
}
