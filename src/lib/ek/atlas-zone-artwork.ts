import type {Pt} from "./geometry";
import {loadImage} from "./ai/map-gen-client";
export function traceZone(ctx:CanvasRenderingContext2D,ring:readonly Pt[],w:number,h:number){
 ctx.beginPath();ring.forEach(([x,y],i)=>i?ctx.lineTo(x*w,y*h):ctx.moveTo(x*w,y*h));ctx.closePath();
}
/** Restore the exact registered pixels from the pre-render reference, using
 * normalized polygon masks. No model instruction can override a locked area. */
export async function protectZoneArtwork(candidate:string,original:string,rings:readonly Pt[][]):Promise<string>{
 if(!rings.length)return candidate;
 const [art,base]=await Promise.all([loadImage(candidate),loadImage(original)]);
 const w=art.naturalWidth,h=art.naturalHeight;
 if(!w||!h||Math.max(w,h)>8192||w*h>16777216||Math.abs(Math.log((w/h)/(base.naturalWidth/base.naturalHeight)))>.04)throw Error("Protected area alignment could not be verified.");
 const canvas=document.createElement("canvas");canvas.width=w;canvas.height=h;
 try{const g=canvas.getContext("2d");if(!g)throw Error("Cannot protect map artwork.");
 g.drawImage(art,0,0,w,h);
 for(const ring of rings){g.save();traceZone(g,ring,w,h);g.clip();g.clearRect(0,0,w,h);g.drawImage(base,0,0,w,h);g.restore();}
 return canvas.toDataURL("image/png");}finally{canvas.width=1;}
}
