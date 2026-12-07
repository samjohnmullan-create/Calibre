import {groupArtworkScope,speciesArtworkSources} from "@/lib/ek/species-group-artwork";
import type { ReferenceSheetLaunch } from "@/lib/ek/spark-activity";
import {useState} from "react";
import {useSignedUrl,type Property} from "@/lib/ek/api";
import {useLoreGallery} from "@/lib/ek/lore-gallery";
import {artworkSources} from "@/lib/ek/artwork-reference";
import {readRaces,raceLabel} from "@/lib/ek/species-races";
import {readSpeciesVisuals,setSpeciesVisuals,VISUAL_CATEGORIES,type SpeciesVisual} from "@/lib/ek/species-visual-library";
import {Button} from "@/components/ui/button";
import {Input} from "@/components/ui/input";
import {Textarea} from "@/components/ui/textarea";
import {ReferenceSheetStudio} from "@/components/ek/ReferenceSheetStudio";
import {isReferenceSheetLabel} from "@/lib/ek/reference-sheet";
function Thumb({path,label,onClick,active=false}:{path:string;label:string;onClick:()=>void;active?:boolean}){
 const {data:url}=useSignedUrl(path);
 return <button type="button" aria-pressed={active} onClick={onClick} className={"w-24 shrink-0 rounded border p-1 text-xs "+(active?"border-primary":"")}><div className="aspect-[3/4] overflow-hidden rounded bg-muted">{url&&<img src={url} alt={label} loading="lazy" className="h-full w-full object-contain"/>}</div><span className="block truncate">{label}</span></button>;
}
export function SpeciesVisualLibrary({sheetLaunch,projectId,entryId,name,coverPath,properties,onChange,readOnly=false,onBeforeGenerate}:{sheetLaunch?:ReferenceSheetLaunch;projectId:string;entryId:string;name:string;coverPath:string|null;properties:Property[];onChange:(p:Property[])=>void;readOnly?:boolean;onBeforeGenerate:()=>Promise<void>}){
 const gallery=useLoreGallery(projectId,entryId);
 const sources=artworkSources({cover_path:coverPath,properties},gallery.data??[]);
 const approved=readSpeciesVisuals(properties),races=readRaces(properties);
 const approvedPaths=approved.filter(v=>!v.raceId&&!v.sex&&!v.lifeStage).map(v=>v.path);
 const sheetSources=speciesArtworkSources(sources,properties).filter(s=>!isReferenceSheetLabel(s.label)&&!s.path.split("/").at(-1)?.startsWith("reference-sheet-"));
 const [draft,setDraft]=useState<SpeciesVisual|null>(null);
 const [visible,setVisible]=useState(12);
 function choose(path:string){setDraft(approved.find(v=>v.path===path)??{path,category:"General appearance",raceId:groupArtworkScope(path)??"",sex:"",lifeStage:"",notes:""});}
 function save(){if(!draft||!sources.some(s=>s.path===draft.path)||readOnly||groupArtworkScope(draft.path)!==undefined&&groupArtworkScope(draft.path)!==draft.raceId)return;onChange(setSpeciesVisuals(properties,[...approved.filter(v=>v.path!==draft.path),draft]));setDraft(null);}
 return <section className="rounded-xl border bg-card p-4 space-y-3" aria-label="Species visual library">
 <h2 className="font-display text-2xl">Species visual library</h2>
 <p className="text-xs text-muted-foreground">Approve existing species artwork as biological reference material. Only matching references may be attached automatically; individual identity references take priority. Upload or generate artwork in the existing gallery first.</p>
 {!readOnly&&<ReferenceSheetStudio launch={sheetLaunch} projectId={projectId} entryId={entryId} name={name} properties={properties} sources={sheetSources} onBeforeGenerate={onBeforeGenerate} subject="species" approvedPaths={approvedPaths}/>}
 {gallery.isError&&<p role="alert" className="text-xs text-destructive">Gallery could not be loaded.</p>}
 <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">{approved.map(v=><div key={v.path} className="rounded border p-2 space-y-1"><Thumb path={v.path} label={v.category} onClick={()=>choose(v.path)} active={draft?.path===v.path}/><p className="text-xs break-words">{[races.find(r=>r.id===v.raceId)?.name,v.sex,v.lifeStage].filter(Boolean).join(" · ")||"General"}</p>{v.notes&&<p className="text-xs text-muted-foreground break-words">{v.notes}</p>}{!readOnly&&<Button type="button" size="sm" variant="ghost" onClick={()=>{onChange(setSpeciesVisuals(properties,approved.filter(x=>x.path!==v.path)));if(draft?.path===v.path)setDraft(null);}}>Unapprove</Button>}</div>)}</div>
 {!approved.length&&<p className="text-xs text-muted-foreground">No approved references yet.</p>}
 {!readOnly&&<details><summary className="cursor-pointer text-sm font-medium">Approve artwork from gallery</summary><div className="mt-2 flex gap-2 overflow-x-auto">{sources.filter(s=>!approved.some(v=>v.path===s.path)).slice(0,visible).map(s=><Thumb key={s.path} path={s.path} label={s.label} onClick={()=>choose(s.path)} active={draft?.path===s.path}/>)}</div>{sources.filter(s=>!approved.some(v=>v.path===s.path)).length>visible&&<Button type="button" variant="ghost" size="sm" onClick={()=>setVisible(n=>n+12)}>Show more</Button>}</details>}
 {draft&&!readOnly&&<div className="space-y-2 rounded border p-3"><label className="block text-xs font-medium">Reference category<select className="mt-1 w-full rounded border bg-background p-2" value={draft.category} onChange={e=>setDraft({...draft,category:e.target.value as SpeciesVisual["category"]})}>{VISUAL_CATEGORIES.map(c=><option key={c}>{c}</option>)}</select></label>
 <label className="block text-xs font-medium">{raceLabel(properties)}<select className="mt-1 w-full rounded border bg-background p-2" value={draft.raceId} disabled={groupArtworkScope(draft.path)!==undefined} onChange={e=>setDraft({...draft,raceId:e.target.value})}><option value="">Any</option>{races.map(r=><option key={r.id} value={r.id}>{r.name}</option>)}</select></label>
 <label className="block text-xs">Biological sex (optional, exact lore value)<Input value={draft.sex} onChange={e=>setDraft({...draft,sex:e.target.value})} placeholder="Any"/></label>
 <label className="block text-xs">Life stage (optional, exact lore value)<Input value={draft.lifeStage} onChange={e=>setDraft({...draft,lifeStage:e.target.value})} placeholder="Any"/></label>
 <label className="block text-xs">Relevant anatomy / colour notes<Textarea rows={2} maxLength={300} value={draft.notes} onChange={e=>setDraft({...draft,notes:e.target.value})}/></label>
 <div className="flex gap-2"><Button type="button" size="sm" disabled={!sources.some(s=>s.path===draft.path)} onClick={save}>Approve reference</Button><Button type="button" variant="ghost" size="sm" onClick={()=>setDraft(null)}>Cancel</Button></div></div>}
 </section>;
}
