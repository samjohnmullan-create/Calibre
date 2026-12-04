import {useState} from "react";
import {Button} from "@/components/ui/button";
import {Input} from "@/components/ui/input";
import {Textarea} from "@/components/ui/textarea";
import type {LoreEntry,Property} from "@/lib/ek/api";
import {attitudeSchema,readAttitudes,writeAttitudes,attitudesAtYear,type Attitude} from "@/lib/ek/character-attitudes";
const dimensions=["trust","affection","respect","fear","resentment","loyalty"] as const;
export function CharacterAttitudes({projectId,entryId,entries,properties,readOnly,onChange}:{projectId:string;entryId:string;entries:LoreEntry[];properties:Property[];readOnly:boolean;onChange:(p:Property[])=>void}){
 const records=readAttitudes(properties);
 const [draft,setDraft]=useState<Attitude|null>(null),[year,setYear]=useState(""),[previewYear,setPreviewYear]=useState(""),[error,setError]=useState("");
 const people=entries.filter(e=>e.project_id===projectId&&e.id!==entryId&&!e.is_secret&&["character","ruler"].includes(e.type)).sort((a,b)=>a.name.localeCompare(b.name));
 const name=(id:string)=>people.find(e=>e.id===id)?.name??"Unavailable character";
 const shown=previewYear.trim()?attitudesAtYear(records,Number(previewYear)):records;
 function edit(r?:Attitude){setDraft(r?{...r}:{id:crypto.randomUUID(),targetId:"",trust:50,affection:50,respect:50,fear:0,resentment:0,loyalty:50,reason:"",excludeFromSpark:false});setYear(r?.year===undefined?"":String(r.year));setError("");}
 function save(){if(readOnly||!draft)return;try{
 const r=attitudeSchema.parse({...draft,year:year.trim()?Number(year):undefined});
 if(!people.some(p=>p.id===r.targetId))throw new Error("Select an available character.");
 onChange(writeAttitudes(properties,[...records.filter(x=>x.id!==r.id),r]));setDraft(null);setError("");
 }catch(e){setError(e instanceof Error?e.message:"Invalid attitude");}}
 return <div className="space-y-3 min-w-0">
 <p className="text-xs text-muted-foreground">Record this character's personal feelings towards another person. The other character's feelings and formal lore relationships are independent. Add a dated snapshot after an important event. Undated snapshots represent the current perspective only.</p>
 <label className="block text-xs">Preview at world year<Input type="number" step={1} value={previewYear} onChange={e=>setPreviewYear(e.target.value)} placeholder="All snapshots"/></label>
 {shown.map(r=><details key={r.id} className="rounded border p-2"><summary className="cursor-pointer text-sm font-medium break-words">{name(r.targetId)} · {r.year??"Current"}{r.excludeFromSpark?" · Excluded from Spark":""}</summary><div className="mt-2 grid grid-cols-2 gap-2 text-xs">{dimensions.map(k=><div key={k}><span className="capitalize">{k}: {r[k]}/100</span><progress className="w-full" value={r[k]} max={100}/></div>)}</div><p className="mt-2 text-xs whitespace-pre-wrap break-words">{r.reason}</p>{!readOnly&&<div className="mt-2 flex gap-2"><Button size="sm" variant="outline" onClick={()=>edit(r)}>Edit</Button><Button size="sm" variant="ghost" onClick={()=>{if(window.confirm("Remove this attitude snapshot?")){onChange(writeAttitudes(properties,records.filter(x=>x.id!==r.id)));if(draft?.id===r.id)setDraft(null);}}}>Remove</Button></div>}</details>)}
 {!shown.length&&<p className="text-xs text-muted-foreground">No attitude snapshots recorded for this view.</p>}
 {!readOnly&&<Button size="sm" variant="outline" disabled={records.length>=80||!people.length} onClick={()=>edit()}>Add attitude snapshot</Button>}
 {!readOnly&&draft&&<div className="rounded border p-3 space-y-3">
 <label className="block text-xs">Towards<select className="min-h-11 w-full rounded border bg-background p-2" value={draft.targetId} onChange={e=>setDraft({...draft,targetId:e.target.value})}><option value="">Choose character</option>{people.map(p=><option key={p.id} value={p.id}>{p.name}</option>)}</select></label>
 <label className="block text-xs">World year<Input type="number" step={1} value={year} onChange={e=>setYear(e.target.value)} placeholder="Current if blank"/></label>
 {dimensions.map(k=><label key={k} className="block text-xs capitalize">{k} · {draft[k]}/100<input className="w-full" type="range" min={0} max={100} step={5} value={draft[k]} onChange={e=>setDraft({...draft,[k]:Number(e.target.value)})}/></label>)}
 <label className="block text-xs">Reason or turning point<Textarea rows={3} maxLength={500} value={draft.reason} onChange={e=>setDraft({...draft,reason:e.target.value})}/></label>
 <label className="flex gap-2 text-xs"><input type="checkbox" checked={draft.excludeFromSpark} onChange={e=>setDraft({...draft,excludeFromSpark:e.target.checked})}/>Exclude this snapshot from Spark (not a sharing permission)</label>
 <div className="flex gap-2"><Button onClick={save}>Save snapshot</Button><Button variant="ghost" onClick={()=>{setDraft(null);setError("");}}>Cancel</Button></div>
 {error&&<p role="alert" className="text-xs text-destructive">{error}</p>}
 </div>}
 </div>;
}
