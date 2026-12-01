import { OutfitBuilder } from "./OutfitBuilder";
import { useRef,useState } from "react";
import { Link } from "@tanstack/react-router";
import { useQueryClient } from "@tanstack/react-query";
import { Shirt } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { toast } from "sonner";
import { createEntry,qk,type LoreEntry,type Property } from "@/lib/ek/api";
import { WARDROBE_SLOTS,wardrobeOf,wardrobeDirection,type WardrobeSlot } from "@/lib/ek/wardrobe";
import { applyGarmentTemplate,applyOutfitTemplate,garmentDirection,garmentFields,garmentProperties,garmentSlot,outfitProperties,readWardrobeSources,wardrobeAssetKind,wardrobeLibrary,type GarmentField } from "@/lib/ek/smart-wardrobe";

export function SmartWardrobeLibrary({projectId,entryId,properties,entries,readOnly,secret,onChange,onBeforeCreate}:{
 projectId:string;entryId:string;properties:Property[];entries:LoreEntry[];readOnly:boolean;secret:boolean;onChange:(p:Property[])=>void;onBeforeCreate:()=>Promise<void>;
}){
 const qc=useQueryClient();
 const latest=useRef(properties);latest.current=properties;
 const [search,setSearch]=useState(""),[selected,setSelected]=useState("");
 const [mode,setMode]=useState<"none"|"garment"|"outfit">("none");
 const [name,setName]=useState(""),[summary,setSummary]=useState("");
 const [slot,setSlot]=useState<WardrobeSlot>("torso");
 const [fields,setFields]=useState<Partial<Record<GarmentField,string>>>({});
 const [busy,setBusy]=useState(false);
 const running=useRef(false);
 const [justCreated,setJustCreated]=useState<LoreEntry[]>([]);
 const library=wardrobeLibrary([...entries,...justCreated.filter(p=>!entries.some(e=>e.id===p.id))],projectId).filter(e=>e.id!==entryId);
 const matches=library.filter(e=>e.name.toLowerCase().includes(search.toLowerCase())||e.summary?.toLowerCase().includes(search.toLowerCase()));
 const asset=library.find(e=>e.id===selected);
 const kind=wardrobeAssetKind(asset?.properties);
 const design=wardrobeOf(properties);
 const sourceIds=readWardrobeSources(properties);
 const availableDesign=!!(wardrobeDirection(design)||design.brief.trim());
 function reset(){setMode("none");setName("");setSummary("");setFields({});}
 async function create(){
  if(readOnly||secret||running.current||mode==="none"||!name.trim())return;
  if(mode==="outfit"&&!availableDesign)return;
  if(library.some(e=>e.name.trim().toLowerCase()===name.trim().toLowerCase())){toast.error("A wardrobe asset with this name already exists.");return;}
  if(mode==="garment"&&garmentDirection({id:"",project_id:projectId,name:name.trim(),type:"artefact",summary,properties:garmentProperties(slot,fields)}).length>500){toast.error("Keep the combined garment description under 500 characters so it fits a wardrobe slot.");return;}
  running.current=true;setBusy(true);
  try{
   await onBeforeCreate();
   const row=await createEntry({project_id:projectId,type:"artefact",name:name.trim(),summary:summary.trim()||null,properties:mode==="garment"?garmentProperties(slot,fields):outfitProperties(wardrobeOf(latest.current))});
   setJustCreated(old=>[...old,row]);
   qc.setQueryData<LoreEntry[]>(qk.lore(projectId),old=>[row,...(old??[]).filter(e=>e.id!==row.id)]);
   setSelected(row.id);setSearch("");reset();toast.success("Reusable wardrobe lore created.");
  }catch(e){toast.error(e instanceof Error?e.message:"Could not create wardrobe lore.");}
  finally{setBusy(false);running.current=false;void qc.invalidateQueries({queryKey:qk.lore(projectId)});}
 }
 function apply(){
  if(readOnly||!asset||busy)return;
  try{
   const next=kind==="garment"?applyGarmentTemplate(latest.current,asset):applyOutfitTemplate(latest.current,asset);
   onChange(next);toast.success("Design applied. Generate a new fitted outfit when ready.");
  }catch(e){toast.error(e instanceof Error?e.message:"Could not apply wardrobe design.");}
 }
 return <section className="space-y-3 rounded-lg border bg-card p-3 sm:p-4" aria-label="Reusable wardrobe">
  <div className="flex items-center gap-2"><Shirt className="h-5 w-5 text-primary"/><h3 className="font-medium">World wardrobe library</h3></div>
  <p className="text-xs text-muted-foreground">Garments and outfit designs are reusable lore entries. Applying a design copies its text, not another character's fitted image. Review anatomy and cultural compatibility before regenerating artwork.</p>
  {!readOnly&&<OutfitBuilder projectId={projectId} entryId={entryId} entries={entries} properties={properties} onChange={onChange}/>}
  {sourceIds.length>0&&<div className="space-y-1"><p className="text-xs font-medium">Previously copied from</p>{sourceIds.map(id=>{const e=library.find(p=>p.id===id);return e?<Link key={id} to="/p/$projectId/lore/$entryId" params={{projectId,entryId:id}} className="block text-sm text-primary underline">{e.name}</Link>:<p key={id} className="text-xs text-muted-foreground">Source no longer available (copied design retained)</p>;})}</div>}
  <label className="block text-sm">Search wardrobe<Input value={search} onChange={e=>setSearch(e.target.value)} placeholder="Uniform, boots, ceremonial robes…" /></label>
  <label className="block text-sm">Choose a garment or outfit<select className="mt-1 min-h-11 w-full rounded border bg-background p-2 text-sm" value={selected} disabled={busy} onChange={e=>setSelected(e.target.value)}>
   <option value="">Select design</option>{matches.map(e=><option key={e.id} value={e.id}>{e.name} · {wardrobeAssetKind(e.properties)}</option>)}
  </select></label>
  {!library.length&&<p className="text-xs text-muted-foreground">No reusable wardrobe designs in this world yet.</p>}
  {asset&&<div className="space-y-2 rounded border p-3">
   <Link to="/p/$projectId/lore/$entryId" params={{projectId,entryId:asset.id}} className="text-sm font-medium text-primary underline">{asset.name}</Link>
   <p className="whitespace-pre-wrap break-words text-xs">{kind==="garment"?(garmentSlot(asset.properties)??"Unspecified slot")+" · "+garmentDirection(asset):[wardrobeDirection(wardrobeOf(Array.isArray(asset.properties)?asset.properties as Property[]:[])),wardrobeOf(Array.isArray(asset.properties)?asset.properties as Property[]:[]).brief].filter(Boolean).join("\n")}</p>
   {!readOnly&&<><p className="text-xs text-muted-foreground">{kind==="garment"?"Replaces the selected garment slot.":"Replaces the current wardrobe design."} Existing fitted artwork is kept in the saved outfit library, not reused on a new design.</p><Button type="button" size="sm" disabled={busy} onClick={apply}>{kind==="garment"?"Apply garment":"Apply outfit design"}</Button></>}
  </div>}
  {!readOnly&&!secret&&<><div className="flex flex-wrap gap-2"><Button type="button" variant="outline" size="sm" disabled={busy} onClick={()=>{reset();setMode("garment");}}>New garment</Button><Button type="button" variant="outline" size="sm" disabled={busy||!availableDesign} onClick={()=>{reset();setMode("outfit");}}>Save current design as reusable outfit</Button></div>
   {!availableDesign&&<p className="text-xs text-muted-foreground">Design clothing in Appearance & culture → Wardrobe before saving a complete outfit.</p>}
   {mode!=="none"&&<div className="space-y-2 rounded border p-3">
    <label className="block text-sm">{mode==="garment"?"Garment name":"Outfit name"}<Input value={name} maxLength={120} disabled={busy} onChange={e=>setName(e.target.value)}/></label>
    <label className="block text-sm">Description<Textarea value={summary} maxLength={mode==="garment"?240:1200} rows={2} disabled={busy} onChange={e=>setSummary(e.target.value)} /></label>
    {mode==="garment"?<><label className="block text-sm">Equipment slot<select value={slot} disabled={busy} className="mt-1 min-h-10 w-full rounded border bg-background p-2" onChange={e=>setSlot(e.target.value as WardrobeSlot)}>{WARDROBE_SLOTS.map(s=><option key={s.id} value={s.id}>{s.label}</option>)}</select></label><div className="grid gap-2 sm:grid-cols-2">{garmentFields.map(key=><label key={key} className="block text-xs">{key}<Input value={fields[key]??""} maxLength={80} disabled={busy} onChange={e=>setFields(old=>({...old,[key]:e.target.value}))}/></label>)}</div><p className="text-xs text-muted-foreground">Keep details concise; the complete description must fit one 500-character clothing slot.</p></>:<p className="whitespace-pre-wrap text-xs">{wardrobeDirection(design)}{"\n"+design.brief}</p>}
    <div className="flex flex-wrap gap-2"><Button type="button" disabled={busy||!name.trim()} onClick={()=>void create()}>{busy?"Saving…":"Create reusable lore entry"}</Button><Button type="button" variant="ghost" disabled={busy} onClick={reset}>Cancel</Button></div>
   </div>}
  </>}
  {!readOnly&&secret&&<p className="text-xs text-muted-foreground">Publishing a reusable design from a hidden entry is disabled.</p>}
 </section>;
}
export function WardrobeAssetDetails({properties,readOnly,onChange}:{properties:Property[];readOnly:boolean;onChange:(p:Property[])=>void}){
 const kind=wardrobeAssetKind(properties);
 if(!kind)return null;
 const design=wardrobeOf(properties);
 return <section className="space-y-2 rounded border p-3">
 <p className="text-xs text-muted-foreground">Reusable {kind} · available to characters and cultures in this world. Edit descriptive fields below. Existing copied designs do not update automatically.</p>
 {kind==="outfit"?<><p className="text-xs font-medium">Outfit slots</p>{WARDROBE_SLOTS.map(s=><label key={s.id} className="block text-xs">{s.label}<Textarea rows={2} maxLength={500} readOnly={readOnly} value={design.slots[s.id]??""} onChange={e=>onChange([...properties.filter(p=>p.key!=="Wardrobe design"),...outfitProperties({...design,slots:{...design.slots,[s.id]:e.target.value}}).filter(p=>p.key==="Wardrobe design")])}/></label>)}<label className="block text-xs">Outfit direction<Textarea maxLength={2000} readOnly={readOnly} value={design.brief} onChange={e=>onChange([...properties.filter(p=>p.key!=="Wardrobe design"),...outfitProperties({...design,brief:e.target.value}).filter(p=>p.key==="Wardrobe design")])}/></label></>:<label className="block text-sm">Equipment slot<select disabled={readOnly} className="mt-1 w-full rounded border bg-background p-2" value={garmentSlot(properties)??""} onChange={e=>onChange([...properties.filter(p=>p.key!=="Wardrobe slot"),{key:"Wardrobe slot",value:e.target.value}])}><option value="">Select slot</option>{WARDROBE_SLOTS.map(s=><option key={s.id} value={s.id}>{s.label}</option>)}</select></label>}
 </section>;
}
