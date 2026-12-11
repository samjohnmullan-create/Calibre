import {useEffect,useRef,useState} from "react";
import {Button} from "@/components/ui/button";
import {SparkButton} from "@/components/ek/SparkButton";
import {mapCoinActions} from "@/lib/ek/coins";
import {REGION_WIDTH as W,REGION_HEIGHT as H} from "@/lib/ek/atlas-region-overlay";
import {terrainOverlayPixels,traceTerrainOverlay,type TerrainOverlay,type TerrainPass,type TerrainDensity} from "@/lib/ek/atlas-terrain-overlay";
import type {ApprovedCoastlines} from "@/lib/ek/approved-coastlines";
import type {WorldPlan} from "@/lib/ek/world-plan";
import {loadImage} from "@/lib/ek/ai/map-gen-client";
import {cn} from "@/lib/utils";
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
export function AtlasTerrainOverlayPanel({coast,overlay,physical,blocked,editable,onGenerate,onApprove,onCalculate}:{coast:ApprovedCoastlines;overlay?:TerrainOverlay;physical:WorldPlan|null;blocked:boolean;editable:boolean;onGenerate:(direction:string,pass:TerrainPass,density:TerrainDensity)=>void;onApprove:()=>void;onCalculate?:()=>void}){
 const [direction,setDirection]=useState(""),canvas=useRef<HTMLCanvasElement>(null);
 const hasMountains=!!overlay?.cells.includes("1"),hasLakes=!!overlay?.cells.includes("2");
 const [pass,setPass]=useState<TerrainPass>(()=>hasMountains&&!hasLakes?"lakes":"mountains"),[density,setDensity]=useState<TerrainDensity>("normal");
 useEffect(()=>{if(hasMountains&&!hasLakes)setPass("lakes");else if(hasLakes&&!hasMountains)setPass("mountains");},[hasMountains,hasLakes]);
 const passLabel=pass==="mountains"?"mountains":pass==="lakes"?"lakes":"mountains & lakes";
 const existing=pass==="mountains"?hasMountains:pass==="lakes"?hasLakes:hasMountains||hasLakes;
 useEffect(()=>{const c=canvas.current;if(!c||!overlay)return;c.width=W;c.height=H;const ctx=c.getContext("2d");if(!ctx)return;const d=ctx.createImageData(W,H);d.data.set(terrainOverlayPixels(overlay));ctx.putImageData(d,0,0);},[overlay]);
 function exportImage(){
  if(!overlay)return;const c=document.createElement("canvas");c.width=W;c.height=H;const ctx=c.getContext("2d");if(!ctx)return;const data=ctx.createImageData(W,H);data.data.set(terrainOverlayPixels(overlay));ctx.putImageData(data,0,0);
  const url=c.toDataURL("image/webp",1),a=document.createElement("a");a.href=url;a.download=url.startsWith("data:image/webp")?"atlas-terrain-overlay.webp":"atlas-terrain-overlay.png";a.click();
 }
 return <section className="space-y-2 rounded-lg border p-3"><h4 className="font-medium text-sm">Mountains &amp; lakes · {overlay?(editable?"Review proposal":"Saved overlay"):"Generate terrain"}</h4>
 <p className="text-xs text-muted-foreground">Create and review narrow mountain belts and enclosed inland lakes as separate transparent overlays on the locked geography. Rivers and estimated relief are calculated from the retained terrain. Generate both together only if you prefer.</p>
 {editable&&<div className="min-w-0 space-y-3">
  <div className="grid grid-cols-2 gap-2 text-xs">
   <div className="rounded border p-2"><span className="font-medium">1 · Mountains</span><p className="text-muted-foreground">{hasMountains?"Candidate saved":"Not generated"}</p></div>
   <div className="rounded border p-2"><span className="font-medium">2 · Lakes</span><p className="text-muted-foreground">{hasLakes?"Candidate saved":"Not generated"}</p></div>
  </div>
  <div className="space-y-1"><p className="text-xs font-medium">Generate layer</p><div className="grid grid-cols-2 gap-2">
   {(["mountains","lakes"] as const).map(v=><Button key={v} type="button" variant={pass===v?"secondary":"outline"} className="min-h-11 whitespace-normal" aria-pressed={pass===v} disabled={blocked} onClick={()=>setPass(v)}>{v==="mountains"?"Mountains only":"Lakes only"}</Button>)}
   <Button type="button" variant={pass==="both"?"secondary":"outline"} className="col-span-2 min-h-10 whitespace-normal" aria-pressed={pass==="both"} disabled={blocked} onClick={()=>setPass("both")}>Combined overlay · optional</Button>
  </div></div>
  <label className="block text-xs">Terrain direction (optional)<textarea className="mt-1 w-full rounded border bg-background p-2" rows={2} maxLength={500} value={direction} onChange={e=>setDirection(e.target.value)} placeholder={pass==="mountains"?"e.g. a long, narrow northern mountain belt":pass==="lakes"?"e.g. two compact inland lakes":"e.g. narrow northern ranges and two inland lakes"}/></label>
  <label className={cn("flex items-start gap-2 rounded border p-2 text-xs",density==="sparse"&&"border-primary")}><input type="checkbox" checked={density==="sparse"} disabled={blocked} onChange={e=>setDensity(e.target.checked?"sparse":"normal")}/><span><strong>Sparse / recovery mode</strong><br/>Fewer and narrower marks if a previous overlay failed.</span></label>
  <SparkButton type="button" actions={mapCoinActions("1536x1024")} className="w-full h-auto min-h-11 whitespace-normal" disabled={blocked} onClick={()=>{if(window.confirm((existing?"Replace":"Generate")+" "+passLabel+" using one GPT Image request? "+(pass!=="both"?"The other saved mask is retained. ":"Both draft masks may change. ")+"Normal map coins apply. Failed requests follow the normal refund path. No automatic paid retry."))onGenerate(direction,pass,density);}}>{existing?"Regenerate":"Generate"} {passLabel} · GPT Image</SparkButton>
  {!overlay&&onCalculate&&<Button type="button" variant="outline" className="w-full min-h-11 whitespace-normal" disabled={blocked} onClick={onCalculate}>Calculate elevation instead · free</Button>}
 </div>}
 {overlay&&<><div className="relative overflow-hidden rounded border bg-white" style={{aspectRatio:"2 / 1"}}><svg viewBox="0 0 1000 500" className="absolute inset-0 h-full w-full" aria-hidden="true">{coast.rings.map((r,i)=><polygon key={i} points={r.map(([x,y])=>x*1000+","+y*500).join(" ")} fill="#333"/>)}</svg><canvas ref={canvas} className="absolute inset-0 h-full w-full" aria-label="Mountain and lake overlay"/></div>
 {physical&&<p className="text-xs">{physical.elevation.ridges.length} mountain ridges · {physical.elevation.peaks.length} estimated summits · {physical.lakes.length} lakes · {physical.rivers.length} modelled rivers</p>}
 {overlay.traceReview&&<div role="status" className="rounded border border-amber-500/40 p-2 text-xs"><p className="font-medium">Overlay recovery</p><p>{overlay.traceReview.mountainsWithheld>0?overlay.traceReview.mountainsWithheld+" oversized, conflicting or displaced mountain marks withheld. ":""}{overlay.traceReview.lakesWithheld>0?overlay.traceReview.lakesWithheld+" unsuitable lake marks withheld. ":""}{overlay.traceReview.mountainsThinned>0?overlay.traceReview.mountainsThinned+" broad mountain belts narrowed within their original marks. ":""}{overlay.traceReview.ignoredColours>0?overlay.traceReview.ignoredColours+" unsupported colour pixels ignored. ":""}Review retained features before approval. No coastline was changed.</p></div>}
 {overlay.mountainReview&&<div role="status" className="rounded border border-amber-500/40 p-2 text-xs"><p className="font-medium">Mountain placement review</p><p>{overlay.mountainReview.omitted>0?overlay.mountainReview.omitted+" small or excess mountain fragments omitted. ":""}{overlay.mountainReview.peakOnly>0?overlay.mountainReview.peakOnly+" mountain marks represented by estimated summits rather than continuous ridges. ":""}Major connected ranges were prioritised. Review the physical elevation preview; no mountains were joined across water and no coastline was moved.</p></div>}
 {overlay.lakeReview&&<div role="status" className="rounded border border-amber-500/40 p-2 text-xs"><p className="font-medium">Lake placement review</p><p>{overlay.lakeReview.trimmed>0?overlay.lakeReview.trimmed+" minor lake outline adjustments. ":""}{overlay.lakeReview.omitted>0?overlay.lakeReview.omitted+" unsuitable lake marks omitted (coastal, too small, untraceable or outside the land balance). ":""}Other valid terrain has been retained. No coastline was moved. Review the map before approving.</p></div>}
 {physical?.lakes.length===0&&<p className="text-xs text-muted-foreground">No enclosed lakes are saved. Generate lakes separately or explicitly approve a world without proposed lakes.</p>}
 {physical?.elevation.peaks.length===0&&<p className="text-xs text-muted-foreground">No mountains are saved. Generate mountains separately or explicitly approve the current terrain.</p>}
 <div className="flex flex-wrap gap-2"><Button type="button" size="sm" variant="outline" onClick={exportImage}>Export transparent WebP</Button>{editable&&<Button type="button" size="sm" disabled={blocked} onClick={()=>{if((hasMountains&&hasLakes)||window.confirm("This candidate does not contain both mountain and lake marks. Approve the retained terrain and calculate the environment anyway?"))onApprove();}}>Approve terrain &amp; calculate environment</Button>}</div>
 <p className="text-xs text-muted-foreground">The image is a location proposal, not measured elevation or confirmed lake drainage. Review elevation and water previews before approving.</p></>}
 </section>;
}
