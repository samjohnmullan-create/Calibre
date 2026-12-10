import {useState,useEffect} from "react";
import {useSignedUrl,type MapRow} from "@/lib/ek/api";
import {validMapTransform} from "@/lib/ek/atlas-integrity";
import {coverageFromAffine,invertAffine,type Affine} from "@/lib/ek/geometry";
import {loadImage} from "@/lib/ek/ai/map-gen-client";
import {edgeToneCorrection,childEdgeAlpha} from "@/lib/ek/atlas-parent-blend";
import {Button} from "@/components/ui/button";
import {Slider} from "@/components/ui/slider";
async function previewBlend(parentUrl:string,childUrl:string,tf:Affine){
 const [parent,child]=await Promise.all([loadImage(parentUrl),loadImage(childUrl)]);
 const scale=Math.min(1,4096/Math.max(parent.naturalWidth,parent.naturalHeight)),w=Math.max(1,Math.round(parent.naturalWidth*scale)),h=Math.max(1,Math.round(parent.naturalHeight*scale));
 const canvas=document.createElement("canvas");canvas.width=w;canvas.height=h;
 const g=canvas.getContext("2d");if(!g)throw Error("Canvas unavailable.");g.drawImage(parent,0,0,w,h);
 const original=canvas.toDataURL("image/jpeg",.94);
 const small=document.createElement("canvas");small.width=128;small.height=128;const s=small.getContext("2d",{willReadFrequently:true})!;
 const inv=invertAffine(tf)!;
 s.setTransform(inv[0]*128/w,inv[3]*128/w,inv[1]*128/h,inv[4]*128/h,inv[2]*128,inv[5]*128);s.drawImage(canvas,0,0);
 const base=s.getImageData(0,0,128,128).data;s.setTransform(1,0,0,1,0,0);s.clearRect(0,0,128,128);s.drawImage(child,0,0,128,128);
 const tone=edgeToneCorrection(base,s.getImageData(0,0,128,128).data,128,128);
 const patch=document.createElement("canvas"),ps=Math.min(1,1536/Math.max(child.naturalWidth,child.naturalHeight));patch.width=Math.max(2,Math.round(child.naturalWidth*ps));patch.height=Math.max(2,Math.round(child.naturalHeight*ps));
 const pg=patch.getContext("2d",{willReadFrequently:true})!;pg.drawImage(child,0,0,patch.width,patch.height);
 const px=pg.getImageData(0,0,patch.width,patch.height);
 for(let y=0;y<patch.height;y++)for(let x=0;x<patch.width;x++){
  const i=(y*patch.width+x)*4,u=x/(patch.width-1),v=y/(patch.height-1);
  const blend=childEdgeAlpha(u,v,.14);
  for(let c=0;c<3;c++)px.data[i+c]+=tone[c]*(1-.5*blend);
  px.data[i+3]*=blend;
 }
 pg.putImageData(px,0,0);g.setTransform(tf[0]*w,tf[3]*h,tf[1]*w,tf[4]*h,tf[2]*w,tf[5]*h);g.drawImage(patch,0,0,1,1);g.setTransform(1,0,0,1,0,0);
 return {original,updated:canvas.toDataURL("image/png"),width:w,height:h};
}
export function ParentArtworkReview({parent,child}:{parent:MapRow;child:MapRow}){
 const p=useSignedUrl(parent.image_path),c=useSignedUrl(child.image_path),tf=validMapTransform(child.transform);
 const [preview,setPreview]=useState<Awaited<ReturnType<typeof previewBlend>>|null>(null),[busy,setBusy]=useState(false),[error,setError]=useState(""),[mix,setMix]=useState(1);
 const valid=!!tf&&child.parent_map_id===parent.id&&child.project_id===parent.project_id&&coverageFromAffine(tf).every(v=>v.every(n=>n>=-1e-6&&n<=1+1e-6));
 useEffect(()=>{setPreview(null);setError("");},[parent.image_path,child.image_path,child.updated_at]);
 async function render(){if(!valid||!tf||!p.data||!c.data||busy)return;setBusy(true);setError("");try{setPreview(await previewBlend(p.data,c.data,tf));}catch(e){setError(e instanceof Error?e.message:"Preview failed.");}finally{setBusy(false);}}
 return <div className="space-y-3"><p className="text-sm">Compare {parent.name} with a tone-matched, feathered contribution from {child.name}. Only the child's registered footprint is composited. This is a free preview and export, not AI regeneration or an approved parent update.</p>{child.calibration_status!=="calibrated"&&<p className="text-xs text-amber-600">Child calibration is approximate. Review alignment before any future parent refresh.</p>}<Button disabled={!valid||!p.data||!c.data||busy} onClick={()=>void render()}>{busy?"Preparing preview…":"Preview parent refresh"}</Button>{!valid&&<p role="alert" className="text-sm">The child does not have a valid registered parent footprint.</p>}{error&&<p role="alert" className="text-sm text-destructive">{error}</p>}{preview&&<><div className="relative overflow-hidden rounded border" style={{aspectRatio:preview.width/preview.height}}><img src={preview.original} alt="Original parent artwork" className="absolute inset-0 size-full"/><img src={preview.updated} alt="Blended parent preview" className="absolute inset-0 size-full" style={{opacity:mix}}/></div><div className="flex items-center gap-3 text-xs"><span>Original</span><Slider aria-label="Parent artwork comparison" value={[mix]} min={0} max={1} step={.01} onValueChange={([v])=>setMix(v)}/><span>Blended</span></div><Button variant="outline" asChild><a href={preview.updated} download={parent.name.replace(/[^a-z0-9]+/gi,"-")+"-parent-preview.png"}>Export candidate artwork</a></Button><p className="text-xs text-muted-foreground">The current parent artwork, coastlines, terrain, lore and child maps are untouched. Replacing the parent asset requires a separate validated revision workflow.</p></>}</div>;
}
