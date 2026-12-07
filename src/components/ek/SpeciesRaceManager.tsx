import {useMemo,useState,type ReactNode} from "react";
import type {Property} from "@/lib/ek/api";
import {readRaces,saveRace,speciesGroupLabel,setRaceLabel,hiddenTraits,setHiddenTraits,groupTraitKeys,speciesGroupAccess,anatomyTraitIrrelevant,raceResolvedProperties,setRace,SPECIES_GROUP_KINDS,type RaceProfile,type SpeciesGroupKind} from "@/lib/ek/species-races";
import {SpeciesQuestionnaire} from "./SpeciesQuestionnaire";
import {SPECIES_QUESTION_KEYS,SPECIES_QUESTIONNAIRE,readSpeciesRules} from "@/lib/ek/species-questionnaire";
import {Button} from "@/components/ui/button";
import {Input} from "@/components/ui/input";
import {Textarea} from "@/components/ui/textarea";
import {SpeciesGroupArtwork,type PopulationArtworkContext} from "./SpeciesGroupArtwork";
import { SpeciesGroupOptions } from "./SpeciesGroupOptions";
import { loreFact } from "@/lib/ek/visual-lore";
export function TraitVisibility({properties,onChange,readOnly=false,canChange=()=>true}:{properties:Property[];onChange:(p:Property[])=>void;readOnly?:boolean;canChange?:(key:string)=>boolean}){
 const [key,setKey]=useState("");
 const hidden=hiddenTraits(properties);
 return <details className="rounded border p-3"><summary className="cursor-pointer text-sm font-medium">Hide character questions ({hidden.length})</summary><p className="mt-2 text-xs text-muted-foreground">Hidden traits are not inherited automatically. Existing individual values remain available as exceptions.</p>
 <div className="mt-2 flex flex-wrap gap-1">{hidden.map(k=><Button key={k} type="button" size="sm" variant="outline" disabled={readOnly} onClick={()=>onChange(setHiddenTraits(properties,hidden.filter(x=>x!==k)))}>{k} · {canChange(k)?"remove":"inactive · remove"}</Button>)}</div>
 {!readOnly&&<div className="mt-2 flex gap-1"><Input list="species-visibility-fields" aria-label="Trait to hide" placeholder="Trait name" value={key} onChange={e=>setKey(e.target.value)}/><datalist id="species-visibility-fields">{[...new Set([...SPECIES_QUESTION_KEYS,"Hair style","Chest / bust","Body fat distribution","Markings","Marking placement"])].filter(canChange).map(k=><option key={k} value={k}/>)}</datalist><Button type="button" size="sm" disabled={!key.trim()||!canChange(key)} onClick={()=>{onChange(setHiddenTraits(properties,[...hidden,key]));setKey("");}}>Hide</Button></div>}</details>;
}
const knownTraits=new Map(SPECIES_QUESTION_KEYS.map(key=>[key.toLowerCase(),key]));
function lineageTraitKey(key:string):string{
 return knownTraits.get(key.toLowerCase())??knownTraits.get(key.toLowerCase().replace(/ notes$/,""))??key;
}

export function SpeciesRaceManager({properties,onChange,readOnly=false,spark,artwork}:{properties:Property[];onChange:(p:Property[])=>void;readOnly?:boolean;spark?:ReactNode;artwork?:PopulationArtworkContext}){
 const [name,setName]=useState("");
 const [kind,setKind]=useState<SpeciesGroupKind>("race");
 const [active,setActive]=useState("");
 const [adding,setAdding]=useState(false);
 const [showAll,setShowAll]=useState(false);
 const [opened,setOpened]=useState<string[]>([]);
 const races=useMemo(()=>readRaces(properties),[properties]);
 const access=useMemo(()=>speciesGroupAccess(properties),[properties]);
 const label=speciesGroupLabel(properties);
 const current=races.find(r=>r.id===active);
 const canChange=(key:string)=>access.allows(key,current?.kind);
 const effective=current?raceResolvedProperties(properties,setRace([],current)):properties;
 const differences=new Set(current?[
  ...current.properties.filter(p=>!p.key.startsWith("_")).map(p=>lineageTraitKey(p.key)),
  ...Object.keys(readSpeciesRules(current.properties)).map(lineageTraitKey),
  ...opened,
 ]:[]);
 const savedCount=current?groupTraitKeys(current).filter(canChange).length:0;
 const inactiveCount=current?groupTraitKeys(current).length-savedCount:0;
 const choices=SPECIES_QUESTIONNAIRE.map(section=>({
  ...section,
  questions:section.questions.filter(question=>
   access.canAddDifference(question.key,current?.kind)&&!differences.has(question.key)&&
   (showAll||!anatomyTraitIrrelevant(question.key,key=>loreFact(effective,key)))),
 })).filter(section=>section.questions.length>0);

 function select(id:string){
  setActive(id);setOpened([]);setShowAll(false);
 }
 function update(profile:RaceProfile){onChange(saveRace(properties,profile));}
 function create(){
  const profile={id:crypto.randomUUID(),name:name.trim(),description:"",properties:[],kind};
  update(profile);select(profile.id);setName("");setAdding(false);
 }
 return <section className="space-y-4 rounded-xl border bg-card p-4" aria-label="Races and subspecies">
  <h2 className="font-display text-2xl">Races &amp; subspecies</h2>
  <p className="text-sm text-muted-foreground">Every group shares the parent species biology. Record only meaningful differences and population ranges. A race or subspecies does not define one compulsory appearance.</p>
  {!!races.length&&<label className="block text-sm font-medium">Choose a group
   <select className="mt-1 min-h-11 w-full rounded border bg-background px-3" value={active} onChange={e=>select(e.target.value)}>
    <option value="">Select a race, subspecies, or lineage</option>
    <SpeciesGroupOptions profiles={races}/>
   </select>
  </label>}
  {!readOnly&&<div className="flex flex-wrap gap-2">{spark}<Button type="button" variant="outline" aria-expanded={adding} onClick={()=>setAdding(!adding)}>{adding?"Cancel":"New race or subspecies"}</Button></div>}
  {!readOnly&&adding&&<div className="space-y-3 rounded-lg border p-3">
   <label className="block text-sm font-medium">Group type
    <select className="mt-1 min-h-11 w-full rounded border bg-background px-3" value={kind} onChange={e=>setKind(e.target.value as SpeciesGroupKind)}>
     {SPECIES_GROUP_KINDS.map(option=><option key={option.value} value={option.value}>{option.label}</option>)}
    </select>
   </label>
   <label className="block text-sm font-medium">Name<Input className="mt-1" value={name} onChange={e=>setName(e.target.value)}/></label>
   <Button type="button" disabled={!name.trim()||races.some(r=>r.name.trim().toLowerCase()===name.trim().toLowerCase())} onClick={create}>Create group</Button>
  </div>}
  {!races.length&&!adding&&<p className="text-sm text-muted-foreground">No groups yet.</p>}
  {current&&<div className="space-y-4 rounded-lg border p-3">
   <label className="block text-sm">Group name<Input value={current.name} readOnly={readOnly} onChange={e=>{if(e.target.value.trim())update({...current,name:e.target.value});}}/></label>
   <label className="block text-sm">Group type
    <select className="mt-1 min-h-11 w-full rounded border bg-background px-3" value={current.kind??"lineage"} disabled={readOnly}
      onChange={e=>{setOpened([]);update({...current,kind:e.target.value as SpeciesGroupKind});}}>
     {SPECIES_GROUP_KINDS.map(option=><option key={option.value} value={option.value}>{option.label}</option>)}
    </select>
   </label>
   <label className="block text-sm">Description<Textarea value={current.description} readOnly={readOnly} onChange={e=>update({...current,description:e.target.value})}/></label>
   {artwork&&<SpeciesGroupArtwork key={current.id} context={artwork} group={current} properties={properties} readOnly={readOnly}/>}
   <p className="text-sm text-muted-foreground">{savedCount} active {savedCount===1?"difference":"differences"}{inactiveCount>0&&` · ${inactiveCount} saved but inactive`}</p>
   {!readOnly&&<div className="space-y-2">
    <label className="block text-sm font-medium">Eligible traits
     <select className="mt-1 min-h-11 w-full min-w-0 rounded border bg-background px-3" value="" disabled={!choices.length}
      onChange={event=>{
       const key=event.target.value;
       if(key)setOpened(previous=>previous.includes(key)?previous:[...previous,key]);
      }}>
      <option value="">{choices.length?"Choose a trait to add":"No traits available to add"}</option>
      {choices.map(section=>(
       <optgroup key={section.id} label={section.title}>
        {section.questions.map(question=><option key={question.key}>{question.key}</option>)}
       </optgroup>
      ))}
     </select>
    </label>
    <p className="text-xs text-muted-foreground">Define a shared trait or open variation under Species traits, then permit this group to differ. You do not need to set a single species appearance.</p>
    <label className="flex min-h-9 w-fit items-center gap-2 text-xs">
     <input type="checkbox" checked={showAll} onChange={event=>setShowAll(event.target.checked)}/>
     Include traits hidden by anatomy
    </label>
   </div>}
   <SpeciesQuestionnaire key={current.id} properties={current.properties} parent={properties} traitKeys={differences} groupKind={current.kind}
    onChange={next=>update({...current,properties:next})} readOnly={readOnly}/>
   <TraitVisibility properties={current.properties} onChange={next=>update({...current,properties:next})} readOnly={readOnly} canChange={canChange}/>
  </div>}
  <details className="rounded border p-3">
   <summary className="cursor-pointer text-sm font-medium">Group settings</summary>
   <label className="mt-2 block text-sm">Label in Character Creator<Input className="mt-1" value={label} readOnly={readOnly}
    onChange={e=>onChange(setRaceLabel(properties,e.target.value))} placeholder="Race or subspecies"/></label>
  </details>
 </section>;
}
