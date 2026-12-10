import {useState} from "react";
import {seasonalPhaseLabel} from "@/lib/ek/atlas-seasonal-climate";
import {useQuery,useQueryClient} from "@tanstack/react-query";
import {supabase} from "@/integrations/supabase/client";
import type {LoreEntry} from "@/lib/ek/api";
import {readJourneyPlans,journeyPlanSchema,type JourneyPlan} from "@/lib/ek/chapter-journeys";
import {isCanonical} from "@/lib/ek/canon-status";
import {Button} from "@/components/ui/button";
import {Input} from "@/components/ui/input";
import {toast} from "sonner";
export function ChapterJourneyPlans({projectId,chapterId,lore,beforeSave,onChanged}:{projectId:string;chapterId:string;lore:LoreEntry[];beforeSave:()=>Promise<boolean>;onChanged:()=>void}){
 const qc=useQueryClient(),key=["chapter-journeys",projectId,chapterId],q=useQuery({queryKey:key,queryFn:async()=>{const r=await supabase.from("chapters").select("journey_plan,updated_at").eq("project_id",projectId).eq("id",chapterId).single();if(r.error||!r.data)throw Error("Journeys unavailable.");return r.data;}});
 const eligible=lore.filter(e=>e.project_id===projectId&&!e.is_secret&&isCanonical(e.properties)),people=eligible.filter(e=>["character","ruler"].includes(e.type)),places=eligible.filter(e=>["settlement","landmark","region","kingdom","continent","territory"].includes(e.type));
 const blank=():JourneyPlan=>({id:crypto.randomUUID(),characterId:"",fromId:"",toId:"",method:"foot",departureDay:1,arrivalDay:1,notes:"",status:"planned"});
 const [draft,setDraft]=useState<JourneyPlan>(blank),[busy,setBusy]=useState(false),[error,setError]=useState("");
 const plans=readJourneyPlans(q.data?.journey_plan),valid=journeyPlanSchema.safeParse(draft).success&&people.some(e=>e.id===draft.characterId)&&places.some(e=>e.id===draft.fromId)&&places.some(e=>e.id===draft.toId);
 function patch(v:Partial<JourneyPlan>){setDraft(d=>({...d,...v}));}
 async function save(next:JourneyPlan[]){
  if(busy||!q.data||next.length>20)return;setBusy(true);setError("");
  try{
   if(!await beforeSave())throw Error("Save the chapter before changing travel plans.");
   const latest=await supabase.from("chapters").select("journey_plan,updated_at").eq("project_id",projectId).eq("id",chapterId).single();
   if(latest.error||JSON.stringify(latest.data?.journey_plan??null)!==JSON.stringify(q.data.journey_plan??null))throw Error("Journey plans changed. Refresh before saving.");
   const r=await supabase.from("chapters").update({journey_plan:next as never}).eq("project_id",projectId).eq("id",chapterId).eq("updated_at",latest.data.updated_at).select("id").maybeSingle();if(r.error||!r.data)throw Error("Journey plan save not confirmed.");
   await qc.invalidateQueries({queryKey:key});onChanged();setDraft(blank());toast.success("Chapter journey plan saved");
  }catch(e){setError(e instanceof Error?e.message:"Could not save journey.");}finally{setBusy(false);}
 }
 const select=(label:string,value:string,items:{id:string;name:string}[],change:(id:string)=>void)=><label className="block text-xs">{label}<select className="mt-1 min-h-11 w-full rounded border bg-background px-2" value={value} onChange={e=>change(e.target.value)}><option value="">Choose…</option>{items.map(e=><option value={e.id} key={e.id}>{e.name}</option>)}</select></label>;
 return <details className="rounded border p-3 space-y-2"><summary className="cursor-pointer font-medium text-sm">Character journeys · {plans.length}</summary><p className="text-xs text-muted-foreground">Record story-relative departure and arrival days. Spark compares mapped route estimates when you preview context. Nothing is written to canon or the timeline automatically.</p>{q.isError?<Button variant="outline" onClick={()=>void q.refetch()}>Retry journey read</Button>:q.isPending?<p className="text-xs">Loading…</p>:<>
 {plans.map(p=><div key={p.id} className="rounded border p-2 text-xs space-y-1"><p className="font-medium">{people.find(e=>e.id===p.characterId)?.name??"Unavailable character"} · {places.find(e=>e.id===p.fromId)?.name??"Unknown"} → {places.find(e=>e.id===p.toId)?.name??"Unknown"}</p><p>Day {p.departureDay}–{p.arrivalDay} · {p.method} · {p.status}{p.orbitPhase!==undefined?" · "+seasonalPhaseLabel(p.orbitPhase):""}</p><div className="flex gap-1"><Button size="sm" variant="outline" disabled={busy} onClick={()=>setDraft(p)}>Edit</Button><Button size="sm" variant="ghost" disabled={busy} onClick={()=>{if(window.confirm("Remove this chapter journey plan?"))void save(plans.filter(x=>x.id!==p.id));}}>Remove</Button></div></div>)}
 {select("Character",draft.characterId,people,v=>patch({characterId:v}))}{select("From",draft.fromId,places,v=>patch({fromId:v}))}{select("To",draft.toId,places,v=>patch({toId:v}))}
 <div className="grid grid-cols-2 gap-2"><label className="text-xs">Departure day<Input type="number" min={1} value={draft.departureDay} onChange={e=>patch({departureDay:Number(e.target.value)})}/></label><label className="text-xs">Arrival day<Input type="number" min={1} value={draft.arrivalDay} onChange={e=>patch({arrivalDay:Number(e.target.value)})}/></label></div>
 <label className="block text-xs">Travel method<select className="min-h-11 w-full rounded border bg-background" value={draft.method} onChange={e=>patch({method:e.target.value as JourneyPlan["method"]})}>{["foot","horse","caravan","ship","galley"].map(x=><option key={x}>{x}</option>)}</select></label><label className="block text-xs">Orbital season (optional)<select className="min-h-11 w-full rounded border bg-background" value={draft.orbitPhase??""} onChange={e=>patch({orbitPhase:e.target.value===""?undefined:Number(e.target.value)})}><option value="">Annual baseline</option>{Array.from({length:12},(_,i)=><option key={i} value={i}>{seasonalPhaseLabel(i)}</option>)}</select></label><p className="text-xs text-muted-foreground">Orbital steps are not calendar months. Seasonal estimates need a saved axial tilt and accepted physical map.</p><label className="block text-xs">Status<select className="min-h-11 w-full rounded border bg-background" value={draft.status} onChange={e=>patch({status:e.target.value as JourneyPlan["status"]})}>{["planned","travelling","arrived"].map(x=><option key={x}>{x}</option>)}</select></label><label className="block text-xs">Notes<textarea className="w-full rounded border bg-background p-2" maxLength={600} rows={2} value={draft.notes} onChange={e=>patch({notes:e.target.value})}/></label>
 <Button disabled={!valid||busy||plans.length>=20&&!plans.some(p=>p.id===draft.id)} onClick={()=>void save([...plans.filter(p=>p.id!==draft.id),draft])}>Save journey plan</Button>{error&&<p className="text-xs text-destructive" role="alert">{error}</p>}</>}</details>;
}
