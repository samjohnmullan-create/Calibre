import {useEffect,useRef,useState} from "react";
import {Button} from "@/components/ui/button";
import {SparkButton} from "@/components/ek/SparkButton";
import {mapCoinActions} from "@/lib/ek/coins";
import {REGION_WIDTH as W,REGION_HEIGHT as H} from "@/lib/ek/atlas-region-overlay";
import {terrainOverlayPixels,traceTerrainOverlay,type TerrainOverlay} from "@/lib/ek/atlas-terrain-overlay";
import type {ApprovedCoastlines} from "@/lib/ek/approved-coastlines";
import type {WorldPlan} from "@/lib/ek/world-plan";
import {loadImage} from "@/lib/ek/ai/map-gen-client";
export async function cropAtlasLayer(source:string,w:number,h:number,smooth=false){
 const image=await loadImage(source);
 if(Math.abs(image.naturalWidth/image.naturalHeight-1.5)>.025||w!==2*h)throw Error("Unexpected GPT Image map frame.");
 const canvas=document.createElement("canvas");canvas.width=w;canvas.height=h;
 const ctx=canvas.getContext("2d");if(!ctx)throw Error("Could not prepare the map layer.");
 ctx.imageSmoothingEnabled=smooth;
 ctx.drawImage(image,0,image.naturalHeight/8,image.naturalWidth,image.naturalHeight*.75,0,0,w,h);
 return canvas;
}
export async function readTerrainProposal(source:string,coast:ApprovedCoastlines){
 const c=await cropAtlasLayer(source,W,H);return traceTerrainOverlay(c.getContext("2d")!.getImageData(0,0,W,H).data,coast);
}
export function AtlasTerrainOverlayPanel({coast,overlay,physical,blocked,editable,onGenerate,onApprove}:{coast:ApprovedCoastlines;overlay?:TerrainOverlay;physical:WorldPlan|null;blocked:boolean;editable:boolean;onGenerate:(direction:string)=>void;onApprove:()=>void}){
 const [direction,setDirection]=useState(""),canvas=useRef<HTMLCanvasElement>(null);
 useEffect(()=>{const c=canvas.current;if(!c||!overlay)return;c.width=W;c.height=H;const ctx=c.getContext("2d");if(!ctx)return;const d=ctx.createImageData(W,H);d.data.set(terrainOverlayPixels(overlay));ctx.putImageData(d,0,0);},[overlay]);
 function exportImage(){
  if(!overlay)return;const c=document.createElement("canvas");c.width=W;c.height=H;const ctx=c.getContext("2d");if(!ctx)return;const data=ctx.createImageData(W,H);data.data.set(terrainOverlayPixels(overlay));ctx.putImageData(data,0,0);
  const url=c.toDataURL("image/webp",1),a=document.createElement("a");a.href=url;a.download=url.startsWith("data:image/webp")?"atlas-terrain-overlay.webp":"atlas-terrain-overlay.png";a.click();
 }
 return <section className="space-y-2 rounded-lg border p-3"><h4 className="font-medium text-sm">Mountains &amp; lakes · {overlay?(editable?"Review proposal":"Saved overlay"):"Generate terrain"}</h4>
 <p className="text-xs text-muted-foreground">One GPT Image pass uses the locked coastline and approved region reference. Red marks mountain belts; blue marks inland lakes. Atlas removes the background, clips the marks to the locked coast, prioritises major connected mountain ranges and calculates estimated heights and downhill rivers separately.</p>
 {editable&&<><label className="block text-xs">Terrain direction (optional)<textarea className="mt-1 w-full rounded border bg-background p-2" rows={2} maxLength={500} value={direction} onChange={e=>setDirection(e.target.value)} placeholder="e.g. long northern mountain belt and two large inland lakes"/></label><SparkButton type="button" actions={mapCoinActions("1536x1024")} className="w-full" disabled={blocked} onClick={()=>{if(window.confirm("Generate one GPT Image terrain overlay? Normal map coins apply. Atlas validates the marks and physical candidate before saving; failures follow the normal refund path. No automatic retry."))onGenerate(direction);}}>{overlay?"Regenerate":"Generate"} mountains &amp; lakes · GPT Image</SparkButton></>}
 {overlay&&<><div className="relative overflow-hidden rounded border bg-white" style={{aspectRatio:"2 / 1"}}><svg viewBox="0 0 1000 500" className="absolute inset-0 h-full w-full" aria-hidden="true">{coast.rings.map((r,i)=><polygon key={i} points={r.map(([x,y])=>x*1000+","+y*500).join(" ")} fill="#333"/>)}</svg><canvas ref={canvas} className="absolute inset-0 h-full w-full" aria-label="Mountain and lake overlay"/></div>
 {physical&&<p className="text-xs">{physical.elevation.ridges.length} mountain ridges · {physical.elevation.peaks.length} estimated summits · {physical.lakes.length} lakes · {physical.rivers.length} modelled rivers</p>}
 {overlay.mountainReview&&<div role="status" className="rounded border border-amber-500/40 p-2 text-xs"><p className="font-medium">Mountain placement review</p><p>{overlay.mountainReview.omitted>0?overlay.mountainReview.omitted+" small or excess mountain fragments omitted. ":""}{overlay.mountainReview.peakOnly>0?overlay.mountainReview.peakOnly+" mountain marks represented by estimated summits rather than continuous ridges. ":""}Major connected ranges were prioritised. Review the physical elevation preview; no mountains were joined across water and no coastline was moved.</p></div>}
 {overlay.lakeReview&&<div role="status" className="rounded border border-amber-500/40 p-2 text-xs"><p className="font-medium">Lake placement review</p><p>{overlay.lakeReview.trimmed>0?overlay.lakeReview.trimmed+" minor lake outline adjustments. ":""}{overlay.lakeReview.omitted>0?overlay.lakeReview.omitted+" unsuitable lake marks omitted (coastal, too small, untraceable or outside the land balance). ":""}Other valid terrain has been retained. No coastline was moved. Review the map before approving.</p></div>}
 {physical?.lakes.length===0&&<p className="text-xs text-muted-foreground">No enclosed lakes were retained in this proposal. You can approve this terrain or generate another candidate if lakes are important to your lore.</p>}
 <div className="flex flex-wrap gap-2"><Button type="button" size="sm" variant="outline" onClick={exportImage}>Export transparent WebP</Button>{editable&&<Button type="button" size="sm" disabled={blocked} onClick={onApprove}>Approve terrain &amp; calculate environment</Button>}</div>
 <p className="text-xs text-muted-foreground">The image is a location proposal, not measured elevation or confirmed lake drainage. Review elevation and water previews before approving.</p></>}
 </section>;
}
