import {useMemo,useState} from "react";
import {useQuery} from "@tanstack/react-query";
import {useServerFn} from "@tanstack/react-start";
import {Button} from "@/components/ui/button";
import {useLoreIndex,useRelationships} from "@/lib/ek/api";
import {reviewNamedAtlasRoutes} from "@/lib/ek/ai/atlas-named-routes.functions";
import type {GuidedDraft} from "@/lib/ek/atlas-guided-draft";
import type {Pt} from "@/lib/ek/geometry";
import {fmtDist,fmtDays} from "@/lib/ek/distance";
import {AtlasNamedRouteSeasonalPanel} from "./AtlasNamedRouteSeasonalPanel";
export type RouteReviewAction={kind:"refresh"}|{kind:"reopen"}|{kind:"approve";allowUnresolved:boolean}|{kind:"defer";entryId:string};
const points=(ring:Pt[])=>ring.map(([x,y])=>x*1000+","+y*500).join(" ");
export function AtlasNamedRoutesPanel({projectId,revision,draft,disabled,onReview}:{projectId:string;revision:number;draft:GuidedDraft;disabled:boolean;onReview:(action:RouteReviewAction)=>void}){
 const inspect=useServerFn(reviewNamedAtlasRoutes),lore=useLoreIndex(projectId),relationships=useRelationships(projectId);
 const query=useQuery({queryKey:["atlas-named-route-status",projectId,revision,lore.dataUpdatedAt,relationships.dataUpdatedAt],enabled:!disabled,queryFn:async()=>{const r=await inspect({data:{projectId,expected:revision,action:{kind:"status"}}});if(!r.ok)throw Error(r.error);return r.status;},retry:false,refetchOnWindowFocus:true,refetchInterval:60000});
 const [search,setSearch]=useState(""),[onlyMissing,setOnlyMissing]=useState(false),[selected,setSelected]=useState("");
 const routes=draft.namedRoutes,status=query.data;
 const freshIds=useMemo(()=>new Set(status?.eligibleIds??[]),[status?.eligibleIds]);
 const items=(routes?.items??[]).filter(i=>freshIds.has(i.entryId)),visible=items.filter(i=>(!onlyMissing||!i.geometry)&&i.name.toLowerCase().includes(search.toLowerCase()));
 const active=items.find(i=>i.entryId===selected),pending=!!status&&(status.added.length+status.changed.length+status.removed>0),ready=!!status&&!query.isError&&!query.isFetching&&!pending;
 const missing=items.filter(i=>!i.geometry).length,placed=items.length-missing;
 const names=new Map(draft.namedSites?.items.map(s=>[s.entryId,s.name])??[]);
 return <section className="space-y-3 rounded border p-2 sm:p-3" aria-label="Named roads and sea routes">
  <h4 className="font-medium text-sm">Named roads &amp; sea routes · {routes?.approved&&!pending?"Reviewed":routes?"Review":"Ready to calculate"}</h4>
  <p className="text-xs text-muted-foreground">Connect the settlements linked to each road by permanent connects relationships. Terrain calculations preserve accepted land, lakes and polar water; mixed-mode, underground and unresolved routes remain separate review items.</p>
  {query.isError?<p role="alert" className="text-xs text-destructive">{query.error instanceof Error?query.error.message:"Could not read current named routes."}</p>:status?<div className="space-y-1 text-xs"><p><b>{status.total}</b> live route records · {placed} proposed lines · {missing} unresolved</p>{pending&&<details className="rounded border p-2"><summary>{status.added.length} new · {status.changed.length} changed · {status.removed} no longer eligible</summary><p>Refresh the route review; compatible routes remain fixed.</p>{[...status.added,...status.changed].map(r=><p key={r.entryId}>{r.name}</p>)}</details>}{status.unassigned>0&&<p>{status.unassigned} project-wide road records need a geographic home.</p>}</div>:<p className="text-xs text-muted-foreground">Reading current route connections…</p>}
  <div className="flex flex-wrap gap-2"><Button type="button" className="min-h-11 whitespace-normal flex-1" disabled={disabled||query.isError||!status||query.isFetching} onClick={()=>onReview({kind:"refresh"})}>{routes?"Refresh named routes · free":"Calculate named routes · free"}</Button><Button type="button" size="sm" variant="outline" disabled={disabled||query.isFetching} onClick={()=>void query.refetch()}>Check changes</Button></div>
  {routes&&<><div className="rounded border overflow-hidden bg-[#dae9f2]"><svg viewBox="0 0 1000 500" preserveAspectRatio="none" className="block w-full aspect-[2/1]" aria-label="Reviewed route candidates">
    {draft.request.approvedCoastlines.rings.map((ring,i)=><polygon key={i} points={points(ring)} fill="#9da97c" stroke="#546044" strokeWidth=".7"/>)}
    {draft.physical?.lakes.map((l,i)=><polygon key={"l"+i} points={points(l.pts)} fill="#86bad8"/>)}
    {items.filter(r=>r.geometry).map(r=><polyline key={r.entryId} points={points(r.geometry!)} fill="none" stroke={r.mode==="sea"?"#256da4":"#a96d30"} strokeWidth={r.entryId===selected?3:1.5} strokeDasharray={r.mode==="sea"?"5 3":undefined} vectorEffect="non-scaling-stroke" opacity={selected&&selected!==r.entryId ? .3 : 1} onClick={()=>setSelected(r.entryId)}><title>{r.name}</title></polyline>)}
    {draft.namedSites?.items.filter(s=>s.point&&s.environment==="surface").map(s=><circle key={s.entryId} cx={s.point![0]*1000} cy={s.point![1]*500} r={active?.stopIds.includes(s.entryId)?4:2} fill={active?.stopIds.includes(s.entryId)?"#fff3c0":"#7c5733"} stroke="#352c23" strokeWidth=".8"/>)}
  </svg></div>
  <div className="flex flex-wrap items-center gap-2"><input aria-label="Find named route" placeholder="Search routes" className="min-w-0 flex-1 rounded border bg-background p-2 text-sm" value={search} onChange={e=>setSearch(e.target.value)}/><label className="text-xs flex items-center gap-1"><input type="checkbox" checked={onlyMissing} onChange={e=>setOnlyMissing(e.target.checked)}/> Unresolved only</label></div>
  <div className="max-h-72 overflow-auto space-y-1">{visible.map(r=><div key={r.entryId} className={"rounded border p-2 text-xs "+(selected===r.entryId?"border-primary":"")}><button type="button" className="block w-full text-left" onClick={()=>setSelected(r.entryId)}><b>{r.name}</b><span className="block text-muted-foreground">{r.geometry?r.mode==="sea"?"Open-water proposal":"Dry-land proposal":"Unresolved"}{r.km!==null&&r.days!==null?" · "+fmtDist(r.km)+" · approx. "+fmtDays(r.days)+" by "+(r.mode==="sea"?"ship":"caravan"):""}</span><span className="block">{r.stopIds.map(id=>names.get(id)??"Unplaced stop").join(r.geometry?" → ":"; ")}</span><span className="block text-muted-foreground">{r.reason}</span></button>{!routes.approved&&ready&&r.geometry&&<Button type="button" size="sm" variant="ghost" disabled={disabled} onClick={()=>onReview({kind:"defer",entryId:r.entryId})}>Defer this route</Button>}</div>)}</div>
  {routes.approved?<Button type="button" variant="outline" disabled={disabled||!ready} onClick={()=>onReview({kind:"reopen"})}>Reopen routes</Button>:<Button type="button" className="min-h-11 w-full whitespace-normal" disabled={disabled||!ready} onClick={()=>{if(!missing||window.confirm("Approve "+placed+" routes and defer "+missing+" unresolved routes? Only reviewed viable lines will import."))onReview({kind:"approve",allowUnresolved:missing>0});}}>Approve {placed} routes {missing?"· defer "+missing:""}</Button>}
  {routes.approved&&ready&&draft.physical&&<AtlasNamedRouteSeasonalPanel plan={draft.physical} routes={items}/>}
  <p className="text-xs text-muted-foreground">Travel estimates use the world's scale and terrain. These are not surveyed bridges, verified navigable channels, seasonal forecasts or an invented historical itinerary. To set an authored stop order, add a Route stop order property containing the linked settlement names separated by semicolons.</p></>}
 </section>;
}
