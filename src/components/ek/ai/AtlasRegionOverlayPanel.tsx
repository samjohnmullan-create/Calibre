import {useEffect,useMemo,useRef,useState} from "react";
import {Button} from "@/components/ui/button";
import {SparkButton} from "@/components/ek/SparkButton";
import {REGION_WIDTH,REGION_HEIGHT,regionDisplayColor,scopeRegionOverlay,decodeRegionCells,regionOverlayPixels,traceRegionOverlay,type RegionOverlay} from "@/lib/ek/atlas-region-overlay";
import type {ApprovedCoastlines} from "@/lib/ek/approved-coastlines";
import {loadImage} from "@/lib/ek/ai/map-gen-client";
import {mapCoinActions} from "@/lib/ek/coins";

export async function readRegionProposal(source:string,coast:ApprovedCoastlines){
 const image=await loadImage(source),canvas=document.createElement("canvas");
 if(Math.abs(image.naturalWidth/image.naturalHeight-1.5)>.025)throw Error("Unexpected GPT Image frame.");
 canvas.width=REGION_WIDTH;canvas.height=REGION_HEIGHT;
 const ctx=canvas.getContext("2d");if(!ctx)throw Error("Could not inspect the region overlay.");
 ctx.imageSmoothingEnabled=false;
 ctx.drawImage(image,0,image.naturalHeight/8,image.naturalWidth,image.naturalHeight*3/4,0,0,canvas.width,canvas.height);
 return traceRegionOverlay(ctx.getImageData(0,0,canvas.width,canvas.height).data,coast);
}
export function AtlasRegionOverlayPanel({coast,overlay:savedOverlay,stage,blocked,editable,onGenerate,onChange,onApprove,onSkip,onOpen,onRepair}:{coast:ApprovedCoastlines;overlay?:RegionOverlay;stage?:"open"|"approved"|"skipped";blocked:boolean;editable:boolean;onGenerate:(direction:string)=>void;onChange:(overlay:RegionOverlay)=>void;onApprove:()=>void;onSkip:()=>void;onOpen:()=>void;onRepair:()=>void}){
 const overlay=useMemo(()=>savedOverlay?scopeRegionOverlay(savedOverlay,coast):undefined,[savedOverlay,coast]);
 const [direction,setDirection]=useState(""),[selected,setSelected]=useState<number|null>(null),[name,setName]=useState("");
 const canvas=useRef<HTMLCanvasElement>(null),label=overlay?.labels.find(l=>l.id===selected);
 useEffect(()=>{setName(label?.name??"");},[label?.id,label?.name]);
 useEffect(()=>{
  if(!overlay||!canvas.current)return;
  const c=canvas.current;c.width=REGION_WIDTH;c.height=REGION_HEIGHT;const ctx=c.getContext("2d");if(!ctx)return;
  const image=ctx.createImageData(REGION_WIDTH,REGION_HEIGHT);image.data.set(regionOverlayPixels(overlay,selected));ctx.putImageData(image,0,0);
 },[overlay,selected]);
 function exportOverlay(){
  if(!overlay)return;
  const source=document.createElement("canvas"),ctx=source.getContext("2d");if(!ctx)return;
  source.width=REGION_WIDTH;source.height=REGION_HEIGHT;
  const image=ctx.createImageData(REGION_WIDTH,REGION_HEIGHT);image.data.set(regionOverlayPixels(overlay));ctx.putImageData(image,0,0);
  const output=document.createElement("canvas");output.width=1536;output.height=768;const out=output.getContext("2d");if(!out)return;
  out.imageSmoothingEnabled=false;out.drawImage(source,0,0,output.width,output.height);
  // Exact accepted vector coastline clips the upscaled transparent raster.
  const clip=document.createElement("canvas");clip.width=output.width;clip.height=output.height;const mask=clip.getContext("2d");if(!mask)return;
  mask.fillStyle="black";
  for(const ring of coast.rings){mask.beginPath();ring.forEach(([x,y],i)=>i?mask.lineTo(x*clip.width,y*clip.height):mask.moveTo(x*clip.width,y*clip.height));mask.closePath();mask.fill();}
  out.globalCompositeOperation="destination-in";out.drawImage(clip,0,0);
  const url=output.toDataURL("image/webp",1),a=document.createElement("a");a.href=url;a.download=url.startsWith("data:image/webp")?"atlas-region-overlay.webp":"atlas-region-overlay.png";a.click();
 }
 return <section className="space-y-3 rounded-lg border p-3" aria-label="GPT Image region overlay">
  <h4 className="font-medium text-sm">Region overlay · {stage==="approved"?"Approved":stage==="skipped"?"Skipped":overlay?"Review candidate":"Generate next"}</h4>
  <p className="text-xs text-muted-foreground">GPT Image proposes geographic planning areas from the locked silhouette. Atlas clips and assigns each area to one locked land outline, with its own identity and display colour. This is not political ownership or final map artwork.</p>
  {editable&&stage!=="open"&&<Button type="button" variant="outline" size="sm" disabled={blocked} onClick={onOpen}>{stage==="approved"?"Reopen region overlay":"Start region overlay"}</Button>}
  {editable&&stage==="open"&&<><label className="block text-xs">Region direction (optional)<textarea rows={2} maxLength={500} className="mt-1 w-full rounded border bg-background p-2" value={direction} onChange={e=>setDirection(e.target.value)} placeholder="e.g. broad northern regions and smaller southern coastal areas"/></label>
   <SparkButton type="button" actions={mapCoinActions("1536x1024")} className="w-full" disabled={blocked} onClick={()=>{if(window.confirm("Generate one GPT Image region overlay? Normal map coins apply. Atlas removes the background and checks colour placement before saving. Invalid proposals follow the normal failed-generation refund path; no automatic paid retry."))onGenerate(direction);}}>{overlay?"Regenerate":"Generate"} transparent region overlay · GPT Image</SparkButton>
   <Button type="button" size="sm" variant="ghost" disabled={blocked} onClick={()=>{if(window.confirm("Skip this optional image layer and continue to terrain? Earlier saved revisions are retained."))onSkip();}}>Skip region overlay</Button></>}
  {overlay&&<>{savedOverlay?.version===1&&<div role="status" className="space-y-2 rounded border p-2 text-xs"><p>Saved colours have been separated by land outline in this preview. Save these independent region identities without another AI generation; existing terrain and lore stay unchanged.</p><Button type="button" variant="outline" size="sm" disabled={blocked} onClick={onRepair}>Separate shared regions · free</Button></div>}<div className="relative overflow-hidden rounded border bg-white" style={{aspectRatio:"2 / 1"}}>
   <svg viewBox="0 0 1000 500" className="absolute inset-0 h-full w-full" aria-hidden="true">{coast.rings.map((r,i)=><polygon key={i} points={r.map(([x,y])=>x*1000+","+y*500).join(" ")} fill="#333"/>)}</svg>
   <canvas ref={canvas} className="absolute inset-0 h-full w-full cursor-crosshair" style={{imageRendering:"pixelated"}} aria-label="Selectable region overlay" onClick={e=>{const box=e.currentTarget.getBoundingClientRect();if(!box.width||!box.height)return;const x=Math.min(REGION_WIDTH-1,Math.max(0,Math.floor((e.clientX-box.left)/box.width*REGION_WIDTH))),y=Math.min(REGION_HEIGHT-1,Math.max(0,Math.floor((e.clientY-box.top)/box.height*REGION_HEIGHT)));setSelected(decodeRegionCells(overlay)[y*REGION_WIDTH+x]||null);}}/>
   </div>
   <p className="text-xs text-muted-foreground">Tap a colour or select an area below. Each identity belongs to a single locked land outline, even when GPT Image reused its source colour elsewhere. Dark land is unassigned; oceans remain transparent.</p>
   <select className="w-full rounded border bg-background p-2 text-sm" aria-label="Select region area" value={label?.id??""} onChange={e=>setSelected(Number(e.target.value)||null)}><option value="">All areas</option>{Array.from(new Set(overlay.labels.map(l=>l.anchor))).map(anchor=><optgroup key={anchor} label={"Land outline "+((anchor??0)+1)}>{overlay.labels.filter(l=>l.anchor===anchor).map(l=><option key={l.id} value={l.id}>{l.name}</option>)}</optgroup>)}</select>
   {label&&editable&&stage==="open"&&<div className="flex flex-wrap items-center gap-2"><span className="size-4 rounded" style={{background:regionDisplayColor(label.id)}}/><input className="min-w-0 flex-1 rounded border bg-background p-2 text-sm" aria-label="Region name" maxLength={120} value={name} onChange={e=>setName(e.target.value)}/><Button type="button" size="sm" variant="outline" disabled={blocked||!name.trim()||name.trim()===label.name} onClick={()=>onChange({...overlay,labels:overlay.labels.map(l=>l.id===label.id?{...l,name:name.trim()}:l)})}>Save name</Button></div>}
   <div className="flex flex-wrap gap-2"><Button type="button" variant="outline" size="sm" onClick={exportOverlay}>Export transparent WebP</Button>{editable&&stage==="open"&&<Button type="button" size="sm" disabled={blocked} onClick={onApprove}>Approve region overlay</Button>}</div>
  </>}
  <p className="text-xs text-muted-foreground">Saved planning areas have independent identities and fixed land parents. After terrain and climate are approved, Atlas traces each area only within its own coastline for editable geography.</p>
 </section>;
}
