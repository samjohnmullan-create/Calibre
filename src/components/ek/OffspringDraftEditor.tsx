import { useRef,useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { SparkButton } from "./SparkButton";
import { SPECIES_DRAFT_MODELS,type SpeciesDraftModel } from "@/lib/ek/species-draft";
import { cleanOffspringDraft,type OffspringDraft } from "@/lib/ek/offspring-draft";
import { requestOffspringDraft } from "@/lib/ek/ai/offspring-draft-client";

export function OffspringDraftEditor({projectId,parentIds,name,disabled,draft,onDraft,onBeforeGenerate,onBusy}:{
 projectId:string;parentIds:[string,string];name:string;disabled:boolean;draft:OffspringDraft|null;onDraft:(d:OffspringDraft|null)=>void;onBeforeGenerate:()=>Promise<void>;onBusy:(v:boolean)=>void;
}){
 const [model,setModel]=useState<SpeciesDraftModel>(SPECIES_DRAFT_MODELS[0].id);
 const [brief,setBrief]=useState(""),[busy,setBusy]=useState(false),[error,setError]=useState("");
 const running=useRef(false);
 async function generate(){
  if(disabled||running.current)return;
  running.current=true;setBusy(true);onBusy(true);setError("");
  try{
   await onBeforeGenerate();
   const result=await requestOffspringDraft({projectId,parentIds,name,brief,model});
   if(result.ok)onDraft(cleanOffspringDraft(result.draft));else setError(result.error);
  }catch(e){setError(e instanceof Error?e.message:"Could not generate offspring.");}
  finally{running.current=false;setBusy(false);onBusy(false);}
 }
 const blocked=disabled||busy;
 return <div className="space-y-3 rounded border p-3">
  <h3 className="font-medium text-sm">Spark offspring draft</h3>
  <p className="text-xs text-muted-foreground">Propose an original character using both parents and their linked species. Review all invented traits before creation. One Spark writing action per draft.</p>
  <label className="block text-sm">Creative direction (optional)<Textarea rows={3} maxLength={6000} disabled={blocked} value={brief} onChange={e=>setBrief(e.target.value)} placeholder="An adult who inherited the mother's eyes and father's magical gifts…"/></label>
  <label className="block text-sm">OpenRouter model<select className="mt-1 min-h-10 w-full rounded border bg-background p-2" value={model} disabled={blocked} onChange={e=>setModel(e.target.value as SpeciesDraftModel)}>{SPECIES_DRAFT_MODELS.map(m=><option key={m.id} value={m.id}>{m.label}</option>)}</select></label>
  <SparkButton actions={["write"]} type="button" disabled={blocked} onClick={()=>void generate()}>{busy?"Drafting…":draft?"Regenerate draft":"Generate offspring draft"}</SparkButton>
  {error&&<p role="alert" className="text-sm text-destructive">{error}</p>}
  {draft&&<div className="space-y-3">
   <p className="text-xs text-muted-foreground">The draft has not been saved. Edit or remove any suggestion. Manually selected inherited traits and shared linked species take precedence when saving.</p>
   <label className="block text-sm">Summary<Textarea rows={3} value={draft.summary} maxLength={2400} disabled={blocked} onChange={e=>onDraft({...draft,summary:e.target.value})}/></label>
   <label className="block text-sm">Lore<Textarea rows={7} value={draft.lore.join("\n\n")} maxLength={24000} disabled={blocked} onChange={e=>onDraft({...draft,lore:e.target.value.split("\n\n")})}/></label>
   <details className="rounded border p-2"><summary className="cursor-pointer text-sm font-medium">Proposed traits · {draft.traits.length}</summary>
    {draft.traits.map((p,i)=><div key={p.key} className="mt-2 flex items-end gap-2"><label className="min-w-0 flex-1 text-xs">{p.key}<Input value={p.value} maxLength={1200} disabled={blocked} onChange={e=>onDraft({...draft,traits:draft.traits.map((t,j)=>j===i?{...t,value:e.target.value}:t)})}/></label><Button type="button" size="sm" variant="ghost" disabled={blocked} onClick={()=>onDraft({...draft,traits:draft.traits.filter((_,j)=>j!==i)})}>Remove</Button></div>)}
   </details>
   {!!draft.assumptions.length&&<details open className="rounded border p-2"><summary className="cursor-pointer text-sm font-medium">Assumptions to review</summary><ul className="list-disc pl-5 text-xs space-y-1">{draft.assumptions.map((a,i)=><li key={i}>{a}</li>)}</ul></details>}
   <Button type="button" variant="outline" size="sm" disabled={blocked} onClick={()=>onDraft(null)}>Discard Spark draft</Button>
  </div>}
 </div>;
}
