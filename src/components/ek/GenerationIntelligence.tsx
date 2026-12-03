import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { identitySlots, identityValue } from "@/lib/ek/character-identity";
import { matchingSpeciesVisuals } from "@/lib/ek/species-visual-library";
import { selectedSpeciesId, visualLoreContext, type VisualLoreEntry } from "@/lib/ek/visual-lore";
import { summarizeVisualProfile } from "@/lib/ek/portrait-input-review";
import { VisualProfileDetails } from "./PortraitInputReview";
import { useSignedUrl } from "@/lib/ek/api";

function ReferenceCandidate({ path, label, hint }: { path: string; label: string; hint: string }) {
  const { data: url } = useSignedUrl(path);
  return <div className="flex min-w-0 items-center gap-3 rounded border p-2">
    <div className="grid size-16 shrink-0 place-items-center overflow-hidden rounded bg-muted/30">
      {url ? <img src={url} alt={label} loading="lazy" decoding="async" className="h-full w-full object-contain" /> : <span className="p-1 text-center text-xs text-muted-foreground">No preview</span>}
    </div>
    <div className="min-w-0 break-words"><p className="font-medium">{label}</p><p className="text-muted-foreground">{hint}</p></div>
  </div>;
}

export function GenerationIntelligence({projectId,entry}:{projectId:string;entry:VisualLoreEntry}){
  const [open,setOpen]=useState(false);
  const speciesId=["character","ruler"].includes(entry.type??"")?selectedSpeciesId(entry.properties):"";
  const {data:species,isPending,isError,refetch}=useQuery({
    queryKey:["spark-visual-species",projectId,speciesId],
    enabled:open&&!!speciesId,
    queryFn:async()=>{
      const {data,error}=await supabase.from("lore_entries").select("name,type,summary,properties,body_text").eq("project_id",projectId).eq("type","species").eq("id",speciesId).maybeSingle();
      if(error||!data)throw new Error("Species unavailable.");
      return data;
    },
    staleTime:0,
  });
  const waiting=!!speciesId&&isPending;
  const unavailable=!!speciesId&&isError;
  const compiled=useMemo(()=>{
    if(!open||waiting||unavailable)return null;
    try{
      const prompt=visualLoreContext(entry,species);
      return {prompt,profile:summarizeVisualProfile(prompt),error:""};
    }catch(e){return {error:e instanceof Error?e.message:"Visual profile could not be compiled."};}
  },[open,waiting,unavailable,entry,species]);
  const pins=identitySlots.flatMap(slot=>{
    const path=identityValue(entry.properties,slot.key);
    return path?[{path,label:slot.label}]:[];
  });
  const candidates=species?matchingSpeciesVisuals(species.properties,entry.properties):[];
  return <details className="rounded-lg border bg-card p-3" id="generation-profile" onToggle={event=>{if(event.target===event.currentTarget)setOpen(event.currentTarget.open);}}>
    <summary className="cursor-pointer font-medium">Inspect canonical visual profile</summary>
    {open&&<div className="mt-3 space-y-4 text-sm">
      <p className="text-xs text-muted-foreground">This is the current draft’s shared visual context, not a paid generation or a final model-specific prompt. Use Review inputs in the artwork generator to check the resolved attachments and settings for a particular request.</p>
      {waiting&&<p role="status" className="text-xs text-muted-foreground">Reading the complete linked species entry…</p>}
      {unavailable&&<div role="alert" className="space-y-2 text-xs text-destructive"><p>Linked species unavailable. Select a valid species before generating.</p><button type="button" className="underline" onClick={()=>void refetch()}>Retry</button></div>}
      {compiled?.error&&<p role="alert" className="text-xs text-destructive">{compiled.error}</p>}
      {compiled?.profile&&<VisualProfileDetails profile={compiled.profile}/>}
      <details className="text-xs">
        <summary className="cursor-pointer py-2 font-medium">Pinned identity images ({pins.length})</summary>
        {pins.length?<div className="space-y-2">{pins.map(p=><ReferenceCandidate key={p.label} path={p.path} label={p.label} hint="Pinned individual identity candidate"/>)}</div>:<p className="text-muted-foreground">No pinned identity images.</p>}
      </details>
      {species&&<details className="text-xs">
        <summary className="cursor-pointer py-2 font-medium">Matching species references ({candidates.length})</summary>
        <p className="mb-2 text-muted-foreground">Approved candidates matching this individual's group, sex and life stage. Actual attachment depends on generation mode and model limits. Species images describe shared biology, not the individual's face.</p>
        {candidates.length?<div className="space-y-2">{candidates.map(p=><ReferenceCandidate key={p.path} path={p.path} label={p.category} hint={[p.sex,p.lifeStage,p.notes].filter(Boolean).join(" · ")||"Shared species biology"}/>)}</div>:<p className="text-muted-foreground">No matching approved species references.</p>}
      </details>}
      {compiled?.prompt&&<details className="text-xs"><summary className="cursor-pointer py-2 font-medium">Raw canonical profile</summary><pre className="mt-2 max-h-72 overflow-auto whitespace-pre-wrap break-words rounded-md border bg-background p-2">{compiled.prompt}</pre></details>}
    </div>}
  </details>;
}
