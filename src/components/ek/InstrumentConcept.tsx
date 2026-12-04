import {useAudioWorkStatus} from "@/components/ek/AudioWorkGuard";
import {useRef,useState,useEffect} from "react";
import {useServerFn} from "@tanstack/react-start";
import {useQueryClient} from "@tanstack/react-query";
import {Button} from "@/components/ui/button";
import {Textarea} from "@/components/ui/textarea";
import {SparkButton} from "./SparkButton";
import {draftInstrument} from "@/lib/ek/ai/instrument-design.functions";
import {instrumentDesignContext,applyInstrumentFields,instrumentVisualPrompt,type InstrumentDraft} from "@/lib/ek/instrument-design";
import type {LoreEntry,Property} from "@/lib/ek/api";
export function InstrumentConcept({projectId,entryId,name,summary,properties,entries,disabled,onApply}:{projectId:string;entryId?:string;name:string;summary:string;properties:Property[];entries:LoreEntry[];disabled:boolean;onApply:(next:{name:string;summary:string;properties:Property[]})=>void}){
 const [brief,setBrief]=useState(""),[culture,setCulture]=useState(""),[draft,setDraft]=useState<InstrumentDraft|null>(null),[selected,setSelected]=useState<string[]>([]),[busy,setBusy]=useState(false),[notice,setNotice]=useState("");
 useAudioWorkStatus(!!brief.trim()||!!culture||!!draft,busy);
 const generate=useServerFn(draftInstrument),qc=useQueryClient(),running=useRef(false),mounted=useRef(true);
 useEffect(()=>{mounted.current=true;return()=>{mounted.current=false;};},[]);
 const cultures=entries.filter(e=>e.project_id===projectId&&!e.is_secret&&["civilisation","kingdom","region","settlement","faction","religion"].includes(e.type)).sort((a,b)=>a.name.localeCompare(b.name));
 async function suggest(){
  if(disabled||running.current||!brief.trim())return;running.current=true;setBusy(true);setNotice("");setDraft(null);
  try{const existing=instrumentDesignContext(name,summary,properties),r=await generate({data:{projectId,entryId,brief,name:existing.name,summary:existing.summary,properties:existing.fields,cultureId:culture||undefined}});if(!mounted.current)return;if(!r.ok)throw Error(r.error);setDraft(r.draft);setSelected([...(name.trim()?[]:["name"]),...(summary.trim()?[]:["summary"]),...r.draft.fields.filter(f=>!existing.fields.some(e=>e.key===f.key)).map(f=>f.key)]);}
  catch(e){if(mounted.current)setNotice(e instanceof Error?e.message:"Draft unavailable.");}
  finally{running.current=false;if(mounted.current)setBusy(false);void qc.invalidateQueries({queryKey:["coins","wallet"]});void qc.invalidateQueries({queryKey:["wallet"]});}
 }
 const toggle=(key:string)=>setSelected(s=>s.includes(key)?s.filter(k=>k!==key):[...s,key]);
 return <details className="rounded-lg border p-3"><summary className="font-medium cursor-pointer">Design with Spark</summary><div className="mt-3 space-y-2">
 <p className="text-xs text-muted-foreground">Give Spark a few words or a detailed brief. Only your reviewed suggestions will change the design. Nothing is saved automatically.</p>
 <label className="block text-xs">Concept brief<Textarea rows={4} maxLength={1000} value={brief} disabled={disabled||busy} onChange={e=>setBrief(e.target.value)} placeholder="A crystalline wind instrument played by subterranean monks…"/></label>
 <label className="block text-xs">Cultural inspiration<select className="w-full min-h-11 rounded border bg-background p-2" value={culture} disabled={disabled||busy} onChange={e=>setCulture(e.target.value)}><option value="">No linked culture</option>{cultures.map(e=><option key={e.id} value={e.id}>{e.name}</option>)}</select></label>
 <SparkButton type="button" actions={["write"]} disabled={disabled||busy||!brief.trim()} onClick={suggest}>{busy?"Drafting…":"Draft instrument"}</SparkButton>
 {draft&&<div className="space-y-2 border-t pt-3"><p className="font-medium text-sm">Review concept</p><div className="flex gap-2"><Button size="sm" variant="outline" onClick={()=>setSelected(["name","summary",...draft.fields.map(f=>f.key)])}>Select all</Button><Button size="sm" variant="ghost" onClick={()=>setSelected([])}>Clear selection</Button></div>
 {([{key:"name",value:draft.name},{key:"summary",value:draft.summary},...draft.fields]).map(f=><label key={f.key} className="flex items-start gap-2 rounded border p-2 text-sm"><input className="mt-1" type="checkbox" checked={selected.includes(f.key)} onChange={()=>toggle(f.key)}/><span className="min-w-0"><span className="block text-xs font-medium">{f.key}</span><span className="block whitespace-pre-wrap break-words">{f.value}</span></span></label>)}
 <Button disabled={disabled||!selected.length} onClick={()=>{onApply({name:selected.includes("name")?draft.name:name,summary:selected.includes("summary")?draft.summary:summary,properties:applyInstrumentFields(properties,draft,selected)});setDraft(null);setNotice("Applied to local design. Save the instrument to keep it.");}}>Apply selected suggestions</Button></div>}
 {notice&&<p role="status" className="text-xs">{notice}</p>}</div></details>;
}
export function InstrumentVisualBrief({name,summary,properties}:{name:string;summary:string;properties:Property[]}){
 const [kind,setKind]=useState<"concept"|"diagram">("concept"),[notice,setNotice]=useState("");
 const prompt=instrumentVisualPrompt(name||"Unnamed instrument",summary,properties,kind);
 return <details className="rounded border p-3"><summary className="font-medium cursor-pointer">Visual design & construction</summary><div className="mt-3 space-y-2"><p className="text-xs text-muted-foreground">Build an artwork or labelled diagram brief from the design's physical fields. Copy it into the existing lore artwork generator after saving the instrument.</p><select aria-label="Illustration type" className="min-h-11 w-full rounded border bg-background p-2" value={kind} onChange={e=>{setKind(e.target.value as "concept"|"diagram");setNotice("");}}><option value="concept">Instrument concept art</option><option value="diagram">Labelled construction diagram</option></select><Textarea aria-label="Visual design prompt" rows={5} value={prompt} readOnly/><Button variant="outline" onClick={async()=>{try{await navigator.clipboard.writeText(prompt);setNotice("Prompt copied.");}catch{setNotice("Clipboard unavailable. Select the prompt to copy.");}}}>Copy artwork prompt</Button>{notice&&<p role="status" className="text-xs">{notice}</p>}</div></details>;
}
