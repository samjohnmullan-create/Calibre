import {useState} from "react";
import {Link} from "@tanstack/react-router";
import {Button} from "@/components/ui/button";
import {Input} from "@/components/ui/input";
import {useRelationships,type LoreEntry,type Property} from "@/lib/ek/api";
import {relLabel} from "@/lib/ek/lore-types";
import {isSymmetricRelationship} from "@/lib/ek/relationship-editor";
import {domainEligible,domainOptions,domainLinks,habitatNetwork,type Domain} from "@/lib/ek/domain-connections";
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
export function DomainForge({domain,projectId,entry,properties,entries,readOnly,onLink}:{domain:Domain;projectId:string;entry:LoreEntry;properties:Property[];entries:LoreEntry[];readOnly:boolean;onLink:(choiceKey:string,targetTypes?:readonly string[],canonicalOnly?:boolean)=>void}){
 const [year,setYear]=useState("");
 const {data:edges=[],isPending,isError,refetch}=useRelationships(projectId);
 const subject={...entry,properties},valid=!year.trim()||(Number.isSafeInteger(Number(year))&&Math.abs(Number(year))<=1000000000),at=year.trim()?Number(year):undefined;
 const records=valid?domainLinks(domain,subject,entries,edges,projectId,at):[];
 const network=valid&&domain==="ecology"?habitatNetwork(subject,entries,edges,projectId,at):null;
 const options=[...new Map(domainOptions(domain,subject.type).map(o=>[o.key+":"+(isSymmetricRelationship(o.key)?"out":o.direction),o])).entries()];
 const facts=(domain==="commerce"?[]:fields[subject.type]??[]).flatMap(label=>{const value=loreFact(properties,label);return value.trim()?[{label,value}]:[];});
 const link=(id:string,name:string)=><Link to="/p/$projectId/lore/$entryId" params={{projectId,entryId:id}} className="text-primary font-medium hover:underline break-words">{name}</Link>;
 return <div className="min-w-0 space-y-4">
 <p className="text-xs text-muted-foreground">{domain==="faith"?"Design pantheons, sacred traditions and mythology through existing lore. A myth is an authored account, not proof that its events occurred.":domain==="artisan"?"Record makers, commissions, ownership, craft origins and architectural traditions. Link existing people, works and places; artwork remains in the original entry gallery.":domain==="commerce"?"Record trading partners, suppliers and road endpoints. A connection does not imply prices, quantities or a particular commodity.":"Record fictional ecological interactions and habitats through existing lore. Links are author-established relationships, not inferred biological or population simulations."} Source facts remain editable in Details; relationships are saved in the shared Connections graph.</p>
 {facts.length>0&&<dl className="grid gap-2 sm:grid-cols-2">{facts.map(f=><div key={f.label} className="rounded border p-2"><dt className="text-xs font-medium text-muted-foreground">{f.label}</dt><dd className="text-sm whitespace-pre-wrap break-words">{f.value}</dd></div>)}</dl>}
 <label className="block text-xs">Preview world year<Input type="number" step={1} value={year} onChange={e=>setYear(e.target.value)} placeholder="All recorded years"/></label>
 {!valid&&<p role="alert" className="text-xs text-destructive">Enter a valid whole-number year.</p>}{isPending&&<p role="status" className="text-xs">Loading relationships…</p>}{isError&&<p role="alert" className="text-xs text-destructive">Relationships unavailable. <button type="button" className="underline" onClick={()=>void refetch()}>Retry</button></p>}
 {records.map(({edge,other,incoming})=><div key={edge.id} className="rounded border p-2 text-sm"><span className="text-muted-foreground">{relLabel(edge.rel_type,incoming)} </span>{link(other.id,other.name)}{(edge.valid_from!=null||edge.valid_to!=null)&&<p className="text-xs text-muted-foreground">{edge.valid_from??"…"}–{edge.valid_to??"…"}</p>}</div>)}
 {valid&&!isPending&&!isError&&!records.length&&<p className="text-sm text-muted-foreground">No recorded connections for this view.</p>}
 {network&&<section className="space-y-2 rounded border p-3"><h3 className="font-medium text-sm">Habitat network</h3><p className="text-xs text-muted-foreground">{network.inhabitants.length} recorded inhabitants · {network.interactions.length} recorded interactions between them</p>{network.interactions.slice(0,60).map(({edge,source,target})=><div key={edge.id} className="rounded border p-2 text-xs">{link(source.id,source.name)} <span className="text-muted-foreground">{relLabel(edge.rel_type,false)}</span> {link(target.id,target.name)}</div>)}{network.interactions.length>60&&<p className="text-xs text-muted-foreground">Showing first 60 interactions. See individual inhabitants for the rest.</p>}</section>}
 {!readOnly&&domainEligible([subject],projectId).length>0&&options.length>0&&<div className="space-y-2 rounded border p-3"><h3 className="font-medium text-sm">Link existing lore</h3><p className="text-xs text-muted-foreground">These shortcuts open the shared Connections editor with the relevant canonical lore types. Edit existing dates and links there.</p><div className="flex flex-wrap gap-2">{options.map(([key,o])=><Button key={key} type="button" size="sm" variant="outline" disabled={isPending||isError} onClick={()=>onLink(key,o.types,true)}>{relLabel(o.key,o.direction==="in")}</Button>)}</div><a href="#connections" className="text-xs text-primary underline">Manage existing connections</a></div>}
 </div>;
}
