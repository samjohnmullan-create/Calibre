import {loadImage} from "./map-gen-client";
import {smoothMask} from "../landmass";
import {artworkLandMask} from "../map-artwork-mask";
import {reviewWorldArtwork} from "../world-artwork-review";
import type {WorldPlan} from "../world-plan";
import {plannedLandMask} from "../world-geography";
import {polarIceAt} from "../polar-settings";

/** Keep the same sampling scale for every candidate; report the native dimensions separately. */
export async function inspectMapImage(src:string,plan:WorldPlan,globe:boolean){
 const image=await loadImage(src);
 const scale=Math.min(1,(globe?768:384)/Math.max(image.naturalWidth,image.naturalHeight));
 const w=Math.max(2,Math.round(image.naturalWidth*scale)),h=Math.max(2,Math.round(image.naturalHeight*scale));
 const canvas=document.createElement("canvas");canvas.width=w;canvas.height=h;
 const ctx=canvas.getContext("2d");if(!ctx)throw Error("Map preview unavailable.");
 ctx.drawImage(image,0,0,w,h);
 const pixels=ctx.getImageData(0,0,w,h).data,raw=artworkLandMask(pixels,w,h);
 if(globe&&plan.polarSettings){const mainland=plannedLandMask({landmasses:plan.landmasses,lakes:[]},w,h);for(let i=0;i<raw.length;i++){if(mainland[i]||!polarIceAt(plan.polarSettings,(i%w+.5)/w,(Math.floor(i/w)+.5)/h))continue;const [r,g,b]=pixels.subarray(i*4,i*4+3);if(Math.min(r,g,b)>155&&b>=r-10&&Math.max(r,g,b)-Math.min(r,g,b)<95)raw[i]=0;}}
 const mask=smoothMask(raw,w,h);
 return {width:image.naturalWidth,height:image.naturalHeight,report:reviewWorldArtwork(plan,mask,w,h,globe)};
}
