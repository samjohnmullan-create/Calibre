import {encodeAtlasPng,atlasGeographyRaster} from "./atlas-geography-png.server";
import {paddedRegionReference,regionOverlayPixels,REGION_WIDTH,REGION_HEIGHT} from "../atlas-region-overlay";
import type {GuidedDraft} from "../atlas-guided-draft";
import type {LoadedReference} from "./artwork-reference.server";
import {rulesToPrompt,type StyleRules} from "../map-styles";
import {plannedLandMask} from "../world-geography";
import {bbox} from "../geometry";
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
export function atlasLayerReferences(draft:GuidedDraft,stage:"regions"|"terrain"|"final"){
 if(stage==="final"){
  if(!draft.physical)throw Error("Approved terrain missing.");
  // Full-frame 2:1 references. No planning palette or categorical region
  // image is passed to the artist as an appearance reference.
  const width=1024,height=512,mask=plannedLandMask({landmasses:draft.physical.landmasses,lakes:draft.physical.lakes},width,height),rgba=new Uint8ClampedArray(mask.length*4);
  for(let i=0;i<mask.length;i++){const v=mask[i]?0:255;rgba.set([v,v,v,255],i*4);}
  const physical=atlasGeographyRaster({...draft.physical,biomes:[],customBiomes:undefined},2,true);
  return [layerReference({width,height,rgba},"atlas-coastline","Exact registered land and inland-water silhouettes"),layerReference(physical,"atlas-physical","Terrain and climate placement guide only, not a visual style reference")];
 }
 const refs=[layerReference(paddedRegionReference(draft.request.approvedCoastlines),"atlas-coastline","Immutable coastline reference")];
 if(stage!=="regions"&&draft.regionStage==="approved"&&draft.regionOverlay)refs.push(layerReference(padAtlasRaster(regionOverlayPixels(draft.regionOverlay),REGION_WIDTH,REGION_HEIGHT),"atlas-regions","Approved planning regions; do not paint these colours"));

 return refs;
}
export function finalAtlasImagePrompt(rules:StyleRules,direction:string,plan?:WorldPlan){
 const zones=(plan?.biomes??[]).map(z=>{
  const b=bbox(z.pts),name=plan?.customBiomes?.find(c=>c.id===z.kind)?.name??z.kind;
  return name+" near normalized bounds "+[b.x0,b.y0,b.x1,b.y1].map(v=>v.toFixed(3)).join(", ")+(z.fantasy?" (authored fantasy habitat)":"");
 }).join("; ");
 return [
 "Create the actual finished high-detail fictional atlas artwork, not a coloured diagram, GIS preview, terrain-analysis image, or height-map render. Both references are registered full-width 2:1 equirectangular maps. Fill the entire image edge to edge at exactly 2:1; no padding, border or cropping. Reference one fixes the precise land and water silhouettes; reference two indicates the established terrain, climate, mountain belts and river/lake positions. Preserve their scale, orientation, seam and coastlines, including small islands.",
 "Paint new detailed artwork across the whole world. Use the physical guide for location only, never copy its flat colour patches, pixel edges, simple mountain blobs or grid boundaries. Forests, deserts, grasslands and tundra must transition naturally through irregular ecotones, valleys, rain shadows, rock textures and vegetation. Show fine varied continuous ridgelines with foothills and river valleys, not isolated uniform white mounds. Keep ocean continuous and organic. No region colour blocks, polygonal biome borders, labels, political borders, markers, symbols, legend, or substitute real-world continents. Preserve existing mountains, lake shapes and river courses; do not introduce major new land or water bodies.",
 plan?.polarSettings?polarDirection(plan.polarSettings)+" Sea ice must read as floating ice over water; never extend permanent coastlines.":"",
 zones?"Authored habitat locations (approximate normalized x/y bounds, not polygon edges to trace): "+zones:"",
 rulesToPrompt(rules),direction?"Styling direction only: "+direction.slice(0,500):"",
 "Output one opaque, polished cartographic illustration with fine geographic detail at native output resolution."
 ].filter(Boolean).join("\n");
}
