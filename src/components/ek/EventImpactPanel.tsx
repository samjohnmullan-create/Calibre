import {useState,useRef} from "react";
import {useServerFn} from "@tanstack/react-start";
import {useQueryClient} from "@tanstack/react-query";
import {Button} from "@/components/ui/button";
import {Textarea} from "@/components/ui/textarea";
import {SparkButton} from "./SparkButton";
import type {LoreEntry} from "@/lib/ek/api";
import {isCanonical} from "@/lib/ek/canon-status";
import {impactChoices,type ImpactReview} from "@/lib/ek/event-impact";
import {reviewEventImpact} from "@/lib/ek/ai/event-impact.functions";
export function EventImpactPanel({projectId,entryId,entries,beforeReview,onApply}:{projectId:string;entryId:string;entries:LoreEntry[];beforeReview:()=>Promise<void>;onApply:(r:ImpactReview,selected:string[])=>Promise<void>}){
 const [eventId,setEvent]=useState(""),[targetId,setTarget]=useState(""),[involvement,setInvolvement]=useState(""),[review,setReview]=useState<ImpactReview|null>(null),[selected,setSelected]=useState<string[]>([]),[busy,setBusy]=useState(false),[error,setError]=useState("");
 const request=useServerFn(reviewEventImpact),qc=useQueryClient(),lock=useRef(false);
 const allowed=entries.filter(e=>e.project_id===projectId&&!e.is_secret&&isCanonical(e.properties));
 const events=allowed.filter(e=>e.type==="event"&&e.start_year!=null).sort((a,b)=>(a.start_year??0)-(b.start_year??0)||a.name.localeCompare(b.name));
 const targets=allowed.filter(e=>e.id!==entryId&&["character","ruler"].includes(e.type)).sort((a,b)=>a.name.localeCompare(b.name));
 const choices=review?impactChoices(review.suggestions):[];
 function reset(){setReview(null);setSelected([]);setError("");}
 async function run(){if(lock.current||!eventId||!involvement.trim())return;lock.current=true;setBusy(true);reset();try{await beforeReview();const r=await request({data:{projectId,entryId,eventId,targetId:targetId||undefined,involvement}});if(!r.ok)throw new Error(r.error);setReview(r.review);}catch(e){setError(e instanceof Error?e.message:"Review failed");}finally{lock.current=false;setBusy(false);void qc.invalidateQueries({queryKey:["coins","wallet"]});void qc.invalidateQueries({queryKey:["wallet"]});}}
 async function apply(){if(lock.current||!review||!selected.length)return;lock.current=true;setBusy(true);setError("");try{await onApply(review,selected);reset();}catch(e){setError(e instanceof Error?e.message:"Could not apply suggestions");}finally{lock.current=false;setBusy(false);}}
 return <div className="space-y-3 min-w-0 rounded-lg border p-3">
 <h3 className="font-medium">Event impact · Spark</h3><p className="text-xs text-muted-foreground">Explore how an existing event changes this character. Only approved suggestions are saved. One paid Spark review; no automatic edits.</p>
 <label className="block text-xs">Dated event<select className="min-h-11 w-full rounded border bg-background p-2" disabled={busy} value={eventId} onChange={e=>{setEvent(e.target.value);reset();}}><option value="">Choose event</option>{events.map(e=><option key={e.id} value={e.id}>{e.name} · {e.end_year??e.start_year}</option>)}</select></label>
 <label className="block text-xs">How was this character involved?<Textarea rows={3} maxLength={1000} value={involvement} disabled={busy} onChange={e=>{setInvolvement(e.target.value);reset();}} placeholder="What did they personally witness, hear or experience?"/></label>
 <label className="block text-xs">Relationship target (optional)<select className="min-h-11 w-full rounded border bg-background p-2" value={targetId} disabled={busy} onChange={e=>{setTarget(e.target.value);reset();}}><option value="">No attitude change</option>{targets.map(e=><option key={e.id} value={e.id}>{e.name}</option>)}</select></label>
 <SparkButton actions={["write"]} disabled={busy||!eventId||!involvement.trim()} onClick={()=>void run()}>{busy?"Working…":"Suggest consequences"}</SparkButton>
 {review&&<section className="space-y-2"><p className="text-sm font-medium">{review.eventName} · Year {review.year}</p>{review.targetName&&<p className="text-xs">Attitudes towards {review.targetName}</p>}{!choices.length?<p className="text-sm text-muted-foreground">No supported suggestions were returned.</p>:<><div className="flex gap-2"><Button size="sm" variant="outline" disabled={busy} onClick={()=>setSelected(choices.map(c=>c.key))}>Select all</Button><Button size="sm" variant="ghost" disabled={busy} onClick={()=>setSelected([])}>Clear</Button></div>{choices.map(c=><label key={c.key} className="flex items-start gap-2 rounded border p-2 text-sm"><input type="checkbox" className="mt-1" disabled={busy} checked={selected.includes(c.key)} onChange={e=>setSelected(old=>e.target.checked?[...old,c.key]:old.filter(k=>k!==c.key))}/><span className="min-w-0 break-words"><strong>{c.label}</strong><span className="mt-1 block whitespace-pre-wrap text-xs text-muted-foreground">{c.text}</span></span></label>)}<Button disabled={busy||!selected.length} onClick={()=>void apply()}>Apply selected ({selected.length})</Button></>}</section>}
 {error&&<p role="alert" className="text-xs text-destructive">{error}</p>}
 </div>;
}
