import {useState} from "react";
import {useQuery} from "@tanstack/react-query";
import {useServerFn} from "@tanstack/react-start";
import {Link} from "@tanstack/react-router";
import {Button} from "@/components/ui/button";
import {useLoreIndex,useRelationships} from "@/lib/ek/api";
import {inspectAtlasPhysicalConsistency} from "@/lib/ek/ai/atlas-physical-consistency.functions";
import type {GeographyCheck} from "@/lib/ek/atlas-physical-consistency";
export function AtlasPhysicalConsistencyPanel({projectId,revision,disabled}:{projectId:string;revision:number;disabled:boolean}){
 const [open,setOpen]=useState(false),[issuesOnly,setIssuesOnly]=useState(true);
 const inspect=useServerFn(inspectAtlasPhysicalConsistency),lore=useLoreIndex(projectId),links=useRelationships(projectId);
 const q=useQuery({queryKey:["atlas-physical-consistency",projectId,revision,lore.dataUpdatedAt,links.dataUpdatedAt],enabled:open&&!disabled,queryFn:async()=>{const r=await inspect({data:{projectId,expected:revision}});if(!r.ok)throw Error(r.error);return r.report;},retry:false,refetchOnWindowFocus:true});
 const report=q.data;
 const checks=(label:string,rows:GeographyCheck[])=>{
  const visible=rows.filter(r=>!issuesOnly||r.status!=="compatible");
  return <details className="rounded border p-2 text-xs" open={visible.length>0||undefined}><summary className="cursor-pointer font-medium">{label} · {rows.filter(r=>r.status==="compatible").length}/{rows.length} compatible</summary><div className="mt-2 max-h-64 overflow-y-auto space-y-2">{visible.map(r=><article key={r.entryId} className="rounded border p-2"><Link to="/p/$projectId/lore/$entryId" params={{projectId,entryId:r.entryId}} className="font-medium underline">{r.name}</Link><span className="ml-2 text-muted-foreground">{r.status==="compatible"?"Compatible evidence":r.status==="review"?"Review":"Unplaced"}</span><p className="mt-1 text-muted-foreground">{r.detail}</p></article>)}{!visible.length&&<p>No matching review items.</p>}</div></details>;
 };
 return <section className="space-y-2 rounded border p-2 sm:p-3"><h4 className="font-medium text-sm">Geography inspector · relief &amp; water</h4><p className="text-xs text-muted-foreground">Compare current named lore with accepted physical layers. Find missing mountain belts, incompatible river sources, lake connections and unverified outlets. Results are map-scale evidence, not surveyed topography.</p><Button type="button" variant="outline" className="min-h-11 w-full whitespace-normal" disabled={disabled||q.isFetching} onClick={()=>{if(!open)setOpen(true);else void q.refetch();}}>{open?"Recheck physical geography · free":"Inspect physical geography · free"}</Button>
 {open&&q.isFetching&&<p className="text-xs" role="status">Checking saved geography against live lore…</p>}
 {open&&q.isError&&<p className="text-xs text-destructive" role="alert">{q.error instanceof Error?q.error.message:"Could not inspect physical geography."}</p>}
 {open&&report&&!q.isError&&<div className="space-y-2 text-xs"><p><b>{report.compatible}</b> compatible · {report.review} need review · {report.unplaced} unplaced</p>{report.waterNotice&&<p role="status" className="text-muted-foreground">{report.waterNotice}</p>}{(report.missingContinents.length>0||report.missingAreas.length>0)&&<details className="rounded border p-2"><summary>{report.missingContinents.length} unmatched continents · {report.missingAreas.length} missing named areas</summary><div className="max-h-40 overflow-auto">{[...report.missingContinents,...report.missingAreas].map(e=><Link key={e.entryId} className="block py-1 underline" to="/p/$projectId/lore/$entryId" params={{projectId,entryId:e.entryId}}>{e.name}</Link>)}</div></details>}
 <label className="flex items-center gap-2"><input type="checkbox" checked={issuesOnly} onChange={e=>setIssuesOnly(e.target.checked)}/> Show review items only</label>
 {checks("Named mountains & other landforms",report.relief)}{checks("Directed river connections",report.drainage)}
 <details className="rounded border p-2"><summary>How to describe new geography</summary><p className="mt-1 text-muted-foreground">For a landform use Terrain form (mountain range, volcanic range, highlands, hills, plateau, icefield, coastal cliffs or valleys). River properties Hydrology source, Hydrology via, Hydrology mouth area and Hydrology outlet accept a lore ID, unique Atlas ID or exact unique name in this world. Via lake references can be ordered with semicolons. Connections use a small world-map tolerance and do not prove navigability or precise flow. No geography is changed by this inspection.</p></details></div>}
 </section>;
}
