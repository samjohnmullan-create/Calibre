import { TencentResolutionPicker } from "@/components/ek/TencentResolutionPicker";
import { TENCENT_IMAGE_MODEL, type TencentResolution } from "@/lib/ek/ai/cloud-artwork-models";
import { useState } from "react";
import { Loader2, ImagePlus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { useSignedUrl } from "@/lib/ek/api";
import { cloudArtworkModels, getCloudArtworkModel } from "@/lib/ek/ai/cloud-artwork-models";
import { identityViewDirection, type IdentitySlot } from "@/lib/ek/character-identity";
import type { ArtworkSource } from "@/lib/ek/artwork-reference";
import { streamImage } from "@/lib/ek/ai/stream-image";
import { supabase } from "@/integrations/supabase/client";

export function IdentityViewGenerator({projectId,entryId,slot,label,sources,preferredPath,onBeforeGenerate,onApprove}: {
  projectId:string; entryId:string; slot:IdentitySlot; label:string; sources:ArtworkSource[]; preferredPath:string;
  onBeforeGenerate:()=>Promise<void>; onApprove:(slot:IdentitySlot, image:Blob)=>Promise<void>;
}) {
  const [open,setOpen]=useState(false);
  const [source,setSource]=useState("");
  const [engine,setEngine]=useState("flux-dev");
  const [tencentResolution,setTencentResolution]=useState<TencentResolution>("1K");
  const [image,setImage]=useState<string>();
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState("");
  const {data:sourceUrl}=useSignedUrl(open && source ? source : null);
  const valid=sources.some(s=>s.path===source);
  const cloud=getCloudArtworkModel(engine);
  function start() {
    setSource(sources.some(s=>s.path===preferredPath)?preferredPath:sources[0]?.path??"");
    setImage(undefined);setError("");setOpen(true);
  }
  async function generate() {
    if(busy || !valid) return;
    setBusy(true);setError("");setImage(undefined);
    try {
      await onBeforeGenerate();
      const {data}=await supabase.auth.getSession();
      if(!data.session) throw new Error("Please sign in again.");
      const direction=identityViewDirection(slot);
      const payload={project_id:projectId,entry_id:entryId,brief:direction.brief,
        ...(cloud?{cloudModel:cloud.id,...(cloud.id===TENCENT_IMAGE_MODEL?{cloudResolution:tencentResolution}:{}),cloudReferencePaths:[source]}:{}),
        portrait:{preset:"studio",framing:direction.framing,pose:direction.pose,expression:"neutral",stage:"Plain neutral studio backdrop, even lighting",identityStrength:slot==="_identity_face"?70:40,model:cloud?"auto":engine,wardrobe:"",loras:[],mode:"reference",quality:"draft",...(!cloud?{referencePaths:[source]}:{})}};
      let final:string|undefined;
      await streamImage("/api/generate-artwork",payload,(url,isFinal)=>{if(isFinal)final=url;},undefined,{Authorization:"Bearer "+data.session.access_token});
      if(!final) throw new Error("Spark returned no final image.");
      setImage(final);
    }catch(e){setError(e instanceof Error?e.message:"Generation failed.");}finally{setBusy(false);}
  }
  async function approve() {
    if(!image || busy) return;
    setBusy(true);setError("");
    try {
      const blob=await (await fetch(image)).blob();
      if(!["image/png","image/jpeg","image/webp"].includes(blob.type)||blob.size>25*1024*1024)throw new Error("Unsupported or oversized artwork.");
      await onApprove(slot,blob);setImage(undefined);setOpen(false);
    }catch(e){setError(e instanceof Error?e.message:"Could not save the approved reference.");}finally{setBusy(false);}
  }
  return <>
    <Button type="button" size="sm" variant="outline" className="w-full text-xs" disabled={!sources.length} onClick={start}><ImagePlus className="mr-1 h-3.5 w-3.5"/>Generate view</Button>
    <Dialog open={open} onOpenChange={v=>{if(!busy){setOpen(v);if(!v)setImage(undefined);}}}>
      <DialogContent className="max-h-[94dvh] w-[calc(100%-1rem)] overflow-auto p-3 sm:p-6 sm:max-w-xl">
        <DialogHeader><DialogTitle>Generate · {label}</DialogTitle><DialogDescription>One image at a time. Only approval adds it to the identity sheet. Every generation uses your usual Spark credits; provider charges apply.</DialogDescription></DialogHeader>
        <div className="space-y-3">
          <label className="block text-sm font-medium">Reference image
            <select className="mt-1 w-full rounded-md border bg-background p-2 text-sm" value={source} disabled={busy} onChange={e=>{setSource(e.target.value);setImage(undefined);}}>{sources.map(s=><option key={s.path} value={s.path}>{s.label}</option>)}</select>
          </label>
          <label className="block text-sm font-medium">Model
            <select className="mt-1 w-full rounded-md border bg-background p-2 text-sm" value={engine} disabled={busy} onChange={e=>{setEngine(e.target.value);setImage(undefined);}}><optgroup label="Runpod"><option value="flux-dev">FLUX.1-dev</option><option value="realvisxl">RealVisXL</option></optgroup><optgroup label="OpenRouter">{cloudArtworkModels.map(m=><option key={m.id} value={m.id}>{m.label}</option>)}</optgroup></select>
          </label>
          {engine===TENCENT_IMAGE_MODEL&&<TencentResolutionPicker value={tencentResolution} onChange={value=>{setTencentResolution(value);setImage(undefined);}} disabled={busy}/>}
          <p className="text-xs text-muted-foreground">{cloud?cloud.price+". ":"Runpod usage charges apply. "}Keep this window open during generation. Review likeness and angle carefully.</p>
          <div className="grid grid-cols-2 gap-3">{[{title:"Source",url:sourceUrl},{title:"Generated candidate",url:image}].map(p=><div key={p.title} className="space-y-1"><p className="text-xs font-medium">{p.title}</p><div className="grid aspect-[3/4] place-items-center overflow-hidden rounded border bg-muted/20">{p.url?<img src={p.url} alt={p.title} className="h-full w-full object-contain"/>:<span className="p-2 text-xs text-muted-foreground">{busy?"Working…":"Not generated"}</span>}</div></div>)}</div>
          {error&&<p role="alert" className="text-sm text-destructive">{error}</p>}
          <div className="flex flex-wrap gap-2"><Button disabled={busy||!valid} onClick={()=>void generate()}>{busy&&<Loader2 className="mr-2 h-4 w-4 animate-spin"/>}{image?"Generate another (paid)":"Generate image"}</Button><Button disabled={busy||!image} variant="outline" onClick={()=>void approve()}>Approve as identity reference</Button><Button disabled={busy} variant="ghost" onClick={()=>{setOpen(false);setImage(undefined);}}>Discard</Button></div>
        </div>
      </DialogContent>
    </Dialog>
  </>;
}
