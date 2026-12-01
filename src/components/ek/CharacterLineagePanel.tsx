import { useRef, useState } from "react";
import { BloodlineDesigner,BloodlinePreview } from "./BloodlineDesigner";
import { linkedPublicSpecies,mixedSpeciesParents,applyHybridChoice } from "@/lib/ek/hybrid-ancestry";
import { applyBloodlineSelection,speciesBloodlineTemplates,type BloodlineSelection } from "@/lib/ek/bloodline";
import { OffspringDraftEditor } from "./OffspringDraftEditor";
import { mergeOffspringTraits, type OffspringDraft } from "@/lib/ek/offspring-draft";
import { Link } from "@tanstack/react-router";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { createEntry, createRelationship, qk, useRelationships, type LoreEntry, type Property } from "@/lib/ek/api";
import { applyParentTraits, biologicalParents, childSpeciesDefaults, lineagePeople, parentTraitOptions, type TraitOption } from "@/lib/ek/character-lineage";
import { loreFact, isSpeciesTraitExcluded } from "@/lib/ek/visual-lore";
import { isVisualDNALocked } from "@/lib/ek/visual-dna";

const norm = (key: string) => key.trim().toLowerCase();
function TraitChoices({options, selected, onChange, disabled}: {options:TraitOption[];selected:Record<string,string>;onChange:(v:Record<string,string>)=>void;disabled:boolean}) {
  const keys = [...new Set(options.map(o=>norm(o.key)))];
  return <div className="space-y-2">
    {!keys.length && <p className="text-xs text-muted-foreground">No explicitly inheritable traits have been recorded in these parents yet.</p>}
    {keys.map(key => {
      const matches=options.filter(o=>norm(o.key)===key);
      return <label key={key} className="block text-sm">{matches[0].key}
        <select className="mt-1 min-h-10 w-full rounded border bg-background p-2 text-sm" disabled={disabled} value={selected[key]??""} onChange={e=>onChange({...selected,[key]:e.target.value})}>
          <option value="">Leave unspecified / use species default</option>
          {matches.map(o=><option key={o.parentId} value={o.parentId}>{o.parentName}: {o.value}</option>)}
        </select>
      </label>;
    })}
  </div>;
}
function chosen(options:TraitOption[], picks:Record<string,string>) { return options.filter(o=>picks[norm(o.key)]===o.parentId); }

export function CharacterLineagePanel({projectId,entryId,name,properties,entries,readOnly,secret,onChange,onBeforeCreate}:{
  projectId:string;entryId:string;name:string;properties:Property[];entries:LoreEntry[];readOnly:boolean;secret:boolean;onChange:(p:Property[])=>void;onBeforeCreate:()=>Promise<void>;
}) {
  const qc=useQueryClient();
  const {data:rels=[],isPending,error}=useRelationships(projectId);
  const [coParent,setCoParent]=useState("");
  const [childName,setChildName]=useState("");
  const [draft,setDraft]=useState<OffspringDraft|null>(null);
  const [drafting,setDrafting]=useState(false);
  const [inherit,setInherit]=useState<Record<string,string>>({});
  const [childPicks,setChildPicks]=useState<Record<string,string>>({});
  const [bloodlineSelection,setBloodlineSelection]=useState<BloodlineSelection>({});
  const [recordHybrid,setRecordHybrid]=useState(false);
  const [hybridSpecies,setHybridSpecies]=useState("");
  const [created,setCreated]=useState<{id:string;parents:string[]}|null>(null);
  const [linked,setLinked]=useState(false);
  const [busy,setBusy]=useState(false);
  const submitting=useRef(false);
  const parents=biologicalParents(entryId,rels,entries,projectId);
  const adoptive=entries.filter(e=>e.project_id===projectId&&rels.some(r=>r.rel_type==="adoptive_parent_of"&&r.source_id===e.id&&r.target_id===entryId));
  const current={id:entryId,project_id:projectId,name,type:"character",properties,is_secret:secret};
  const partners=lineagePeople(entries,projectId).filter(e=>e.id!==entryId&&!e.is_secret).sort((a,b)=>a.name.localeCompare(b.name));
  const partner=partners.find(e=>e.id===coParent);
  const sourceParents=partner?[current,partner]:[current];
  const existingOptions=parentTraitOptions(parents,entries,projectId).filter(o=>!loreFact(properties,o.key).trim()&&!isVisualDNALocked(properties,o.key)&&!isSpeciesTraitExcluded(properties,o.key));
  const options=parentTraitOptions(sourceParents,entries,projectId);
  const speciesDefaults=childSpeciesDefaults(sourceParents,entries,projectId);
  const linkedSpecies=linkedPublicSpecies(current,entries,projectId);
  const hybridOrigins=mixedSpeciesParents(sourceParents,entries,projectId);
  async function createChild() {
    if(readOnly||secret||drafting||submitting.current||linked||(!created&&(!childName.trim()||!partner)))return;
    submitting.current=true;setBusy(true);
    let pending=created;
    try {
      if(!pending){
        await onBeforeCreate();
        const base=applyBloodlineSelection(applyParentTraits(applyHybridChoice(speciesDefaults,sourceParents,entries,projectId,hybridSpecies,recordHybrid),chosen(options,childPicks),options),properties,partner?.properties,bloodlineSelection);
        const paragraphs=draft?.lore.map(p=>p.trim()).filter(Boolean)??[];
        const child=await createEntry({project_id:projectId,name:childName.trim(),type:"character",properties:draft?mergeOffspringTraits(base,draft.traits):base,...(draft?{summary:draft.summary.trim()||null,body:{type:"doc",content:paragraphs.map(text=>({type:"paragraph",content:[{type:"text",text}]}))},body_text:paragraphs.join("\n\n")}:{})});
        pending={id:child.id,parents:sourceParents.map(p=>p.id)};
        setCreated(pending);
        qc.setQueryData<LoreEntry[]>(qk.lore(projectId),old=>[child,...(old??[]).filter(e=>e.id!==child.id)]);
      }
      for(const parentId of pending.parents) await createRelationship({project_id:projectId,source_id:parentId,target_id:pending.id,rel_type:"parent_of"});
      setLinked(true);toast.success("Child created and linked to both parents.");
    }catch(e){toast.error(pending?"Child saved. Retry linking the parents without creating another child.":e instanceof Error?e.message:"Could not create child.");}
    finally {void qc.invalidateQueries({queryKey:qk.lore(projectId)});void qc.invalidateQueries({queryKey:qk.rels(projectId)});setBusy(false);submitting.current=false;}
  }
  return <section className="space-y-3 rounded-xl border bg-card p-3 sm:p-4" aria-label="Character lineage">
    <p className="text-xs text-muted-foreground">Family tree links are the source of truth. Choose recorded biological traits to inherit; no parental portraits, age, memories, personal scars or DNA locks are copied.</p>
    {isPending&&<p className="text-xs">Loading family links…</p>}
    {error&&<p role="alert" className="text-sm text-destructive">Family links could not be loaded.</p>}
    <div className="space-y-1">
      <p className="text-sm font-medium">Biological parents</p>
      {parents.length?parents.map(p=><Link key={p.id} to="/p/$projectId/lore/$entryId" params={{projectId,entryId:p.id}} className="block text-sm text-primary underline">{p.name}</Link>):!isPending&&!error&&<p className="text-xs text-muted-foreground">No biological parents linked. Use Connections → Add → Other → Parent of to link an existing parent.</p>}
      {adoptive.map(p=><p key={p.id} className="text-xs text-muted-foreground">Adoptive parent: {p.name} (not used for biological inheritance)</p>)}
    </div>
    <BloodlineDesigner properties={properties} templates={speciesBloodlineTemplates(linkedSpecies?.properties)} readOnly={readOnly||busy||drafting} onChange={p=>{onChange(p);setBloodlineSelection({});}}/>
    {!readOnly&&!!existingOptions.length&&<details className="space-y-2 rounded border p-3"><summary className="cursor-pointer text-sm font-medium">Inherit traits from linked parents</summary>
      <TraitChoices options={existingOptions} selected={inherit} onChange={setInherit} disabled={false}/>
      <Button type="button" size="sm" disabled={!chosen(existingOptions,inherit).length} onClick={()=>{onChange(applyParentTraits(properties,chosen(existingOptions,inherit),existingOptions));setInherit({});toast.success("Selected traits applied to character.");}}>Apply selected traits</Button>
    </details>}
    {!readOnly&&!secret&&<details id="create-offspring" className="space-y-3 rounded border p-3" open={created?true:undefined}>
      <summary className="cursor-pointer text-sm font-medium">Create a child lore entry</summary>
      <p className="text-xs text-muted-foreground">Create a new character with {name} and another existing character as parents. Shared species and race are prefilled when both match; mixed species need a creator decision.</p>
      <label className="block text-sm">Child name<Input className="mt-1" maxLength={120} value={childName} disabled={busy||drafting||!!created} onChange={e=>setChildName(e.target.value)}/></label>
      <label className="block text-sm">Other parent<select className="mt-1 min-h-10 w-full rounded border bg-background p-2" value={coParent} disabled={busy||drafting||!!created} onChange={e=>{setCoParent(e.target.value);setChildPicks({});setBloodlineSelection({});setRecordHybrid(false);setHybridSpecies("");setDraft(null);}}><option value="">Select another character</option>{partners.map(p=><option key={p.id} value={p.id}>{p.name}</option>)}</select></label>
      {partner&&<><p className="text-xs text-muted-foreground">{loreFact(speciesDefaults,"Species")?"Shared species: "+loreFact(speciesDefaults,"Species"):"No shared linked species — choose in the new dossier."}</p>
      {hybridOrigins.length===2&&<div className="space-y-2 rounded border p-2"><p className="text-xs font-medium">Mixed species: {hybridOrigins.map(e=>e.name).join(" × ")}</p><label className="flex gap-2 text-xs"><input type="checkbox" checked={recordHybrid} disabled={busy||drafting||!!created} onChange={e=>{setRecordHybrid(e.target.checked);setHybridSpecies("");}}/>Confirm this cross is possible in your world and record ancestry</label>{recordHybrid&&<label className="block text-xs">Child species (optional)<select className="w-full rounded border bg-background p-2" value={hybridSpecies} disabled={busy||drafting||!!created} onChange={e=>setHybridSpecies(e.target.value)}><option value="">Leave species unassigned</option>{entries.filter(e=>e.project_id===projectId&&e.type==="species"&&!e.is_secret).sort((a,b)=>a.name.localeCompare(b.name)).map(e=><option key={e.id} value={e.id}>{e.name}</option>)}</select><span className="text-muted-foreground">Choose an existing parent or hybrid species. No new species or biological compatibility is inferred.</span></label>}</div>}
      <TraitChoices options={options} selected={childPicks} onChange={setChildPicks} disabled={busy||drafting||!!created}/>
      <BloodlinePreview a={properties} b={partner.properties} selection={bloodlineSelection} onChange={setBloodlineSelection} disabled={busy||drafting||!!created}/>
      {!created&&<OffspringDraftEditor key={partner.id} projectId={projectId} parentIds={[entryId,partner.id]} name={childName} disabled={busy} draft={draft} onDraft={d=>{setDraft(d);if(d?.name&&!childName.trim())setChildName(d.name);}} onBeforeGenerate={onBeforeCreate} onBusy={setDrafting}/>}</>}
      {!linked&&<Button type="button" disabled={busy||drafting||(!created&&(!childName.trim()||!partner))} onClick={()=>void createChild()}>{busy?"Saving…":created?"Retry parent links":draft?"Approve draft & create child":"Create child & link parents"}</Button>}
      {created&&<Link to="/p/$projectId/lore/$entryId" params={{projectId,entryId:created.id}} className="block text-sm text-primary underline">Open new character{linked?"":" (parent links may be incomplete)"}</Link>}
    </details>}
    {!readOnly&&secret&&<p className="text-xs text-muted-foreground">Creating a public child from a hidden parent is disabled to avoid exposing secret lore.</p>}
  </section>;
}
