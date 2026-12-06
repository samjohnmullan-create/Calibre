import { GenerateIndividual } from "./GenerateIndividual";
import { legacyMeasurementKey, legacyCharacterMeasurement } from "@/lib/ek/character-measurements";
import { DEEP_PACKS, resolveDeepField } from "@/lib/ek/deep-dive";
import { SpeciesGroupOptions } from "./SpeciesGroupOptions";
import { readRaces, speciesGroupLabel, selectedRaceId, selectedRace, setRace, raceResolvedProperties, speciesTraitHidden, allowedSpeciesOptions, speciesGroupAccess, characterSpeciesRule } from "@/lib/ek/species-races";
import { readSpeciesRules, speciesRuleSummary } from "@/lib/ek/species-questionnaire";
import { speciesRuleTarget } from "@/lib/ek/visual-lore";
import { useRef, useState } from "react";
import { Link } from "@tanstack/react-router";
import { createEntry, type LoreEntry, type Property } from "@/lib/ek/api";
import { BODY_FORMS, BODY_FORM_KEY, type BodyForm } from "@/lib/ek/archetypes";
import { CHARACTER_FIELDS, inheritedSpeciesFacts, speciesDefaultFacts, isSpeciesTraitExcluded, resetSpeciesTrait, setSpeciesTraitOverride, loreFact, selectedSpeciesId, setLoreFact, setSpeciesLink } from "@/lib/ek/visual-lore";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";
import { toast } from "sonner";

export function SpeciesIdentityPanel({projectId,properties,entries,onChange,onCreated,readOnly=false,exceptions=false,onExceptionsChange}:{projectId:string;properties:Property[];entries:LoreEntry[];onChange:(p:Property[])=>void;onCreated:()=>void;readOnly?:boolean;exceptions?:boolean;onExceptionsChange?:(v:boolean)=>void}){
  const latest=useRef(properties);latest.current=properties;
  const [creating,setCreating]=useState(false),[busy,setBusy]=useState(false);
  const [name,setName]=useState(""),[summary,setSummary]=useState(""),[form,setForm]=useState<BodyForm>("Humanoid");
  const [newSpecies,setNewSpecies]=useState<LoreEntry|null>(null);
  const [custom,setCustom]=useState<Record<string,string>>({});
  const list=entries.filter(e=>e.type==="species"&&e.project_id===projectId);
  if(newSpecies&&!list.some(e=>e.id===newSpecies.id))list.push(newSpecies);
  list.sort((a,b)=>a.name.localeCompare(b.name));
  const id=selectedSpeciesId(properties);
  const species=list.find(e=>e.id===id);
  const inherited=inheritedSpeciesFacts(properties,species);
  const defaults=speciesDefaultFacts(species,properties);
  const effectiveSpecies=raceResolvedProperties(species?.properties,properties);
  const structured=readSpeciesRules(effectiveSpecies);
  const races=readRaces(species?.properties),race=selectedRace(species?.properties,properties),groupLabel=speciesGroupLabel(species?.properties);
  const groupAccess=speciesGroupAccess(species?.properties);
  const groupRules=readSpeciesRules(race?.properties);
  const groupSources=new Set([
    ...Object.keys(groupRules).filter(key=>groupAccess.allows(key,race?.kind)).map(speciesRuleTarget),
    ...(race?.properties??[]).filter(fact=>!fact.key.startsWith("_")&&groupAccess.allows(fact.key,race?.kind)).map(fact=>fact.key),
  ].map(key=>key.toLowerCase()));
  const source=(key:string)=>race&&groupSources.has(key.toLowerCase())?race.name:"Species";
  const visible=(key:string)=>exceptions||!!loreFact(properties,key)||!!legacyCharacterMeasurement(properties,key)||!speciesTraitHidden(key,species?.properties,properties);
  function set(key:string,value:string){onChange(setLoreFact(latest.current,key,value));}
  function setIdentity(key:string,value:string){onChange(value.trim()?setSpeciesTraitOverride(latest.current,key,value):resetSpeciesTrait(latest.current,key));}
  async function create(){
    if(!name.trim()||busy||readOnly)return;
    setBusy(true);
    try{
      if(list.some(s=>s.name.trim().toLowerCase()===name.trim().toLowerCase()))throw new Error("A species with this name already exists. Select it instead.");
      const entry=await createEntry({project_id:projectId,name:name.trim(),type:"species",summary:summary.trim()||null,properties:[{key:BODY_FORM_KEY,value:form}]});
      setNewSpecies(entry);onChange(setSpeciesLink(latest.current,entry));onCreated();
      setCreating(false);setName("");setSummary("");toast.success("Species created and selected. Open its dossier to define the full biology.");
    }catch(e){toast.error(e instanceof Error?e.message:"Species could not be created.");}finally{setBusy(false);}
  }

  return <section className="rounded-xl border bg-card p-4 space-y-4" aria-label="Character identity and species">
    <h2 className="font-display text-2xl">Identity & species</h2>
    <label className="block text-sm font-medium">Species from this world
      <select aria-label="Species from this world" className="mt-1 w-full rounded-md border bg-background p-2 text-sm" disabled={readOnly||busy} value={id||""} onChange={e=>{const selected=list.find(s=>s.id===e.target.value);onChange(setSpeciesLink(latest.current,selected??null,selected?"":loreFact(latest.current,"Species")));}}>
        <option value="">Unlinked / custom species</option>
        {id&&!species&&<option value={id}>Missing or unavailable species</option>}
        {list.map(s=><option value={s.id} key={s.id}>{s.name}</option>)}
      </select>
    </label>
    {!id&&<label className="block text-sm">Species name (optional)<Input className="mt-1" value={loreFact(properties,"Species")} readOnly={readOnly} onChange={e=>set("Species",e.target.value)} placeholder="Human, elf, or original species…"/></label>}
    {species&&(races.length>0||selectedRaceId(properties))&&<div className="space-y-2 rounded-lg border p-3">
      <label className="block text-sm font-medium">{groupLabel} <span className="font-normal text-muted-foreground">· optional</span>
        <select aria-label={groupLabel} className="mt-1 min-h-11 w-full rounded-md border bg-background p-2 text-sm"
          value={selectedRaceId(properties)} disabled={readOnly} onChange={e=>onChange(setRace(latest.current,races.find(r=>r.id===e.target.value)))}>
          <option value="">No specific group · {species.name} traits</option>
          {selectedRaceId(properties)&&!race&&<option value={selectedRaceId(properties)}>Missing or unavailable group</option>}
          <SpeciesGroupOptions profiles={races}/>
        </select>
      </label>
      {race&&<p className="text-xs text-muted-foreground">
        {race.description||`Uses ${species.name} traits plus the differences recorded for ${race.name}.`}
      </p>}
    </div>}
    {species&&<label className="flex items-center gap-2 text-xs"><input type="checkbox" checked={exceptions} onChange={e=>onExceptionsChange?.(e.target.checked)}/> Show exceptional / normally hidden options</label>}
    {species&&!readOnly&&<GenerateIndividual properties={properties} species={species} onChange={onChange}/>}
    {species&&<div className="rounded-lg border p-3 space-y-2 text-sm">
      <p className="font-medium">{species.name}</p>
      {species.summary&&<p className="text-muted-foreground">{species.summary}</p>}
      <p className="text-xs text-muted-foreground">{inherited.length} of {defaults.length} resolved traits inherited from the species and selected group. Your individual overrides stay with this character.</p>
      {!!defaults.length&&<details><summary className="cursor-pointer text-xs font-medium">Inherited traits & individual overrides</summary><div className="mt-2 space-y-3">{defaults.filter(p=>visible(p.key)).map((p,i)=>{const own=loreFact(properties,p.key),excluded=isSpeciesTraitExcluded(properties,p.key),overridden=!!own||excluded;return <div key={i} className="rounded-md border p-2 space-y-1"><div className="flex flex-wrap items-center justify-between gap-1"><span className="text-xs font-medium">{p.key}</span><span className="text-xs text-muted-foreground">{overridden?excluded?"Excluded":"Individual override":"Inherited"}</span></div><p className="text-xs text-muted-foreground">{source(p.key)} · {p.value}</p>{!readOnly?<>{(exceptions||!allowedSpeciesOptions(p.key,species?.properties,properties))&&<Input aria-label={"Override "+p.key} className="h-8 text-xs" placeholder={excluded?"Excluded — enter a value to restore":p.value} value={own} onChange={e=>onChange(setSpeciesTraitOverride(latest.current,p.key,e.target.value))}/>}<div className="flex flex-wrap gap-1"><Button type="button" size="sm" variant="ghost" disabled={!overridden} onClick={()=>onChange(resetSpeciesTrait(latest.current,p.key))}>Use inherited default</Button><Button type="button" size="sm" variant="ghost" disabled={excluded} onClick={()=>onChange(setSpeciesTraitOverride(latest.current,p.key,""))}>Exclude</Button></div></>:<p className="text-xs">{excluded?"Not applicable":own||p.value}</p>}</div>})}</div></details>}
      {!!Object.keys(structured).length&&<details><summary className="cursor-pointer text-xs font-medium">Inherited choices, ranges & conditions</summary><div className="mt-2 space-y-2">{Object.entries(structured).filter(([key])=>visible(speciesRuleTarget(key))&&characterSpeciesRule(speciesRuleTarget(key),species.properties,properties)?.applies!==false).map(([key,rule])=>{const target=speciesRuleTarget(key),own=loreFact(properties,target),inheritedValue=loreFact(inherited,target),effective=own||inheritedValue;return <div key={key} className="rounded border p-2 space-y-1"><p className="text-xs font-medium">{target}</p><p className="text-xs text-muted-foreground">{source(target)} · {speciesRuleSummary(rule)}</p><p className="text-xs">{effective?"Current: "+effective:"No individual value selected"}</p>{!readOnly&&rule.mode==="choice"&&!rule.options.length&&<Input aria-label={"Individual "+target} placeholder="Choose an individual value" value={own} onChange={e=>onChange(e.target.value?setSpeciesTraitOverride(latest.current,target,e.target.value):resetSpeciesTrait(latest.current,target))}/>} {!readOnly&&rule.mode==="choice"&&rule.options.length>0&&<div className="flex flex-wrap gap-1">{rule.options.map(option=><Button key={option} type="button" variant="outline" size="sm" aria-pressed={effective===option} className={cn("h-8 text-xs",effective===option&&"border-primary bg-primary/15")} onClick={()=>onChange(setSpeciesTraitOverride(latest.current,target,option))}>{option}</Button>)}</div>}{!readOnly&&rule.mode==="range"&&<label className="block text-xs">Individual measurement ({rule.unit||"units"})<Input type="number" min={rule.min} max={rule.max} placeholder={rule.typical===undefined?"Choose value":String(rule.typical)} value={own?own.replace(rule.unit,"").trim():""} onChange={e=>onChange(e.target.value?setSpeciesTraitOverride(latest.current,target,(e.target.value+" "+rule.unit).trim()):resetSpeciesTrait(latest.current,target))}/>{own&&(Number(own.replace(rule.unit,"").trim())<rule.min||Number(own.replace(rule.unit,"").trim())>rule.max)&&<span className="text-xs text-muted-foreground">Outside species range — individual exception</span>}</label>}{!readOnly&&<Button type="button" variant="ghost" size="sm" onClick={()=>onChange(resetSpeciesTrait(latest.current,target))}>Use species default</Button>}</div>})}</div></details>}
      <Link to="/p/$projectId/species" params={{projectId}} search={{entry:species.id}} className="text-primary underline text-xs">Open species</Link>
    </div>}
    {id&&!species&&<p className="text-xs text-muted-foreground">The selected species is loading, missing or no longer available. Select an accessible species before generating.</p>}
    {!readOnly&&<><Button type="button" variant="outline" size="sm" onClick={()=>setCreating(v=>!v)} disabled={busy}>{creating?"Cancel species creation":"+ Create new species"}</Button>
    {creating&&<div className="rounded-md border p-3 space-y-3">
      <label className="block text-sm">Species name<Input className="mt-1" maxLength={120} value={name} onChange={e=>setName(e.target.value)} placeholder="Vaelari" disabled={busy}/></label>
      <label className="block text-sm">Body form<select className="mt-1 w-full rounded-md border bg-background p-2 text-sm" value={form} onChange={e=>setForm(e.target.value as BodyForm)} disabled={busy}>{BODY_FORMS.map(f=><option key={f.id} value={f.id}>{f.id}</option>)}</select></label>
      <label className="block text-sm">Species description<Textarea className="mt-1" maxLength={3000} value={summary} onChange={e=>setSummary(e.target.value)} disabled={busy}/></label>
      <Button type="button" onClick={create} disabled={busy||!name.trim()}>{busy?"Creating…":"Create & select species"}</Button>
    </div>}</>}
    <div className="grid gap-3 sm:grid-cols-2">{CHARACTER_FIELDS.map(field=>{
      if(!visible(field.key))return null;
      const value=loreFact(properties,field.key);
      const inheritedValue=loreFact(inherited,field.key);
      const legacyKey=legacyMeasurementKey(field.key);
      const legacy=legacyCharacterMeasurement(properties,field.key);
      const vitals=DEEP_PACKS.find(p=>p.id==="vitals");
      const oldField=vitals?.fields.find(f=>legacyKey==="Deep dive · vitals · "+f.id);
      const oldBaseline=vitals&&oldField?resolveDeepField(properties,vitals,oldField,list,true):null;
      const excluded=isSpeciesTraitExcluded(properties,field.key);
      const effective=value||inheritedValue;
      const restricted=allowedSpeciesOptions(field.key,species?.properties,properties);
      const options=restricted&&!exceptions?[...restricted]:[...new Set([...field.options,...(restricted??[])])] as string[];
      const incompatible=!!value&&!!restricted&&!restricted.includes(value);
      const matchedRule=species?characterSpeciesRule(field.key,species.properties,properties):undefined;
      const range=matchedRule?.applies&&matchedRule.rule.mode==="range"?matchedRule.rule:undefined;
      if(effective&&!options.includes(effective)&&options.length)options.push(effective);
      return <div key={field.key} className={options.length?"sm:col-span-2":""}>
        <label className="block text-sm font-medium" htmlFor={"character-"+field.key}>{field.key}{incompatible&&<span className="ml-1 text-xs text-muted-foreground"> · existing exception</span>}</label>
        {inheritedValue&&<p className="mt-1 text-xs text-muted-foreground">Inherited from {source(field.key)} · {inheritedValue}</p>}
        {excluded&&<p className="mt-1 text-xs text-muted-foreground">Excluded from inheritance.</p>}
        {legacyKey&&legacy&&<div className="mt-2 space-y-1 rounded border p-2 text-xs text-muted-foreground"><p>{legacy===value?"Matching value from the older editor":"Saved value from the older measurements editor"}: {legacy}</p>{!readOnly&&<div className="flex flex-wrap gap-1"><Button type="button" size="sm" variant="outline" onClick={()=>onChange(setLoreFact(setSpeciesTraitOverride(latest.current,field.key,legacy),legacyKey,""))}>Use saved measurement</Button>{(value||inheritedValue||excluded)&&<Button type="button" size="sm" variant="ghost" onClick={()=>onChange(setLoreFact(latest.current,legacyKey,""))}>Keep current measurement</Button>}</div>}</div>}
        {!legacy&&!value&&!inheritedValue&&oldBaseline?.inherited&&<p className="mt-1 text-xs text-muted-foreground">Species reference ({oldBaseline.source}): {oldBaseline.value}</p>}
        {range&&<p className="mt-1 text-xs text-muted-foreground">Species range: {range.min}–{range.max} {range.unit}. Individual exceptions remain editable.</p>}
        {!readOnly&&species&&(value||excluded)&&!!loreFact(defaults,field.key)&&<Button type="button" size="sm" variant="ghost" className="min-h-10" onClick={()=>setIdentity(field.key,"")}>Use inherited default</Button>}
        {options.length?<><div role="group" aria-label={field.key} className="mt-1 flex flex-wrap gap-1.5">{options.map(option=><Button key={option} type="button" variant="outline" size="sm" aria-pressed={option===effective} disabled={readOnly} className={cn("h-auto min-h-10 px-2 py-1 text-xs",effective===option&&"border-primary bg-primary/15")} onClick={()=>setIdentity(field.key,value===option?"":option)}>{option}</Button>)}</div>
          {!readOnly&&(!restricted||exceptions)&&<div className="mt-1 flex gap-1"><Input className="h-8 text-xs" aria-label={"Custom "+field.key} value={custom[field.key]??""} placeholder="Custom…" onChange={e=>setCustom(v=>({...v,[field.key]:e.target.value}))}/><Button size="sm" type="button" variant="ghost" disabled={!custom[field.key]?.trim()} onClick={()=>{setIdentity(field.key,custom[field.key].trim());setCustom(v=>({...v,[field.key]:""}));}}>Set</Button></div>}</>:<Input id={"character-"+field.key} className="mt-1" value={readOnly?effective:value} readOnly={readOnly} placeholder={inheritedValue|| (range?`${range.min}–${range.max} ${range.unit}`:field.key==="Height"?"178 cm":field.key==="Weight"?"70 kg":"")} onChange={e=>setIdentity(field.key,e.target.value)}/>}
      </div>;
    })}</div>
  </section>;
}
