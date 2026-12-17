import {useEffect,useRef} from "react";
import {paintSandyCoast} from "@/lib/ek/atlas-shoreline";
import type {WorldMask,WorldMaskCoast} from "@/lib/ek/atlas-world-masks";

/** Temporary editor feedback. This never writes to the active artwork. */
export function SandyCoastPreview({coast,masks,width,height,spanKm,satellite=false,onResult}:{
  coast:WorldMaskCoast;masks:WorldMask[];width:number;height:number;spanKm?:number|null;
  satellite?:boolean;onResult?:(message:string)=>void;
}){
  const canvas=useRef<HTMLCanvasElement>(null);
  const ratio=Math.min(1,4096/Math.max(width,height),Math.sqrt(8388608/(width*height)));
  const w=Math.max(2,Math.round(width*ratio)),h=Math.max(2,Math.round(height*ratio));
  const visible=masks.filter(m=>m.meta.type==="delta"||m.meta.type==="coastal-sand");
  const key=JSON.stringify([visible,coast,w,h,spanKm,satellite]);
  useEffect(()=>{
    const ctx=canvas.current?.getContext("2d");
    if(!ctx)return;
    ctx.clearRect(0,0,w,h);
    try{
      const count=paintSandyCoast(ctx,visible,coast,{spanKm,satellite});
      onResult?.(count?"Sandy coastline preview · pinch to zoom":"No painted shore here. Paint across the land and sea edge.");
    }catch{
      ctx.clearRect(0,0,w,h);
      onResult?.("Could not preview this coastline.");
    }
  },[key,onResult]); // eslint-disable-line react-hooks/exhaustive-deps
  return <canvas ref={canvas} width={w} height={h} aria-hidden="true"
    className="pointer-events-none absolute inset-0 size-full"/>;
}
