import {useState} from "react";
import {Button} from "@/components/ui/button";
import {centreAreaFrame,fitNearbyLandmass,resizeAreaFrame} from "@/lib/ek/atlas-zoom";
import type {Pt,Rect} from "@/lib/ek/geometry";

/** Location preview and frame controls are all in normalised parent-map
 * coordinates, exactly matching the crop, geometry and child transform. */
export function AtlasAreaFrame({url,rect,w,h,landmasses,onChange,disabled=false}:{
  url:string;rect:Rect;w:number;h:number;landmasses:Pt[][];onChange:(r:Rect)=>void;disabled?:boolean;
}){
  const [adjust,setAdjust]=useState(false);
  const fitted=fitNearbyLandmass(rect,landmasses,w,h);
  const cx=(rect.x0+rect.x1)/2,cy=(rect.y0+rect.y1)/2;
  return <div className="space-y-2">
    <div className="flex flex-wrap gap-2">
      {fitted&&<Button type="button" variant="secondary" className="min-h-10" disabled={disabled} onClick={()=>{onChange(fitted);setAdjust(true);}}>Fit nearby landmass</Button>}
      <Button type="button" variant="outline" className="min-h-10" disabled={disabled} aria-expanded={adjust} onClick={()=>setAdjust(!adjust)}>{adjust?"Hide framing":"Adjust area"}</Button>
    </div>
    {adjust&&<div className="rounded-md border p-2 space-y-2">
      <p className="text-xs text-muted-foreground">Tap the parent map to centre the area. Use the buttons to resize the frame.</p>
      <button type="button" aria-label="Reposition selected area on the parent map; use arrow keys to move" disabled={disabled}
        className="relative mx-auto block overflow-hidden rounded border bg-canvas touch-manipulation"
        style={{aspectRatio:w/h,width:`min(100%, ${180*w/h}px)`}}
        onClick={e=>{if(!e.detail)return;const b=e.currentTarget.getBoundingClientRect();onChange(centreAreaFrame(rect,[(e.clientX-b.left)/b.width,(e.clientY-b.top)/b.height]));}}
        onKeyDown={e=>{const dx=e.key==="ArrowLeft"?-1:e.key==="ArrowRight"?1:0,dy=e.key==="ArrowUp"?-1:e.key==="ArrowDown"?1:0;if(!dx&&!dy)return;e.preventDefault();onChange(centreAreaFrame(rect,[cx+dx*(rect.x1-rect.x0)/5,cy+dy*(rect.y1-rect.y0)/5]));}}>
        <img src={url} alt="Full parent map" className="pointer-events-none absolute inset-0 h-full w-full object-fill" draggable={false}/>
        <span className="pointer-events-none absolute border-2 border-white shadow-[0_0_0_1px_black] bg-white/10" style={{left:rect.x0*100+"%",top:rect.y0*100+"%",width:(rect.x1-rect.x0)*100+"%",height:(rect.y1-rect.y0)*100+"%"}}/>
      </button>
      <div className="flex flex-wrap gap-2">
        <Button type="button" variant="outline" className="min-h-10 flex-1" disabled={disabled} onClick={()=>onChange(resizeAreaFrame(rect,.75,w,h))}>Smaller area</Button>
        <Button type="button" variant="outline" className="min-h-10 flex-1" disabled={disabled} onClick={()=>onChange(resizeAreaFrame(rect,1.33,w,h))}>Larger area</Button>
      </div>
    </div>}
  </div>;
}
