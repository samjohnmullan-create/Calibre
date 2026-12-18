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

/** A review signal only: compression and model restyling can change pixels
 * without satisfying a semantic instruction. No RGB test proves compliance. */
export function zonePixelChange(before:Uint8ClampedArray,after:Uint8ClampedArray,mask:Uint8ClampedArray):number|null{
 if(before.length!==after.length||before.length!==mask.length||before.length%4!==0)return null;
 let total=0,changed=0;
 for(let i=0;i<mask.length;i+=4){
  if(mask[i+3]<128)continue;
  total++;
  const delta=(Math.abs(before[i]-after[i])+Math.abs(before[i+1]-after[i+1])+Math.abs(before[i+2]-after[i+2]))/3;
  if(delta>=12)changed++;
 }
 return total>=12?Math.round(100*changed/total):null;
}

/** Sample each actual polygon at its own bounding box, so a tiny zone is
 * not lost when a continent is reduced to a small comparison thumbnail. */
export async function compareZoneArtwork(candidate:string,original:string,zones:readonly {id:string;geometry:Pt[]}[]):Promise<{id:string;changed:number|null}[]>{
 if(!zones.length)return [];
 const [art,base]=await Promise.all([loadImage(candidate),loadImage(original)]);
 const canvas=document.createElement("canvas");const n=64;canvas.width=n;canvas.height=n;
 try{
  const g=canvas.getContext("2d",{willReadFrequently:true});if(!g)return [];
  return zones.map(z=>{
   const xs=z.geometry.map(p=>p[0]),ys=z.geometry.map(p=>p[1]);
   const x=Math.min(...xs),y=Math.min(...ys),w=Math.max(...xs)-x,h=Math.max(...ys)-y;
   if(!(w>0&&h>0))return {id:z.id,changed:null};
   const sample=(im:HTMLImageElement)=>{
    g.clearRect(0,0,n,n);
    g.drawImage(im,x*im.naturalWidth,y*im.naturalHeight,w*im.naturalWidth,h*im.naturalHeight,0,0,n,n);
    return g.getImageData(0,0,n,n).data;
   };
   const before=sample(base),after=sample(art);
   g.clearRect(0,0,n,n);g.fillStyle="white";
   traceZone(g,z.geometry.map(p=>[(p[0]-x)/w,(p[1]-y)/h]),n,n);g.fill();
   return {id:z.id,changed:zonePixelChange(before,after,g.getImageData(0,0,n,n).data)};
  });
 }finally{canvas.width=1;canvas.height=1;}
}
