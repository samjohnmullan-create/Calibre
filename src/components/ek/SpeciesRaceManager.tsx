import {useState} from "react";
import type {Property} from "@/lib/ek/api";
import {readRaces,saveRace,raceLabel,setRaceLabel,hiddenTraits,setHiddenTraits,type RaceProfile} from "@/lib/ek/species-races";
import {SpeciesQuestionnaire} from "./SpeciesQuestionnaire";
import {SPECIES_QUESTION_KEYS,SPECIES_QUESTIONNAIRE,readSpeciesRules} from "@/lib/ek/species-questionnaire";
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
const knownTraits=new Map(SPECIES_QUESTION_KEYS.map(key=>[key.toLowerCase(),key]));
function lineageTraitKey(key:string):string{
 return knownTraits.get(key.toLowerCase())??knownTraits.get(key.toLowerCase().replace(/ notes$/,""))??key;
}

export function SpeciesRaceManager({properties,onChange,readOnly=false}:{properties:Property[];onChange:(p:Property[])=>void;readOnly?:boolean}){
 const [name,setName]=useState("");
 const [active,setActive]=useState("");
 const [adding,setAdding]=useState(false);
 const [newTrait,setNewTrait]=useState("");
 const [opened,setOpened]=useState<string[]>([]);
 const races=readRaces(properties),label=raceLabel(properties);
 const current=races.find(r=>r.id===active);
 const differences=new Set(current?[
  ...current.properties.filter(p=>!p.key.startsWith("_")).map(p=>lineageTraitKey(p.key)),
  ...Object.keys(readSpeciesRules(current.properties)).map(lineageTraitKey),
  ...opened,
 ]:[]);
 function select(id:string){
  setActive(id);setNewTrait("");setOpened([]);
 }
 function update(r:RaceProfile){onChange(saveRace(properties,r));}
 return <section className="space-y-3 rounded-xl border bg-card p-4" aria-label="Lineages">
  <h2 className="font-display text-2xl">Lineages</h2>
  <p className="text-sm text-muted-foreground">Use a lineage for a group with different inherited traits. Any trait you leave blank follows the species.</p>
  {!!races.length&&<label className="block text-sm font-medium">Choose {label.toLowerCase()}
   <select className="mt-1 min-h-11 w-full rounded border bg-background px-3" value={active} onChange={e=>select(e.target.value)}>
    <option value="">Select a profile</option>
    {races.map(race=><option key={race.id} value={race.id}>{race.name}</option>)}
   </select>
  </label>}
  {!readOnly&&<Button type="button" variant="outline" aria-expanded={adding} onClick={()=>setAdding(!adding)}>{adding?"Cancel":`Add ${label.toLowerCase()}`}</Button>}
  {!readOnly&&adding&&<div className="flex flex-wrap gap-2">
   <Input className="min-w-32 flex-1" aria-label={`New ${label.toLowerCase()} name`} value={name} onChange={e=>setName(e.target.value)} placeholder="Name"/>
   <Button type="button" disabled={!name.trim()||races.some(r=>r.name.toLowerCase()===name.trim().toLowerCase())}
    onClick={()=>{const race={id:crypto.randomUUID(),name:name.trim(),description:"",properties:[]};update(race);select(race.id);setName("");setAdding(false);}}>Create</Button>
  </div>}
  {!races.length&&!adding&&<p className="text-sm text-muted-foreground">No lineages yet.</p>}
  {current&&<div className="space-y-4 rounded-lg border p-3">
   <label className="block text-sm">{label} name<Input value={current.name} readOnly={readOnly} onChange={e=>{if(e.target.value.trim())update({...current,name:e.target.value});}}/></label>
   <label className="block text-sm">Description<Textarea value={current.description} readOnly={readOnly} onChange={e=>update({...current,description:e.target.value})}/></label>
   {!readOnly&&<div className="flex flex-wrap items-end gap-2">
    <label className="min-w-40 flex-1 text-sm font-medium">Add a difference
     <select className="mt-1 min-h-10 w-full rounded border bg-background px-2" value={newTrait} onChange={e=>setNewTrait(e.target.value)}>
      <option value="">Choose a trait</option>
      {SPECIES_QUESTIONNAIRE.map(section=>{
       const options=section.questions.filter(question=>!differences.has(question.key));
       return options.length>0&&<optgroup key={section.id} label={section.title}>{options.map(question=><option key={question.key}>{question.key}</option>)}</optgroup>;
      })}
     </select>
    </label>
    <Button type="button" disabled={!newTrait} onClick={()=>{setOpened([...opened,newTrait]);setNewTrait("");}}>Add trait</Button>
   </div>}
   <SpeciesQuestionnaire key={current.id} properties={current.properties} parent={properties} traitKeys={differences}
    onChange={next=>update({...current,properties:next})} readOnly={readOnly}/>
   <TraitVisibility properties={current.properties} onChange={next=>update({...current,properties:next})} readOnly={readOnly}/>
  </div>}
  <details className="rounded border p-3">
   <summary className="cursor-pointer text-sm font-medium">Lineage settings</summary>
   <label className="mt-2 block text-sm">Label in Character Creator<Input className="mt-1" value={label} readOnly={readOnly}
    onChange={e=>onChange(setRaceLabel(properties,e.target.value))} placeholder="Lineage, race, subspecies…"/></label>
  </details>
 </section>;
}
