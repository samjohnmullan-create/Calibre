import {useRef,useState} from "react";
import {AtlasWorldContext} from "./AtlasWorldContext";
import {Link} from "@tanstack/react-router";
import {useQueryClient} from "@tanstack/react-query";
import {Button} from "@/components/ui/button";
import {Input} from "@/components/ui/input";
import {createRelationship,useRelationships,qk,type LoreEntry,type Property} from "@/lib/ek/api";
import {relLabel} from "@/lib/ek/lore-types";
import {domainEligible,domainOptions,domainPairAllowed,domainLinks,habitatNetwork,parseRelationshipYears,type Domain} from "@/lib/ek/domain-connections";
import {loreFact} from "@/lib/ek/visual-lore";
const fields:Record<string,string[]>={
 religion:["Tenets","Clergy","Holy symbol","Rituals","Sacred days","Afterlife","Heresies"],
 deity:["Domain","Symbol","Aspect","Commandments","Rivals"],
 fauna:["Habitat","Lifespan","Lair & territory","Hunting & feeding","Life cycle","Weaknesses","Signs & tracks","Legends & sightings"],
 flora:["Habitat","Appearance","Uses","Dangers"],
 species:["Classification","Habitat","Lifespan","Population & range","Origins","Abilities"],
 artefact:["Form & materials","Materials","Maker & forging","Powers","Condition","Current whereabouts"],
 instrument:["Instrument family","Timbre & dynamics","Cultural origin","Materials"],
 settlement:["Settlement tier","Population","Defences","Districts","Guilds & trade"],
 landmark:["Site type","Setting","Origin & builders","Condition","Access"],
 civilisation:["Architecture & materials","Education & crafts","Trade & exchange"],
};
export function DomainForge({domain,projectId,entry,properties,entries,readOnly,beforeSave,sharedYear,onSharedYearChange}:{domain:Domain;projectId:string;entry:LoreEntry;properties:Property[];entries:LoreEntry[];readOnly:boolean;beforeSave:()=>Promise<void>;sharedYear?:string;onSharedYearChange?:(v:string)=>void}){
 const [localYear,setLocalYear]=useState(""),[choice,setChoice]=useState(""),[target,setTarget]=useState(""),[query,setQuery]=useState(""),[from,setFrom]=useState(""),[to,setTo]=useState(""),[busy,setBusy]=useState(false),[error,setError]=useState("");
 const year=sharedYear??localYear,setYear=onSharedYearChange??setLocalYear;
 const qc=useQueryClient(),lock=useRef(false),{data:edges=[],isPending,isError,refetch}=useRelationships(projectId);
 const subject={...entry,properties},valid=!year.trim()||(Number.isSafeInteger(Number(year))&&Math.abs(Number(year))<=1000000000),at=year.trim()?Number(year):undefined;
 const records=valid?domainLinks(domain,subject,entries,edges,projectId,at):[];
 const network=valid&&domain==="ecology"?habitatNetwork(subject,entries,edges,projectId,at):null;
 const options=domainOptions(domain,subject.type),selected=options.find(o=>o.key+":"+o.direction===choice);
 const allowed=domainEligible(entries,projectId).filter(e=>e.id!==entry.id&&selected?.types.includes(e.type));
 const facts=(domain==="commerce"?[]:fields[subject.type]??[]).flatMap(label=>{const value=loreFact(properties,label);return value.trim()?[{label,value}]:[];});
 const link=(id:string,name:string)=><Link to="/p/$projectId/lore/$entryId" params={{projectId,entryId:id}} className="text-primary font-medium hover:underline break-words">{name}</Link>;
 async function add(){if(readOnly||lock.current||!selected||!target)return;lock.current=true;setBusy(true);setError("");try{
 const other=allowed.find(e=>e.id===target);if(!other)throw new Error("Choose an available lore entry.");
 const source=selected.direction==="out"?subject:other,dest=selected.direction==="out"?other:subject;
 if(!domainPairAllowed(domain,source,dest,projectId,selected.key))throw new Error("This connection is unavailable.");
 const dates=parseRelationshipYears(from,to);
 await beforeSave();
 if(edges.some(e=>e.source_id===source.id&&e.target_id===dest.id&&e.rel_type===selected.key))throw new Error("Connection already exists. Edit it in Connections.");
 const added=await createRelationship({project_id:projectId,source_id:source.id,target_id:dest.id,rel_type:selected.key,...dates});
 if(!added.length)throw new Error("Connection already exists.");
 await qc.invalidateQueries({queryKey:qk.rels(projectId)});setTarget("");setFrom("");setTo("");
 }catch(e){setError(e instanceof Error?e.message:"Could not save connection.");}finally{lock.current=false;setBusy(false);}}
 return <div className="min-w-0 space-y-4">
 <p className="text-xs text-muted-foreground">{domain==="faith"?"Design pantheons, sacred traditions and mythology through existing lore. A myth is an authored account, not proof that its events occurred.":domain==="artisan"?"Record makers, commissions, ownership, craft origins and architectural traditions. Link existing people, works and places; artwork remains in the original entry gallery.":domain==="commerce"?"Record trading partners, suppliers and road endpoints. A connection does not imply prices, quantities or a particular commodity.":"Record fictional ecological interactions and habitats through existing lore. Links are author-established relationships, not inferred biological or population simulations."} Source facts remain editable in Details; relationships are saved in the shared Connections graph.</p>
 {facts.length>0&&<details className="rounded border p-2"><summary className="cursor-pointer text-xs font-medium">Reference facts from Details</summary><dl className="mt-2 grid gap-2 sm:grid-cols-2">{facts.map(f=><div key={f.label} className="rounded border p-2"><dt className="text-xs font-medium text-muted-foreground">{f.label}</dt><dd className="text-sm whitespace-pre-wrap break-words">{f.value}</dd></div>)}</dl></details>}
 {domain!=="commerce"&&valid&&<AtlasWorldContext projectId={projectId} ids={[entry.id,...records.map(r=>r.other.id)].slice(0,8)} year={at??null} realmId={entry.realm_id} title="Atlas · mapped context"/>}
 {sharedYear===undefined&&<label className="block text-xs">Preview world year<Input type="number" step={1} value={year} onChange={e=>setYear(e.target.value)} placeholder="All recorded years"/></label>}
 {!valid&&<p role="alert" className="text-xs text-destructive">Enter a valid whole-number year.</p>}{isPending&&<p role="status" className="text-xs">Loading relationships…</p>}{isError&&<p role="alert" className="text-xs text-destructive">Relationships unavailable. <button type="button" className="underline" onClick={()=>void refetch()}>Retry</button></p>}
 {records.map(({edge,other,incoming})=><div key={edge.id} className="rounded border p-2 text-sm"><span className="text-muted-foreground">{relLabel(edge.rel_type,incoming)} </span>{link(other.id,other.name)}{(edge.valid_from!=null||edge.valid_to!=null)&&<p className="text-xs text-muted-foreground">{edge.valid_from??"…"}–{edge.valid_to??"…"}</p>}</div>)}
 {valid&&!isPending&&!isError&&!records.length&&<p className="text-sm text-muted-foreground">No recorded connections for this view.</p>}
 {network&&<section className="space-y-2 rounded border p-3"><h3 className="font-medium text-sm">Habitat network</h3><p className="text-xs text-muted-foreground">{network.inhabitants.length} recorded inhabitants · {network.interactions.length} recorded interactions between them</p>{network.interactions.slice(0,60).map(({edge,source,target})=><div key={edge.id} className="rounded border p-2 text-xs">{link(source.id,source.name)} <span className="text-muted-foreground">{relLabel(edge.rel_type,false)}</span> {link(target.id,target.name)}</div>)}{network.interactions.length>60&&<p className="text-xs text-muted-foreground">Showing first 60 interactions. See individual inhabitants for the rest.</p>}</section>}
 {!readOnly&&domainEligible([subject],projectId).length>0&&options.length>0&&<div className="space-y-2 rounded border p-3"><h3 className="font-medium text-sm">Add a canonical connection</h3><label className="block text-xs">Relationship<select className="min-h-11 w-full rounded border bg-background p-2" value={choice} disabled={busy} onChange={e=>{setChoice(e.target.value);setTarget("");setError("");}}><option value="">Choose relationship</option>{options.map(o=><option key={o.key+":"+o.direction} value={o.key+":"+o.direction}>{relLabel(o.key,o.direction==="in")}</option>)}</select></label>{selected&&<><label className="block text-xs">Find existing lore<Input value={query} disabled={busy} onChange={e=>setQuery(e.target.value)} placeholder="Search names"/></label><label className="block text-xs">Linked entry<select className="min-h-11 w-full rounded border bg-background p-2" value={target} disabled={busy} onChange={e=>setTarget(e.target.value)}><option value="">Choose entry</option>{allowed.filter(e=>e.id===target||e.name.toLowerCase().includes(query.toLowerCase())).map(e=><option key={e.id} value={e.id}>{e.name} · {e.type}</option>)}</select></label><div className="grid grid-cols-2 gap-2"><label className="block text-xs">From year<Input type="number" step={1} value={from} disabled={busy} onChange={e=>setFrom(e.target.value)}/></label><label className="block text-xs">To year<Input type="number" step={1} value={to} disabled={busy} onChange={e=>setTo(e.target.value)}/></label></div><Button type="button" disabled={busy||isPending||isError||!target} onClick={()=>void add()}>{busy?"Saving…":"Save connection"}</Button></>}</div>}
 {error&&<p role="alert" className="text-xs text-destructive">{error}</p>}
 </div>;
}
