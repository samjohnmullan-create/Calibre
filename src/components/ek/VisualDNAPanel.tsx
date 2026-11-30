import {useState} from "react";
import type {Property} from "@/lib/ek/api";
import {readVisualDNALocks,setVisualDNALock,isVisualDNAKey} from "@/lib/ek/visual-dna";
import {loreFact} from "@/lib/ek/visual-lore";
import {identityFields} from "@/lib/ek/character-identity";
import {Button} from "@/components/ui/button";
import {Lock,Unlock} from "lucide-react";

export function VisualDNAPanel({properties,inherited,readOnly,onChange}:{properties:Property[];inherited:Property[];readOnly:boolean;onChange:(p:Property[])=>void}){
 const [expanded,setExpanded]=useState(false);
 const locks=readVisualDNALocks(properties);
 const seen=new Set<string>();
 const candidates=[...properties,...inherited].filter(p=>isVisualDNAKey(p.key)&&p.value.trim()&&!seen.has(p.key.toLowerCase())&&!!seen.add(p.key.toLowerCase()));
 const label=(key:string)=>identityFields.find(f=>f.key===key)?.label??key;
 const current=(key:string)=>loreFact(properties,key)||loreFact(inherited,key);
 const unlocked=candidates.filter(p=>!locks.some(l=>l.key.toLowerCase()===p.key.toLowerCase()));
 function lockAll(){let next=properties;for(const p of unlocked)next=setVisualDNALock(next,p.key,p.value);onChange(next);}
 return <section className="rounded-xl border bg-card p-4 space-y-3" aria-label="Visual DNA">
 <button type="button" aria-expanded={expanded} onClick={()=>setExpanded(v=>!v)} className="flex w-full items-center justify-between gap-2 text-left"><span className="flex items-center gap-2 font-display text-xl"><Lock className="h-4 w-4"/>Visual DNA</span><span className="text-xs text-muted-foreground">{locks.length} locked · {expanded?"Hide":"Show"}</span></button>
 <p className="text-xs text-muted-foreground">Lock approved physical characteristics for Spark generation. Locks preserve a snapshot even if species defaults or ordinary lore change. They do not prevent manual editing of your lore. Results depend on the image model.</p>
 {expanded&&<div className="space-y-2">
 {!readOnly&&!!unlocked.length&&<Button type="button" size="sm" variant="outline" onClick={lockAll}>Lock all recorded physical traits</Button>}
 {locks.map(l=>{const value=current(l.key),changed=value!==l.value;return <div key={l.key} className="rounded border p-2 space-y-1"><div className="flex items-center gap-1 text-sm font-medium"><Lock className="h-3.5 w-3.5"/>{label(l.key)}</div><p className="text-xs break-words">{l.value}</p>{changed&&<p className="text-xs text-muted-foreground break-words">Current lore: {value||"Not recorded"}. The locked snapshot remains in use.</p>}{!readOnly&&<div className="flex flex-wrap gap-1">{changed&&value&&<Button type="button" size="sm" variant="outline" onClick={()=>onChange(setVisualDNALock(properties,l.key,value))}>Update lock from lore</Button>}<Button type="button" size="sm" variant="ghost" onClick={()=>onChange(setVisualDNALock(properties,l.key,null))}><Unlock className="mr-1 h-3.5 w-3.5"/>Unlock</Button></div>}</div>})}
 {!readOnly&&unlocked.map(p=><div key={p.key} className="flex items-start justify-between gap-2 rounded border p-2"><div className="min-w-0"><p className="text-sm font-medium">{label(p.key)}</p><p className="text-xs text-muted-foreground break-words">{p.value}</p></div><Button type="button" size="sm" variant="outline" onClick={()=>onChange(setVisualDNALock(properties,p.key,p.value))}><Lock className="mr-1 h-3.5 w-3.5"/>Lock</Button></div>)}
 {!locks.length&&!unlocked.length&&<p className="text-xs text-muted-foreground">Record physical traits or identity notes to begin.</p>}
 </div>}
 </section>;
}
