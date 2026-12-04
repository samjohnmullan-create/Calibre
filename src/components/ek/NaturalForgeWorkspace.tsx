import {NaturalForgeInspector} from "./NaturalForgeInspector";
import {readIngredientProfile,readHarvestParts} from "@/lib/ek/ingredient-profile";
import {preparationSelections} from "@/lib/ek/natural-forge";
import {useState,useRef} from "react";
import {Link} from "@tanstack/react-router";
import {Sprout,FlaskConical,Plus} from "lucide-react";
import {Button} from "@/components/ui/button";
import {Input} from "@/components/ui/input";
import {Textarea} from "@/components/ui/textarea";
import {createEntry,useInvalidateLore,type LoreEntry} from "@/lib/ek/api";
import {naturalForgeEntries,type NaturalForgeMode} from "@/lib/ek/natural-forge-workspace";
import {botanicalFacts,readPreparation,preparationsUsing} from "@/lib/ek/natural-forge";
import {HerbalistFieldGuide} from "./NaturalForge";
import {loreProperties} from "@/lib/ek/visual-lore";
import {EntryArtwork} from "./EntryArtwork";
export function NaturalForgeWorkspace({projectId,mode,entries,canEdit}:{projectId:string;mode:NaturalForgeMode;entries:LoreEntry[];canEdit:boolean}){
 const herbal=mode==="herbalist",title=herbal?"Herbalist":"Alchemist",Icon=herbal?Sprout:FlaskConical;
 const [selected,setSelected]=useState(""),[layout,setLayout]=useState<"cards"|"list">("cards");const dirty=useRef(false);const onDirty=useRef((v:boolean)=>{dirty.current=v;}).current;
 const [query,setQuery]=useState(""),[prepared,setPrepared]=useState(false),[creating,setCreating]=useState(false),[name,setName]=useState(""),[summary,setSummary]=useState(""),[busy,setBusy]=useState(false),[error,setError]=useState(""),[limit,setLimit]=useState(24);
 const invalidate=useInvalidateLore(projectId),lock=useRef(false);
 const rows=naturalForgeEntries(entries,projectId,mode,query,prepared);
 const selectedEntry=naturalForgeEntries(entries,projectId,mode).find(e=>e.id===selected);
 function open(id:string){if(dirty.current&&!window.confirm("Discard unsaved studio edits?"))return;dirty.current=false;setSelected(id);}
 async function create(){if(!canEdit||lock.current||!name.trim()||dirty.current&&!window.confirm("Discard unsaved studio edits?"))return;lock.current=true;setBusy(true);setError("");try{
 const row=await createEntry({project_id:projectId,type:herbal?"flora":"artefact",name:name.trim(),summary:summary.trim()||null,properties:[]});
 invalidate();setSelected(row.id);setCreating(false);setName("");setSummary("");
 }catch(e){setError(e instanceof Error?e.message:"Could not create lore entry.");}finally{lock.current=false;setBusy(false);}}
 return <div className="workspace-page space-y-4 min-w-0">
 <header className="flex flex-wrap items-start justify-between gap-3"><div><p className="eyebrow">Cultural & natural forge</p><h1 className="font-display text-3xl flex gap-2 items-center"><Icon className="size-7 shrink-0 text-primary"/>{title}</h1><p className="mt-2 text-sm text-muted-foreground">{herbal?"Browse and develop your world's botanical field guides, habitats and fictional uses.":"Design fictional preparations using your world's existing lore ingredients, magical effects and limitations."}</p></div>{canEdit&&<Button type="button" onClick={()=>setCreating(v=>!v)}><Plus/>{herbal?"New plant":"New preparation"}</Button>}</header>
 <nav className="flex flex-wrap gap-2" aria-label="Natural Forge tools"><Button asChild variant={herbal?"secondary":"outline"}><Link to="/p/$projectId/lore" params={{projectId}} search={{studio:"herbalist"}}>Herbalist</Link></Button><Button asChild variant={!herbal?"secondary":"outline"}><Link to="/p/$projectId/lore" params={{projectId}} search={{studio:"alchemist"}}>Alchemist</Link></Button><Button asChild variant="ghost"><Link to="/p/$projectId/lore" params={{projectId}} search={{}}>All lore</Link></Button></nav>
 {creating&&canEdit&&<section className="rounded-xl border bg-card p-3 space-y-3"><h2 className="font-medium">{herbal?"Create plant lore":"Create preparation lore"}</h2><p className="text-xs text-muted-foreground">Creates one lore entry, not a separate record. Edit its details and scores here.</p><label className="block text-sm">Name<Input value={name} maxLength={150} disabled={busy} onChange={e=>setName(e.target.value)} placeholder={herbal?"Moonleaf":"Dreamlight elixir"}/></label><label className="block text-sm">Description<Textarea rows={3} maxLength={2000} disabled={busy} value={summary} onChange={e=>setSummary(e.target.value)}/></label><div className="flex gap-2"><Button type="button" disabled={busy||!name.trim()} onClick={()=>void create()}>{busy?"Creating…":herbal?"Create plant":"Create preparation"}</Button><Button type="button" variant="ghost" disabled={busy} onClick={()=>setCreating(false)}>Cancel</Button></div>{error&&<p role="alert" className="text-sm text-destructive">{error}</p>}</section>}
 <label className="block text-xs">Search {herbal?"plants":"preparations and artefacts"}<Input value={query} onChange={e=>{setQuery(e.target.value);setLimit(24);}} placeholder="Search by name or description"/></label>
 {!herbal&&<label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={prepared} onChange={e=>{setPrepared(e.target.checked);setLimit(24);}}/>Only entries with saved preparation profiles</label>}
 <p className="text-xs text-muted-foreground">{rows.length} matching lore entries</p>
 <div className="flex gap-2"><Button size="sm" variant={layout==="cards"?"secondary":"outline"} onClick={()=>setLayout("cards")}>Cards</Button><Button size="sm" variant={layout==="list"?"secondary":"outline"} onClick={()=>setLayout("list")}>List</Button></div>
 <div className={selectedEntry?"grid gap-3 xl:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]":"space-y-3"}>{selectedEntry&&<div className="xl:order-2"><NaturalForgeInspector key={selectedEntry.id} projectId={projectId} entry={selectedEntry} entries={entries} herbal={herbal} canEdit={canEdit} onDirty={onDirty} onClose={()=>open("")}/></div>}
 <div className={layout==="list"?"space-y-2":selectedEntry?"grid gap-3 sm:grid-cols-2 xl:grid-cols-1":"grid gap-3 sm:grid-cols-2 xl:grid-cols-3"}>{rows.slice(0,limit).map(e=>{const prep=readPreparation(e.properties),facts=botanicalFacts(e.properties),profile=readIngredientProfile(e.properties);return <article key={e.id} className="rounded-xl border bg-card p-3 space-y-2 min-w-0"><div className="flex items-start gap-3">{layout==="cards"&&<div className="size-16 shrink-0 overflow-hidden rounded-lg bg-muted [&_img]:size-full [&_img]:object-cover"><EntryArtwork entry={e}/></div>}<div className="min-w-0 flex-1"><h2 className="font-medium break-words">{e.name}</h2><p className="text-xs text-muted-foreground">{herbal?(profile?profile.attributes.length+" scored properties":facts.length+" recorded botanical facts"):prep?prep.kind+" · "+preparationSelections(prep).length+" ingredients":"Not yet designed"}{herbal&&readHarvestParts(e.properties).length>0?" · "+readHarvestParts(e.properties).length+" parts":""}{e.is_secret?" · Secret":""}</p>{e.summary&&<p className="text-xs line-clamp-3 break-words">{e.summary}</p>}</div></div>{profile&&<div className="flex flex-wrap gap-1">{profile.attributes.slice(0,4).map(a=><span className="rounded bg-muted px-2 py-1 text-xs" key={a.label}>{a.label} {a.value}</span>)}</div>}<Button type="button" variant={selected===e.id?"secondary":"outline"} size="sm" className="w-full" onClick={()=>open(e.id)}>{herbal?"Open plant inspector":"Open alchemy workbench"}</Button></article>;})}</div></div>
 {!rows.length&&<div className="rounded border bg-card p-4 text-sm text-muted-foreground">{query?"No matching entries. Try another search.":herbal?"No plants yet. Create a plant to start your botanical catalogue.":"No suitable artefacts yet. Create a preparation to get started."}</div>}{rows.length>limit&&<Button variant="outline" onClick={()=>setLimit(n=>n+24)}>Show more</Button>}
 </div>;
}
