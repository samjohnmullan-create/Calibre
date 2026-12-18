import {useQuery} from "@tanstack/react-query";
import {signedUrl,type MapRow} from "./api";
import {displayArtworkPath,childArtworkFingerprint} from "./atlas-visual-revisions";
import {validMapTransform} from "./atlas-integrity";
import {childEdgeAlpha} from "./atlas-parent-blend";
import {loadImage} from "./ai/map-gen-client";
import {UNCHARTED_COLOUR} from "./map-view";
/** A bounded globe texture, never a saved artwork revision or a model input.
 * Decode one child at a time and retain exact affine placement. */
export async function liveGlobeArtwork(basePath:string,children:MapRow[],opacity:number,uncharted=false){
 const base=await loadImage(await signedUrl(basePath));
 const factor=Math.min(1,4096/Math.max(base.naturalWidth,base.naturalHeight));
 const w=Math.max(2,Math.round(base.naturalWidth*factor)),h=Math.max(2,Math.round(base.naturalHeight*factor));
 const c=document.createElement("canvas");c.width=w;c.height=h;const ctx=c.getContext("2d");
 if(!ctx)throw Error("Globe preview unavailable.");
 try{
  if(uncharted){ctx.fillStyle=UNCHARTED_COLOUR;ctx.fillRect(0,0,w,h);}
  else ctx.drawImage(base,0,0,w,h);
  const area=(m:MapRow)=>{const tf=validMapTransform(m.transform);return tf?Math.abs(tf[0]*tf[4]-tf[1]*tf[3]):0;};
  for(const child of (opacity>0?[...children]:[]).sort((a,b)=>area(b)-area(a)||a.id.localeCompare(b.id))){
   const tf=validMapTransform(child.transform),path=displayArtworkPath(child);if(!tf||!path)continue;
   // No oversized representations of subpixel islands.
   if(Math.hypot(tf[0]*w,tf[3]*h)<1||Math.hypot(tf[1]*w,tf[4]*h)<1)continue;
   const img=await loadImage(await signedUrl(path)),p=document.createElement("canvas");
   const ratio=Math.min(1,1024/Math.max(img.naturalWidth,img.naturalHeight));p.width=Math.max(2,Math.round(img.naturalWidth*ratio));p.height=Math.max(2,Math.round(img.naturalHeight*ratio));
   try{const g=p.getContext("2d",{willReadFrequently:true});if(!g)throw Error("Child preview unavailable.");g.drawImage(img,0,0,p.width,p.height);
    const data=g.getImageData(0,0,p.width,p.height);for(let y=0;y<p.height;y++)for(let x=0;x<p.width;x++)data.data[(y*p.width+x)*4+3]*=childEdgeAlpha(x/(p.width-1),y/(p.height-1),.14)*opacity;
    g.putImageData(data,0,0);ctx.setTransform(tf[0]*w,tf[3]*h,tf[1]*w,tf[4]*h,tf[2]*w,tf[5]*h);ctx.drawImage(p,0,0,1,1);ctx.resetTransform();
   }finally{p.width=1;}
  }
  return c.toDataURL("image/jpeg",.92);
 }finally{c.width=1;}
}
export function useLiveGlobeArtwork(path:string|null|undefined,children:MapRow[],opacity:number,enabled:boolean,uncharted=false){
 const key=["atlas-live-globe",path,children.map(c=>[c.id,childArtworkFingerprint(c)]),opacity,uncharted] as const;
 return useQuery({queryKey:key,enabled:enabled&&!!path&&(uncharted||children.length>0&&opacity>0),queryFn:()=>liveGlobeArtwork(path!,children,opacity,uncharted),gcTime:30000,staleTime:60000,retry:0});
}
