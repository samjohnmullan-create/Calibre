import {artworkLandMask,correctFloatingPolarIce} from "./map-artwork-mask";
import {polarIceAt,type PolarSettings} from "./polar-settings";
import {sphericalComponents} from "./spherical-crust";
import {traceOriginalSilhouette} from "./atlas-ai-silhouette";

/** Artwork-led candidate: detect permanent land independently of the old plan.
 * Inland water belongs to the hydrology stage, not continent exteriors.
 * Never rotate, resize the source, or force a mismatched seam/pole into place.
 */
export function artworkCoastlineMask(rgba:Uint8ClampedArray,w:number,h:number,poles:PolarSettings){
 if(w<32||h<16||w*h>1048576||rgba.length!==w*h*4||Math.abs(w/h-2)>.04)throw Error("Use a full 2:1 world artwork.");
 const mask=artworkLandMask(rgba,w,h);
 const protectedLand=new Uint8Array(mask.length);
 // Polar land must be reviewed using the original world's explicit pole choices.
 correctFloatingPolarIce(mask,rgba,w,h,protectedLand,poles,(x,y)=>polarIceAt(poles,x,y));
 const water=sphericalComponents(Uint8Array.from(mask,v=>1-v),w,h,true);
 const ocean=new Set<number>();
 for(let x=0;x<w;x++){ocean.add(water.labels[x]);ocean.add(water.labels[(h-1)*w+x]);}
 // If both poles are land, the largest connected water body is the ocean.
 const largest=water.parts.reduce((a,b)=>a.n>=b.n?a:b,{id:-1,n:0,first:0});
 ocean.add(largest.id);
 // A seam-crossing sea is not an inland lake.
 for(let y=0;y<h;y++){ocean.add(water.labels[y*w]);ocean.add(water.labels[y*w+w-1]);}
 let inlandWaterPixels=0;
 for(let i=0;i<mask.length;i++)if(!mask[i]&&!ocean.has(water.labels[i])){mask[i]=1;inlandWaterPixels++;}
 return {mask,inlandWaterPixels};
}
export function traceArtworkCoastline(rgba:Uint8ClampedArray,w:number,h:number,poles:PolarSettings){
 const {mask,inlandWaterPixels}=artworkCoastlineMask(rgba,w,h,poles);
 const bw=new Uint8ClampedArray(mask.length*4);
 for(let i=0;i<mask.length;i++){const v=mask[i]?0:255;bw.set([v,v,v,255],i*4);}
 return {...traceOriginalSilhouette(bw,w,h,poles,"lore"),inlandWaterPixels};
}
