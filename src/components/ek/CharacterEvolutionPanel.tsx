import {useState} from "react";
import {Link} from "@tanstack/react-router";
import {Button} from "@/components/ui/button";
import {Input} from "@/components/ui/input";
import {Textarea} from "@/components/ui/textarea";
import {toast} from "sonner";
import {useLoreGallery} from "@/lib/ek/lore-gallery";
import {useSignedUrl,type LoreEntry,type Property} from "@/lib/ek/api";
import {anatomyAtAge,markingAgeLabel} from "@/lib/ek/anatomical-markings";
import {lifeStages,saveLifeStage,removeLifeStage,EVOLUTION_FIELDS,cleanLifeStage,type LifeStage} from "@/lib/ek/character-evolution";

function StageImage({path}:{path:string}){const {data:url}=useSignedUrl(path);return url?<img src={url} loading="lazy" alt="Saved historical appearance" className="h-24 w-20 rounded border object-contain"/>:null;}
export function CharacterEvolutionPanel({projectId,entryId,properties,entries,readOnly,onChange}:{projectId:string;entryId:string;properties:Property[];entries:LoreEntry[];readOnly:boolean;onChange:(p:Property[])=>void}){
 const stages=lifeStages(properties);
 const [draft,setDraft]=useState<LifeStage|null>(null);
 const [age,setAge]=useState(""),[year,setYear]=useState("");
 const {data:gallery=[]}=useLoreGallery(projectId,entryId);
 const events=entries.filter(e=>e.project_id===projectId&&e.type==="event"&&!e.is_secret).sort((a,b)=>(a.start_year??0)-(b.start_year??0)||a.name.localeCompare(b.name));
 function edit(stage?:LifeStage){const next=stage??{id:crypto.randomUUID(),name:"",age:0,notes:"",changes:{}};setDraft(next);setAge(stage?String(stage.age):"");setYear(stage?.year===undefined?"":String(stage.year));}
 function save(){if(!draft||readOnly)return;try{
  if(!age.trim())throw new Error("Enter the character's age at this stage.");
  const next=cleanLifeStage({...draft,age:Number(age),year:year.trim()?Number(year):undefined});
  if(!next)throw new Error("Check the stage name, age and year.");
  onChange(saveLifeStage(properties,next));setDraft(null);toast.success("Life stage saved.");
 }catch(e){toast.error((e as Error).message);}}
 return <section className="space-y-3">
 <p className="text-xs text-muted-foreground">Keep distinct appearances across the character’s life. Stages are sorted by age, can point to an existing world event, and never replace the canonical profile or pinned identity. Generate a stage portrait from Cover artwork → Life stage.</p>
 {!stages.length&&<p className="text-sm text-muted-foreground">No saved life stages yet.</p>}
 {stages.map(stage=>{const event=events.find(e=>e.id===stage.eventId);const anatomy=anatomyAtAge(properties,stage.age);const images=gallery.filter(g=>g.caption?.startsWith("Life stage · ")&&g.caption.endsWith(" · "+stage.id));return <details key={stage.id} className="rounded border p-3"><summary className="cursor-pointer text-sm font-medium">{stage.name} · age {stage.age}{stage.year===undefined?"":" · year "+stage.year}</summary>
 <div className="mt-2 space-y-2">{event?<Link to="/p/$projectId/lore/$entryId" params={{projectId,entryId:event.id}} className="block text-xs text-primary underline">{event.name}</Link>:stage.eventId?<p className="text-xs text-muted-foreground">Linked event unavailable</p>:null}
 {stage.notes&&<p className="whitespace-pre-wrap text-sm">{stage.notes}</p>}{Object.entries(stage.changes).map(([k,v])=><p key={k} className="text-xs"><strong>{k}:</strong> {v}</p>)}
 {(anatomy.active.length>0||anatomy.inactive.length>0)&&<details className="rounded border p-2"><summary className="cursor-pointer text-xs font-medium">Anatomy at age {stage.age} · {anatomy.active.length} active</summary>{anatomy.active.map(m=><p key={m.id} className="mt-1 text-xs">{m.type} · {m.side} {m.region} · {m.location||markingAgeLabel(m)}</p>)}{anatomy.inactive.map(m=><p key={m.id} className="mt-1 text-xs text-muted-foreground">Absent: {m.type} · {m.side} {m.region} · {markingAgeLabel(m)}</p>)}</details>}
 {!!images.length&&<div className="flex flex-wrap gap-2">{images.map(img=><StageImage key={img.id} path={img.storage_path}/>)}</div>}
 {!readOnly&&<div className="flex gap-2"><Button type="button" size="sm" variant="outline" onClick={()=>edit(stage)}>Edit stage</Button><Button type="button" size="sm" variant="ghost" onClick={()=>{if(window.confirm("Remove this life stage? Existing gallery images will remain.")){onChange(removeLifeStage(properties,stage.id));if(draft?.id===stage.id)setDraft(null);}}}>Remove</Button></div>}</div></details>;})}
 {!readOnly&&<Button type="button" size="sm" variant="outline" onClick={()=>edit()}>Add life stage</Button>}
 {!readOnly&&draft&&<div className="space-y-3 rounded border p-3">
 <label className="block text-sm">Stage name<Input maxLength={80} value={draft.name} onChange={e=>setDraft({...draft,name:e.target.value})} placeholder="Exiled heir, veteran, elder…"/></label>
 <div className="grid grid-cols-2 gap-2"><label className="block text-sm">Age in years<Input type="number" min={0} max={1000000} step="any" value={age} onChange={e=>setAge(e.target.value)}/></label><label className="block text-sm">World year (optional)<Input type="number" step={1} value={year} onChange={e=>setYear(e.target.value)}/></label></div>
 <label className="block text-sm">Linked world event (optional)<select className="mt-1 w-full rounded border bg-background p-2" value={draft.eventId??""} onChange={e=>setDraft({...draft,eventId:e.target.value||undefined})}><option value="">No event</option>{events.map(e=><option key={e.id} value={e.id}>{e.name}{e.start_year==null?"":" · "+e.start_year}</option>)}</select></label>
 <label className="block text-sm">Appearance changes and life history<Textarea rows={3} maxLength={1200} value={draft.notes} onChange={e=>setDraft({...draft,notes:e.target.value})} placeholder="Ageing, injuries, hairstyle, physical transformation, events that shaped this appearance…"/></label>
 <details className="rounded border p-2"><summary className="cursor-pointer text-sm font-medium">Specific trait overrides</summary><p className="mt-2 text-xs text-muted-foreground">Only completed fields override the matching current trait for this image. Other DNA and anatomical markings active at this age stay in force. Set injury and healing ranges in Anatomical markings.</p><div className="mt-2 grid gap-2 sm:grid-cols-2">{EVOLUTION_FIELDS.map(key=><label key={key} className="block text-xs">{key}<Input maxLength={300} value={draft.changes[key]??""} onChange={e=>setDraft({...draft,changes:{...draft.changes,[key]:e.target.value}})}/></label>)}</div></details>
 <div className="flex gap-2"><Button type="button" onClick={save}>Save stage</Button><Button type="button" variant="ghost" onClick={()=>setDraft(null)}>Cancel</Button></div>
 </div>}
 </section>;
}
