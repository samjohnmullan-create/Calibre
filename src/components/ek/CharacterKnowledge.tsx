import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import type { Property } from "@/lib/ek/api";
import { KNOWLEDGE_STATES, knowledgeSchema, readKnowledge, writeKnowledge, knowledgeAtYear, type CharacterKnowledge as Knowledge } from "@/lib/ek/character-knowledge";

export function CharacterKnowledge({properties,readOnly,onChange}:{properties:Property[];readOnly:boolean;onChange:(p:Property[])=>void}) {
  const records=readKnowledge(properties);
  const [draft,setDraft]=useState<Knowledge|null>(null),[year,setYear]=useState(""),[filterYear,setFilterYear]=useState(""),[error,setError]=useState("");
  const validYear=filterYear.trim()===""||Number.isInteger(Number(filterYear));
  const shown=validYear?knowledgeAtYear(records,filterYear.trim()?Number(filterYear):undefined):[];
  function edit(record?:Knowledge){
    setDraft(record?{...record}:{id:crypto.randomUUID(),statement:"",state:"Believes",source:""});
    setYear(record?.learnedYear===undefined?"":String(record.learnedYear));setError("");
  }
  function save(){
    if(!draft||readOnly)return;
    const result=knowledgeSchema.safeParse({...draft,learnedYear:year.trim()?Number(year):undefined});
    if(!result.success){setError("Enter a statement and a valid whole-number world year, or leave the year blank.");return;}
    try{onChange(writeKnowledge(properties,[...records.filter(r=>r.id!==result.data.id),result.data]));setDraft(null);setError("");}catch(e){setError((e as Error).message);}
  }
  return <div className="space-y-3 min-w-0">
    <p className="text-xs text-muted-foreground">Record what this character knows or believes from their own perspective. These are personal claims, not verified world facts. This panel is not a privacy boundary and does not yet control character chat.</p>
    <label className="block text-xs">Preview knowledge at world year<Input type="number" step={1} value={filterYear} onChange={e=>setFilterYear(e.target.value)} placeholder="All years"/></label>
    {!validYear&&<p role="alert" className="text-xs text-destructive">Enter a whole-number year.</p>}
    <p className="text-xs text-muted-foreground">{shown.length} of {records.length} records{filterYear.trim()?" · undated and future knowledge excluded":""}</p>
    {shown.map(r=><details key={r.id} className="rounded border p-2"><summary className="cursor-pointer break-words text-sm font-medium">{r.state} · {r.statement.slice(0,100)}{r.learnedYear===undefined?"":" · Year "+r.learnedYear}</summary><div className="mt-2 space-y-2 text-sm break-words"><p className="whitespace-pre-wrap">{r.statement}</p>{r.source&&<p>Learned from: {r.source}</p>}{!readOnly&&<div className="flex flex-wrap gap-2"><Button type="button" size="sm" variant="outline" onClick={()=>edit(r)}>Edit</Button><Button type="button" size="sm" variant="ghost" onClick={()=>{if(window.confirm("Remove this personal knowledge record?")){onChange(writeKnowledge(properties,records.filter(x=>x.id!==r.id)));if(draft?.id===r.id)setDraft(null);}}}>Remove</Button></div>}</div></details>)}
    {!readOnly&&<Button type="button" size="sm" variant="outline" disabled={records.length>=60} onClick={()=>edit()}>Add knowledge or belief</Button>}
    {!readOnly&&draft&&<div className="space-y-2 rounded border p-3">
      <label className="block text-xs">Personal statement<Textarea rows={3} maxLength={1000} value={draft.statement} onChange={e=>setDraft({...draft,statement:e.target.value})}/></label>
      <label className="block text-xs">Knowledge state<select className="w-full rounded border bg-background p-2" value={draft.state} onChange={e=>setDraft({...draft,state:e.target.value as Knowledge["state"]})}>{KNOWLEDGE_STATES.map(s=><option key={s}>{s}</option>)}</select></label>
      <label className="block text-xs">Year learned<Input type="number" step={1} value={year} onChange={e=>setYear(e.target.value)}/></label>
      <label className="block text-xs">How they learned it<Input maxLength={400} value={draft.source} onChange={e=>setDraft({...draft,source:e.target.value})} placeholder="Witness, letter, rumour, teacher…"/></label>
      <div className="flex flex-wrap gap-2"><Button type="button" onClick={save}>Save knowledge</Button><Button type="button" variant="ghost" onClick={()=>{setDraft(null);setError("");}}>Cancel</Button></div>
      {error&&<p role="alert" className="text-xs text-destructive">{error}</p>}
    </div>}
  </div>;
}
