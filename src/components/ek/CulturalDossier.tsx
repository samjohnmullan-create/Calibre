import {useState} from "react";
import {Link} from "@tanstack/react-router";
import {Input} from "@/components/ui/input";
import {useRelationships,type LoreEntry} from "@/lib/ek/api";
import {relLabel,typeDef} from "@/lib/ek/lore-types";
import {culturalDossier} from "@/lib/ek/cultural-dossier";
export function CulturalDossier({projectId,entry,entries}:{projectId:string;entry:LoreEntry;entries:LoreEntry[]}){
 const [year,setYear]=useState(""),{data:rels=[],isPending,isError,refetch}=useRelationships(projectId);
 const valid=!year.trim()||Number.isSafeInteger(Number(year));
 const groups=valid?culturalDossier(entry,entries,rels,projectId,year.trim()?Number(year):undefined):[];
 return <div className="space-y-3 min-w-0"><p className="text-xs text-muted-foreground">Existing canonical connections and mentions, grouped by cultural domain. Edit relationships in Connections. Undated mentions are not evidence of an active historical relationship.</p><label className="block text-xs">World year<Input type="number" step={1} value={year} onChange={e=>setYear(e.target.value)} placeholder="All recorded years"/></label>{!valid&&<p role="alert" className="text-xs text-destructive">Enter a whole-number year.</p>}{isPending&&<p role="status" className="text-xs">Loading connections…</p>}{isError&&<p role="alert" className="text-xs text-destructive">Relationships unavailable. <button type="button" className="underline" onClick={()=>void refetch()}>Retry</button></p>}
 {groups.map(g=><details key={g.label} className="rounded border p-2"><summary className="cursor-pointer text-sm font-medium">{g.label} · {g.items.length}</summary><ul className="mt-2 space-y-2">{g.items.map(r=><li key={r.entry.id} className="rounded border p-2 text-xs break-words"><Link to="/p/$projectId/lore/$entryId" params={{projectId,entryId:r.entry.id}} className="font-medium text-primary hover:underline">{r.entry.name}</Link><p>{typeDef(r.entry.type).label} · {[...new Set(r.relations.map(rel=>relLabel(rel.rel_type,rel.target_id===entry.id)))].join(", ")}{r.mentioned?" · Lore mention":""}</p></li>)}</ul></details>)}
 {valid&&!isPending&&!isError&&!groups.length&&<p className="text-sm text-muted-foreground">No matching canonical connections yet.</p>}</div>;
}
