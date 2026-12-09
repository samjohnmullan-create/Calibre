import { useEffect,useRef,useState } from "react";
import { Link } from "@tanstack/react-router";
import { useQueryClient } from "@tanstack/react-query";
import { Plus, X, Pencil } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { createRelationship, qk, useLoreIndex, useRelationships } from "@/lib/ek/api";
import {syncGeographicLocation} from "@/lib/ek/geographic-realm-data";
import {resolveGeographicRealms} from "@/lib/ek/geographic-realm";
import { relLabel } from "@/lib/ek/lore-types";
import { equivalentRelationship,relativeRelationshipChoices,relativeRelationshipDraft,relationshipInScope,relationshipYears,relationshipTargetTypes,type RelationshipScope } from "@/lib/ek/relationship-editor";
import { LoreTokenBadge } from "./LoreToken";
import { EntryPicker } from "./EntryPicker";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { toast } from "sonner";

export function RelationshipsPanel({ projectId, entryId, compact, onOpen, readOnly, scope="all", launch }: { projectId: string; entryId: string; compact?: boolean; onOpen?: (id: string) => void; readOnly?: boolean; scope?:RelationshipScope; launch?:{choiceKey:string;sequence:number;targetTypes?:readonly string[]} }) {
  const { data: rels = [], isSuccess:linksReady,isError:linksError } = useRelationships(projectId);
  const { data: lore = [] } = useLoreIndex(projectId);
  const qc = useQueryClient();
  const name = (id: string) => lore.find((e) => e.id === id)?.name ?? "Unavailable entry";
  const locationStatus=linksReady?resolveGeographicRealms(lore,rels).get(entryId):undefined;
  const mine = rels.filter((r) => relationshipInScope(r.rel_type,scope)&&(r.source_id === entryId || r.target_id === entryId));
  const subjectType=lore.find(e=>e.id===entryId&&e.project_id===projectId)?.type;
  const choices=relativeRelationshipChoices(scope).filter(c=>relationshipTargetTypes(c,subjectType)?.length!==0);
  const [open, setOpen] = useState(false);
  const [choiceKey,setChoiceKey]=useState(scope==="family"?"parent_of:in":"located_within:out");
  const choice=choices.find(c=>c.key===choiceKey)??choices[0];
  const [otherId,setOtherId]=useState("");
  const [targetTypes,setTargetTypes]=useState<readonly string[]|undefined>();
  const lastLaunch=useRef<number>();
  const [from, setFrom] = useState(""); const [to, setTo] = useState("");
  const [editing,setEditing]=useState("");
  const [editFrom,setEditFrom]=useState(""),[editTo,setEditTo]=useState("");
  const [busy,setBusy]=useState(false);
  const submitting=useRef(false);
  const title=scope==="family"?"Family relationships":scope==="other"?"Other relationships":"Relationships";
  const allowedTypes=choice?relationshipTargetTypes(choice,subjectType,targetTypes):undefined;
  const eligible=lore.filter(e=>e.project_id===projectId&&e.id!==entryId&&(!allowedTypes||allowedTypes.includes(e.type)));
  const other=eligible.find(e=>e.id===otherId);
  function resetAdd(){setOtherId("");setFrom("");setTo("");setTargetTypes(undefined);}
  useEffect(()=>{
    if(!launch||readOnly||!linksReady||lastLaunch.current===launch.sequence)return;
    const requested=relativeRelationshipChoices(scope).find(c=>c.key===launch.choiceKey);
    if(!requested||relationshipTargetTypes(requested,subjectType,launch.targetTypes)?.length===0)return;
    lastLaunch.current=launch.sequence;
    setOtherId("");setFrom("");setTo("");setTargetTypes(launch.targetTypes);setChoiceKey(launch.choiceKey);setOpen(true);
  },[launch,readOnly,linksReady,scope,subjectType]);
  async function add() {
    if(readOnly||!linksReady||submitting.current||!other||!choice)return;
    submitting.current=true;setBusy(true);
    try {
      const draft=relativeRelationshipDraft(entryId,other.id,choice,from,to);
      const current=await qc.fetchQuery({queryKey:qk.rels(projectId),staleTime:0,queryFn:async()=>{
        const {data,error}=await supabase.from("entity_relationships").select("*").eq("project_id",projectId);
        if(error)throw error;
        return data??[];
      }});
      if(equivalentRelationship(current,draft))throw new Error("This relationship already exists. Edit its dates if needed.");
      const result=await createRelationship({project_id:projectId,source_id:draft.source_id,target_id:draft.target_id,rel_type:draft.rel_type,valid_from:draft.valid_from,valid_to:draft.valid_to});
      if(!result.length)throw new Error("This relationship already exists.");
      await Promise.all([qc.invalidateQueries({queryKey:qk.rels(projectId)}),qc.invalidateQueries({queryKey:qk.lore(projectId)}),qc.invalidateQueries({queryKey:qk.entry(entryId)})]);
      setOpen(false);resetAdd();toast.success("Relationship linked on both entries.");
    } catch (e) { toast.error((e as Error).message); }
    finally{submitting.current=false;setBusy(false);}
  }
  async function saveDates(id:string){
    if(readOnly||submitting.current||!mine.some(r=>r.id===id))return;
    submitting.current=true;setBusy(true);
    try{
      const dates=relationshipYears(editFrom,editTo);
      const {data,error}=await supabase.from("entity_relationships").update(dates).eq("project_id",projectId).eq("id",id).select("id");
      if(error)throw error;
      if(!data?.length)throw new Error("Relationship unavailable.");
      const edge=mine.find(r=>r.id===id);if(edge)await syncGeographicLocation(supabase,projectId,{...edge,...dates});
      await Promise.all([qc.invalidateQueries({queryKey:qk.rels(projectId)}),qc.invalidateQueries({queryKey:qk.lore(projectId)})]);setEditing("");toast.success("Relationship dates updated.");
    }catch(e){toast.error((e as Error).message);}
    finally{submitting.current=false;setBusy(false);}
  }
  async function remove(id: string) {
    if(readOnly||submitting.current||!mine.some(r=>r.id===id))return;
    const { error } = await supabase.from("entity_relationships").delete().eq("project_id",projectId).eq("id", id);
    if (error) toast.error(error.message); else {if(editing===id)setEditing("");qc.invalidateQueries({ queryKey: qk.rels(projectId) });}
  }
  const opposite = (r: (typeof mine)[number]) => (r.source_id === entryId ? r.target_id : r.source_id);

  return (
    <div className="min-w-0">
      {locationStatus&&scope!=="family"&&["ambiguous","conflict","unassigned","inherited"].includes(locationStatus.status)&&<p role="status" className="mb-2 text-xs text-muted-foreground">{locationStatus.status==="inherited"?"World can be inferred from location links. Review or save its world assignment.":locationStatus.status==="conflict"?"World assignment conflicts with existing location links. Review the world and parent locations.":locationStatus.status==="ambiguous"?"Location links lead to multiple worlds. Choose or correct the intended world before mapping.":"No world is established by this entry’s location links."}</p>}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="eyebrow">{title}</p>
        {!readOnly && <Popover open={open} onOpenChange={v=>{if(!busy){setOpen(v);if(!v)resetAdd();}}}>
          <PopoverTrigger asChild><Button type="button" size="sm" variant="outline" disabled={!linksReady} className="min-h-10"><Plus className="mr-1 h-3.5 w-3.5" />Add {scope==="family"?"family link":"relationship"}</Button></PopoverTrigger>
          <PopoverContent className="w-80 max-w-[calc(100vw-2rem)] space-y-3" align="end">
            <label className="block text-xs font-medium">Relationship to this entry
              <select aria-label="Relationship to this entry" className="mt-1 min-h-11 w-full rounded border bg-background px-2 text-sm" value={choice?.key??""} disabled={busy} onChange={e=>{setChoiceKey(e.target.value);setTargetTypes(undefined);setOtherId("");}}>
                {choices.map(c=><option key={c.key} value={c.key}>{c.label.charAt(0).toUpperCase()+c.label.slice(1)}</option>)}
              </select>
            </label>
            <p className="text-sm font-medium break-words">{name(entryId)} {choice?.label} {other?.name??"…"}</p>
            {other?<div className="flex items-center justify-between gap-2 rounded border p-2 text-sm"><span className="break-words">{other.name}</span><Button type="button" size="sm" variant="ghost" disabled={busy} onClick={()=>setOtherId("")}>Change</Button></div>:<EntryPicker entries={eligible} exclude={[entryId]} onPick={e=>setOtherId(e.id)}/>}
            <details className="rounded border p-2"><summary className="cursor-pointer text-xs font-medium">Optional active years</summary><div className="mt-2 grid grid-cols-2 gap-2"><Input aria-label="Relationship from year" placeholder="From year" inputMode="numeric" value={from} disabled={busy} onChange={e=>setFrom(e.target.value)}/><Input aria-label="Relationship to year" placeholder="To year" inputMode="numeric" value={to} disabled={busy} onChange={e=>setTo(e.target.value)}/></div></details>
            <p className="text-xs text-muted-foreground">One link appears automatically on both lore entries and in the relationship graph.</p>
            <Button type="button" className="w-full" disabled={!other||!choice||busy||!linksReady} onClick={()=>void add()}>{busy?"Saving…":"Link entries"}</Button>
          </PopoverContent>
        </Popover>}
      </div>
      {linksError&&<p role="alert" className="mt-2 text-xs text-destructive">Relationships could not be loaded.</p>}
      {!linksReady&&!linksError&&<p className="mt-2 text-xs text-muted-foreground">Loading relationships…</p>}
      {linksReady&&mine.length === 0 && <p className="mt-2 text-sm text-muted-foreground">{scope==="family"?"No family links yet. Link existing parents, children or other family members here.":"No connections yet."}</p>}
      <ul className="mt-2 space-y-1">
        {mine.map((r) => {
          const incoming = r.target_id === entryId;
          const other = opposite(r);
          return (
            <li key={r.id} className="group rounded-md border p-2 text-sm">
              <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                <span className="text-muted-foreground">{relLabel(r.rel_type, incoming)}</span>
                {(() => { const o = lore.find((e) => e.id === other); return <LoreTokenBadge properties={o?.properties} type={o?.type ?? ""} name={name(other)} />; })()}
                {onOpen ? <button type="button" className="min-w-0 break-words text-left text-primary hover:underline" onClick={() => onOpen(other)}>{name(other)}</button>
                  : <Link to="/p/$projectId/lore/$entryId" params={{ projectId, entryId: other }} className="min-w-0 break-words text-primary hover:underline">{name(other)}</Link>}
                {(r.valid_from !== null || r.valid_to !== null) && <span className="text-xs text-muted-foreground">({r.valid_from ?? "…"}–{r.valid_to ?? "…"})</span>}
                {!compact&&!readOnly&&<div className="ml-auto flex items-center gap-1"><Button type="button" size="icon" variant="ghost" className="h-9 w-9" disabled={busy} aria-label={"Edit relationship dates for "+name(other)} onClick={()=>{setEditing(r.id);setEditFrom(r.valid_from===null?"":String(r.valid_from));setEditTo(r.valid_to===null?"":String(r.valid_to));}}><Pencil className="h-3.5 w-3.5"/></Button><Button type="button" size="icon" variant="ghost" className="h-9 w-9" disabled={busy} aria-label="Remove relationship" onClick={()=>void remove(r.id)}><X className="h-3.5 w-3.5" /></Button></div>}
              </div>
              {editing===r.id&&!readOnly&&!compact&&<div className="mt-2 space-y-2 border-t pt-2"><p className="text-xs text-muted-foreground">Edit the existing link rather than creating another. Both entries use these dates.</p><div className="grid grid-cols-2 gap-2"><Input aria-label="Edit from year" placeholder="From year" inputMode="numeric" value={editFrom} onChange={e=>setEditFrom(e.target.value)} disabled={busy}/><Input aria-label="Edit to year" placeholder="To year" inputMode="numeric" value={editTo} onChange={e=>setEditTo(e.target.value)} disabled={busy}/></div><div className="flex gap-2"><Button type="button" size="sm" disabled={busy} onClick={()=>void saveDates(r.id)}>Save dates</Button><Button type="button" size="sm" variant="ghost" disabled={busy} onClick={()=>setEditing("")}>Cancel</Button></div></div>}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
