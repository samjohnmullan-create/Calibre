import {useState} from "react";
import {useQuery} from "@tanstack/react-query";
import {useServerFn} from "@tanstack/react-start";
import {Button} from "@/components/ui/button";
import {useLoreIndex,useRelationships} from "@/lib/ek/api";
import {inspectAtlasLivingGeography} from "@/lib/ek/ai/atlas-living-geography.functions";
import {LivingGeographyView} from "@/components/ek/atlas/LivingGeographyView";
import type {GuidedDraft} from "@/lib/ek/atlas-guided-draft";
export function AtlasLivingGeographyPanel({projectId,revision,draft,disabled}:{projectId:string;revision:number;draft:GuidedDraft;disabled:boolean}){
 const [open,setOpen]=useState(false),inspect=useServerFn(inspectAtlasLivingGeography),lore=useLoreIndex(projectId),relationships=useRelationships(projectId);
 const q=useQuery({queryKey:["atlas-living-geography",projectId,revision,lore.dataUpdatedAt,relationships.dataUpdatedAt],enabled:open&&!disabled,queryFn:async()=>{const r=await inspect({data:{projectId,expected:revision}});if(!r.ok)throw Error(r.error);return {report:r.report,notices:r.notices};},retry:false,refetchOnWindowFocus:true,refetchInterval:open?60000:false});
 return <section className="space-y-2 rounded border p-2 sm:p-3"><h4 className="font-medium text-sm">Habitats, cultures &amp; migration</h4><p className="text-xs text-muted-foreground">Use the accepted geographic identities and live relationships to inspect the species and cultures associated with each place. Adding new relationships does not redraw the map.</p><div className="flex flex-wrap gap-2"><Button type="button" variant="outline" className="min-h-11 flex-1 whitespace-normal" disabled={disabled||q.isFetching} onClick={()=>{if(!open)setOpen(true);else void q.refetch();}}>{open?"Refresh living geography · free":"Inspect living geography · free"}</Button>{open&&<Button variant="ghost" size="sm" onClick={()=>setOpen(false)}>Close</Button>}</div>{open&&q.isFetching&&<p role="status" className="text-xs text-muted-foreground">Reading current lore associations…</p>}{open&&q.isError&&<p role="alert" className="text-xs text-destructive">{q.error instanceof Error?q.error.message:"Could not read living geography."}</p>}{open&&q.data&&!q.isFetching&&!q.isError&&<>{q.data.notices.map(n=><p key={n} className="text-xs text-muted-foreground">{n}</p>)}<LivingGeographyView projectId={projectId} report={q.data.report} coasts={draft.request.approvedCoastlines.rings}/></>}</section>;
}
