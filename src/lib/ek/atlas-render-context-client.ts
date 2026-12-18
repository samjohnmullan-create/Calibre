import type {Rect} from "./geometry";
import {detailOverviewFrame,targetInOverview} from "./atlas-render-context";
import {ATLAS_CONTEXT_LIMIT} from "./atlas-map-transport";
import {loadImage} from "./ai/map-gen-client";

export type DetailOverview={file:File;preview:string};
/** Small independent overview for the model; it never changes the target
 * guide resolution, crop transform or authoring scope. */
export async function captureDetailOverview(sourceUrl:string,target:Rect):Promise<DetailOverview|null>{
 const frame=detailOverviewFrame(target);if(!frame)return null;
 const img=await loadImage(sourceUrl),w=(frame.x1-frame.x0)*img.naturalWidth,h=(frame.y1-frame.y0)*img.naturalHeight;
 const scale=Math.min(1,768/Math.max(w,h));
 const canvas=document.createElement("canvas");
 canvas.width=Math.max(2,Math.round(w*scale));canvas.height=Math.max(2,Math.round(h*scale));
 try{
  const ctx=canvas.getContext("2d");if(!ctx)throw Error("Could not prepare surrounding map context.");
  // This is context, not the authoritative isolated target crop. Sample
  // directly into the small raster to avoid allocating a second large map.
  ctx.imageSmoothingQuality="high";
  ctx.drawImage(img,frame.x0*img.naturalWidth,frame.y0*img.naturalHeight,w,h,0,0,canvas.width,canvas.height);
  const rect=targetInOverview(target,frame),x=rect.x0*canvas.width,y=rect.y0*canvas.height,rw=(rect.x1-rect.x0)*canvas.width,rh=(rect.y1-rect.y0)*canvas.height;
  ctx.strokeStyle="rgba(0,0,0,.9)";ctx.lineWidth=5;ctx.strokeRect(x,y,rw,rh);
  ctx.strokeStyle="#fbbf24";ctx.lineWidth=2.5;ctx.strokeRect(x,y,rw,rh);
  for(const quality of [.92,.8,.65]){
   const blob=await new Promise<Blob|null>(resolve=>canvas.toBlob(resolve,"image/jpeg",quality));
   if(blob&&blob.size>0&&blob.type==="image/jpeg"&&blob.size<=ATLAS_CONTEXT_LIMIT){
    const preview=await new Promise<string>((res,rej)=>{const reader=new FileReader();reader.onload=()=>res(String(reader.result));reader.onerror=()=>rej(Error("Could not preview the map context."));reader.readAsDataURL(blob);});
    return {file:new File([blob],"atlas-context.jpg",{type:"image/jpeg"}),preview};
   }
  }
  throw Error("Could not prepare the surrounding map reference within its upload limit.");
 }finally{canvas.width=canvas.height=1;}
}
