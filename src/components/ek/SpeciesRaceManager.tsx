import {useState} from "react";
import type {Property} from "@/lib/ek/api";
import {readRaces,saveRace,raceLabel,setRaceLabel,hiddenTraits,setHiddenTraits,type RaceProfile} from "@/lib/ek/species-races";
import {SpeciesQuestionnaire} from "./SpeciesQuestionnaire";
import {SPECIES_QUESTION_KEYS} from "@/lib/ek/species-questionnaire";
import {Button} from "@/components/ui/button";
import {Input} from "@/components/ui/input";
import {Textarea} from "@/components/ui/textarea";
export function TraitVisibility({properties,onChange,readOnly=false}:{properties:Property[];onChange:(p:Property[])=>void;readOnly?:boolean}){
 const [key,setKey]=useState("");
 const hidden=hiddenTraits(properties);
 return <details className="rounded border p-3"><summary className="cursor-pointer text-sm font-medium">Hide character questions ({hidden.length})</summary><p className="mt-2 text-xs text-muted-foreground">Hidden traits are not inherited automatically. Existing individual values remain available as exceptions.</p>
 <div className="mt-2 flex flex-wrap gap-1">{hidden.map(k=><Button key={k} type="button" size="sm" variant="outline" disabled={readOnly} onClick={()=>onChange(setHiddenTraits(properties,hidden.filter(x=>x!==k)))}>{k} · remove</Button>)}</div>
 {!readOnly&&<div className="mt-2 flex gap-1"><Input list="species-visibility-fields" aria-label="Trait to hide" placeholder="Trait name" value={key} onChange={e=>setKey(e.target.value)}/><datalist id="species-visibility-fields">{[...new Set([...SPECIES_QUESTION_KEYS,"Hair style","Chest / bust","Body fat distribution","Markings","Marking placement"])].map(k=><option key={k} value={k}/>)}</datalist><Button type="button" size="sm" disabled={!key.trim()} onClick={()=>{onChange(setHiddenTraits(properties,[...hidden,key]));setKey("");}}>Hide</Button></div>}</details>;
}
export function SpeciesRaceManager({properties,onChange,readOnly=false}:{properties:Property[];onChange:(p:Property[])=>void;readOnly?:boolean}){
 const [name,setName]=useState(""),[active,setActive]=useState("");
 const races=readRaces(properties),label=raceLabel(properties);
 const current=races.find(r=>r.id===active);
 function update(r:RaceProfile){onChange(saveRace(properties,r));}
 return <section className="rounded-xl border bg-card p-4 space-y-3" aria-label="Race and lineage manager">
 <h2 className="font-display text-2xl">Races & lineages</h2><p className="text-xs text-muted-foreground">Each profile inherits this species. Record only the differences; untouched traits follow the parent.</p>
 <label className="block text-sm">Classification label<Input className="mt-1" value={label} readOnly={readOnly} onChange={e=>onChange(setRaceLabel(properties,e.target.value))} placeholder="Race, lineage, subspecies…"/></label>
 <TraitVisibility properties={properties} onChange={onChange} readOnly={readOnly}/>
 <div className="flex flex-wrap gap-1">{races.map(r=><Button key={r.id} type="button" size="sm" variant={active===r.id?"default":"outline"} onClick={()=>setActive(r.id)}>{r.name}</Button>)}</div>
 {!readOnly&&<div className="flex gap-1"><Input aria-label="New race name" value={name} onChange={e=>setName(e.target.value)} placeholder={"New "+label.toLowerCase()}/><Button type="button" disabled={!name.trim()||races.some(r=>r.name.toLowerCase()===name.trim().toLowerCase())} onClick={()=>{const r={id:crypto.randomUUID(),name:name.trim(),description:"",properties:[]};update(r);setActive(r.id);setName("");}}>Create</Button></div>}
 {current&&<div className="rounded border p-3 space-y-3"><label className="block text-sm">{label} name<Input value={current.name} readOnly={readOnly} onChange={e=>{if(e.target.value.trim())update({...current,name:e.target.value});}}/></label><label className="block text-sm">Description<Textarea value={current.description} readOnly={readOnly} onChange={e=>update({...current,description:e.target.value})}/></label>
 <TraitVisibility properties={current.properties} onChange={p=>update({...current,properties:p})} readOnly={readOnly}/>
 <SpeciesQuestionnaire key={current.id} properties={current.properties} onChange={p=>update({...current,properties:p})} readOnly={readOnly}/>
 </div>}
 </section>;
}
