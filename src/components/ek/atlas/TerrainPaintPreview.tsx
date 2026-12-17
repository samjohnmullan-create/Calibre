import {useMemo,useRef,useEffect} from "react";
import {registeredPaint} from "@/lib/ek/atlas-world-paint";
import {parchmentGuide} from "@/lib/ek/atlas-parchment";
import {worldMaskType,type WorldMask,type WorldMaskCoast} from "@/lib/ek/atlas-world-masks";
import type {Rect} from "@/lib/ek/geometry";

/** Stable across keystrokes, toggling comparison and other unrelated re-renders. */
export function useTerrainPaint(masks:WorldMask[],coast:WorldMaskCoast|null,rect:Rect,width:number,height:number,parchment=false){
 const key=coast&&masks.length?JSON.stringify([masks,coast,rect,width,height,parchment]):"";
 return useMemo(()=>{
  if(!key)return {paint:null,error:""};
  try{return {paint:registeredPaint(masks,rect,width,height,coast,{parchment}),error:""};}
  catch(e){return {paint:null,error:e instanceof Error?e.message:"Could not prepare the saved paint."};}
 },[key]); // eslint-disable-line react-hooks/exhaustive-deps
}

export function TerrainPaintPreview({paint,error}:ReturnType<typeof useTerrainPaint>){
 const ref=useRef<HTMLCanvasElement>(null);
 useEffect(()=>{
  const c=ref.current,g=c?.getContext("2d");
  if(!paint||!c||!g?.createImageData)return;
  const image=g.createImageData(paint.width,paint.height);
  image.data.set(paint.paper?parchmentGuide(paint):paint.rgba);
  g.putImageData(image,0,0);
 },[paint]);
 if(error)return <p className="text-xs text-destructive" role="alert">{error}</p>;
 if(!paint?.visible.length)return <p className="text-xs text-muted-foreground">No visible terrain paint in this frame.</p>;
 const types=[...new Set(paint.visible.map(m=>m.meta.type))].map(t=>worldMaskType(t)!);
 return <details className="rounded-md border px-3 py-2 text-xs">
   <summary className="cursor-pointer leading-5">View paint guide · {types.map(t=>t[2]).join(", ")}</summary>
   <canvas ref={ref} width={paint.width} height={paint.height} aria-label="Terrain paint included in this render" className="my-2 max-h-[32dvh] w-full object-contain"/>
   <div className="flex flex-wrap gap-x-3 gap-y-1">{types.map(t=><span className="flex items-center gap-1" key={t[0]}><span className="size-2.5 rounded-sm" style={{backgroundColor:t[3]}}/>{t[2]}</span>)}</div>
   <p className="mt-2 text-muted-foreground">{paint.paper?"Colour washes guide terrain placement. The coast and waterways stay fixed.":"Overlapping layers blend here. Spark receives each terrain type and its position."}</p>
 </details>;
}
