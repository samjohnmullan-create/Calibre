import { AnatomicalBodyMap } from "./AnatomicalBodyMap";
import {useState} from "react";
import {useSignedUrl,type Property} from "@/lib/ek/api";
import {useLoreGallery} from "@/lib/ek/lore-gallery";
import {artworkSources,isWorldArtworkPath} from "@/lib/ek/artwork-reference";
import {readMarkings,emptyMarking,upsertMarking,toggleMarkingLock,deleteMarking,markingAgeLabel,canonicalMarkingAge,markingAtAge,MARKING_TYPES,MARKING_REGIONS,MARKING_SIDES,type AnatomicalMarking} from "@/lib/ek/anatomical-markings";
import {Button} from "@/components/ui/button";
import {Input} from "@/components/ui/input";
import {Textarea} from "@/components/ui/textarea";
import {Lock,Unlock,Plus} from "lucide-react";

function MarkingPicture({path}:{path:string}){
 const {data:url}=useSignedUrl(path||null);
 return url?<img src={url} alt="Marking reference" loading="lazy" className="h-24 w-24 rounded border object-contain"/>:null;
}
export function AnatomicalMarkingEditor({projectId,entryId,coverPath,properties,readOnly,onChange}:{projectId:string;entryId:string;coverPath:string|null;properties:Property[];readOnly:boolean;onChange:(p:Property[])=>void}){
 const [draft,setDraft]=useState<AnatomicalMarking|null>(null);
 const [error,setError]=useState("");
 const [confirmDelete,setConfirmDelete]=useState("");
 const gallery=useLoreGallery(projectId,entryId);
 const sources=artworkSources({cover_path:coverPath,properties},gallery.data??[]).filter(s=>isWorldArtworkPath(projectId,s.path));
 const marks=readMarkings(properties);
 const currentAge=canonicalMarkingAge(properties);
 const update=(key:keyof AnatomicalMarking,value:string)=>setDraft(old=>old?{...old,[key]:value}:old);
 function save(){if(!draft||readOnly)return;try{if(draft.placement&&!sources.some(s=>s.path===draft.placement?.path))throw new Error("Choose an available body map image or clear its pin.");if(draft.referencePath&&!sources.some(s=>s.path===draft.referencePath))throw new Error("Choose an available reference from this character's gallery.");onChange(upsertMarking(properties,draft));setDraft(null);setError("");}catch(e){setError(e instanceof Error?e.message:"Could not save marking.");}}
 return <section className="rounded-xl border bg-card p-4 space-y-3" aria-label="Anatomical marking editor">
 <h2 className="font-display text-2xl">Anatomical markings</h2>
 <p className="text-xs text-muted-foreground">Record location from the character's own left and right, not the viewer's. Locked markings take priority over conflicting generation directions when active. Set an optional age interval for scars, injuries, limb changes, prosthetics and healing; an end age is exclusive. Undated records apply to all stages. Marking reference images are stored for visual inspection; they are not automatically sent to image models yet.</p>
 {!draft&&<AnatomicalBodyMap properties={properties} sources={sources} marks={marks}/>}
 {marks.map(m=><div key={m.id} className="rounded border p-3 space-y-2"><div className="flex items-center gap-2"><p className="font-medium text-sm flex-1">{m.type} · {[m.side,m.region,m.location].filter(Boolean).join(" / ")}</p>{m.locked&&<Lock className="h-4 w-4"/>}</div>
 <p className="text-xs text-muted-foreground">{markingAgeLabel(m)}{(m.fromAge!==undefined||m.untilAge!==undefined)?currentAge===undefined?" · Current age unknown; dated changes require a saved life stage":markingAtAge(m,currentAge)?" · Active at current age":" · Not active at current age":""}</p>
 {m.placement&&<p className="text-xs text-muted-foreground">Map pin: {m.placement.view} · {Math.round(m.placement.x*100)}%, {Math.round(m.placement.y*100)}%{!sources.some(s=>s.path===m.placement?.path)?" · reference unavailable":""}</p>}
 <div className="flex gap-2"><MarkingPicture path={sources.some(s=>s.path===m.referencePath)?m.referencePath:""}/><dl className="min-w-0 space-y-1 text-xs">{[["Shape",m.shape],["Dimensions",m.dimensions],["Orientation",m.orientation],["Colour",m.colour],["Texture",m.texture],["Notes",m.notes]].filter(x=>x[1]).map(([k,v])=><div key={k} className="break-words"><dt className="inline font-medium">{k}: </dt><dd className="inline">{v}</dd></div>)}</dl></div>
 {!readOnly&&<div className="flex flex-wrap gap-1"><Button type="button" size="sm" variant="outline" onClick={()=>{onChange(toggleMarkingLock(properties,m.id));if(draft?.id===m.id)setDraft(null);}}>{m.locked?<Unlock className="mr-1 h-3 w-3"/>:<Lock className="mr-1 h-3 w-3"/>}{m.locked?"Unlock":"Lock"}</Button><Button type="button" size="sm" variant="ghost" disabled={m.locked} onClick={()=>{setDraft({...m});setError("");}}>Edit</Button><Button type="button" size="sm" variant="ghost" disabled={m.locked} onClick={()=>{if(confirmDelete!==m.id){setConfirmDelete(m.id);return;}onChange(deleteMarking(properties,m.id));setConfirmDelete("");if(draft?.id===m.id)setDraft(null);}}>{confirmDelete===m.id?"Confirm remove":"Remove"}</Button></div>}
 </div>)}
 {!marks.length&&<p className="text-xs text-muted-foreground">No detailed markings recorded.</p>}
 {!readOnly&&!draft&&<Button type="button" variant="outline" size="sm" onClick={()=>{setDraft(emptyMarking(crypto.randomUUID()));setError("");}}><Plus className="mr-1 h-4 w-4"/>Add marking</Button>}
 {draft&&!readOnly&&<div className="rounded border p-3 space-y-3"><div className="grid grid-cols-1 sm:grid-cols-3 gap-2">{([{key:"type",label:"Type",values:MARKING_TYPES},{key:"region",label:"Body region",values:MARKING_REGIONS},{key:"side",label:"Character's side",values:MARKING_SIDES}] as const).map(f=><label key={f.key} className="text-xs font-medium">{f.label}<select className="mt-1 w-full rounded border bg-background p-2" value={draft[f.key]} onChange={e=>update(f.key,e.target.value)}>{[...new Set([...f.values,draft[f.key]])].map(v=><option key={v}>{v}</option>)}</select></label>)}</div>
 <AnatomicalBodyMap key={draft.id} properties={properties} sources={sources} marks={marks} editingId={draft.id} placement={draft.placement} onPlacement={placement=>setDraft(old=>old?{...old,placement}:old)}/>
 <div className="grid sm:grid-cols-2 gap-2">{([{key:"location",label:"Exact location",hint:"Below the left eye"},{key:"shape",label:"Shape",hint:"Crescent"},{key:"dimensions",label:"Dimensions",hint:"3 cm long, 2 mm wide"},{key:"orientation",label:"Orientation",hint:"Diagonal, rising toward ear"},{key:"colour",label:"Colour",hint:"Pale silver"},{key:"texture",label:"Texture / severity",hint:"Slightly raised, healed"}] as const).map(f=><label key={f.key} className="text-xs font-medium">{f.label}<Input className="mt-1" maxLength={240} placeholder={f.hint} value={draft[f.key]} onChange={e=>update(f.key,e.target.value)}/></label>)}</div>
 <details className="rounded border p-2"><summary className="cursor-pointer text-sm font-medium">Life history / active age range</summary><p className="mt-2 text-xs text-muted-foreground">Blank start means earliest age. Blank end means permanent. For healing or a replacement prosthetic, end the old record and create a new one beginning at the same age. Keep both records to preserve history.</p><div className="mt-2 grid grid-cols-2 gap-2"><label className="text-xs">Appears at age<Input type="number" min={0} max={1000000} step="any" value={draft.fromAge??""} onChange={e=>setDraft(old=>old?{...old,fromAge:e.target.value===""?undefined:Number(e.target.value)}:old)} placeholder="e.g. 27"/></label><label className="text-xs">Ends at age<Input type="number" min={0} max={1000000} step="any" value={draft.untilAge??""} onChange={e=>setDraft(old=>old?{...old,untilAge:e.target.value===""?undefined:Number(e.target.value)}:old)} placeholder="Permanent"/></label></div></details>
 <label className="block text-xs">Additional detail<Textarea rows={2} maxLength={1000} value={draft.notes} onChange={e=>update("notes",e.target.value)}/></label>
 <label className="block text-xs">Reference image (optional)<select className="mt-1 w-full rounded border bg-background p-2 text-xs" value={draft.referencePath} onChange={e=>update("referencePath",e.target.value)}><option value="">None</option>{draft.referencePath&&!sources.some(s=>s.path===draft.referencePath)&&<option value={draft.referencePath}>Missing reference</option>}{sources.map(s=><option key={s.path} value={s.path}>{s.label}</option>)}</select></label>
 {error&&<p role="alert" className="text-xs text-destructive">{error}</p>}
 <div className="flex gap-2"><Button type="button" size="sm" onClick={save}>Save marking</Button><Button type="button" variant="ghost" size="sm" onClick={()=>setDraft(null)}>Cancel</Button></div></div>}
 </section>;
}
