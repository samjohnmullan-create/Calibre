import {encodeAtlasPng,atlasGeographyRaster} from "./atlas-geography-png.server";
import {paddedRegionReference,regionOverlayPixels,REGION_WIDTH,REGION_HEIGHT} from "../atlas-region-overlay";
import {terrainOverlayPixels} from "../atlas-terrain-overlay";
import type {GuidedDraft} from "../atlas-guided-draft";
import type {LoadedReference} from "./artwork-reference.server";
import {rulesToPrompt,type StyleRules} from "../map-styles";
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
 const refs=[layerReference(paddedRegionReference(draft.request.approvedCoastlines),"atlas-coastline","Immutable coastline reference")];
 if(stage!=="regions"&&draft.regionStage==="approved"&&draft.regionOverlay)refs.push(layerReference(padAtlasRaster(regionOverlayPixels(draft.regionOverlay),REGION_WIDTH,REGION_HEIGHT),"atlas-regions","Approved planning regions; do not paint these colours"));
 if(stage==="final"){
  if(!draft.physical)throw Error("Approved terrain missing.");
  if(draft.terrainOverlay)refs.push(layerReference(padAtlasRaster(terrainOverlayPixels(draft.terrainOverlay),REGION_WIDTH,REGION_HEIGHT),"atlas-terrain-marks","Approved mountain/lake guide; symbols only"));
  const raster=atlasGeographyRaster(draft.physical,2,true);
  refs.push(layerReference(padAtlasRaster(raster.rgba,raster.width,raster.height),"atlas-physical","Authoritative physical geography and environments"));
 }
 return refs;
}
export function finalAtlasImagePrompt(rules:StyleRules,direction:string){
 return [
 "Render the approved fictional geography as a finished map. This is a styling pass, not a geography design task. All references use a 3:2 frame with the exact 2:1 world centred vertically (12.5% to 87.5% of height). Preserve this frame, scale, coastlines, mountain positions, lake shapes and river courses. The physical geography guide is authoritative if any reference disagrees.",
 "Do not add, remove, move, rotate or resize any continent or water body. Never substitute Earth. Region colours and terrain marks are only positional references. Do not paint them as flat colours or show borders, labels, markers, grid lines, compass, text or new geographic features. Keep oceans continuous; render land relief, vegetation and water naturally.",
 rulesToPrompt(rules),direction?"Styling direction only: "+direction.slice(0,500):"",
 "Keep top and bottom padding neutral grey. Return a single opaque map in the same frame."
 ].filter(Boolean).join("\n");
}
