import {PageLoadError,PageNotFound} from "@/components/ek/PageLoading";
import {loreIndexQuery,relationshipsQuery,useLoreIndex,useRelationships,useMyRole} from "@/lib/ek/api";
import {createFileRoute,Link} from "@tanstack/react-router";
import {useEffect,useMemo,useState} from "react";
import {REL_TYPES,relLabel} from "@/lib/ek/lore-types";
import {cn} from "@/lib/utils";
import {RelationshipWeb} from "@/components/ek/graph/RelationshipWeb";
import {FamilyTree} from "@/components/ek/graph/FamilyTree";
import {activeIn,FAMILY_RELS} from "@/lib/ek/graph";
import {useProjectChronology} from "@/lib/ek/use-project-chronology";
import {referenceClock,periodAvailable,projectRelationshipDates} from "@/lib/ek/chronology-context";
import {calendarForRealm,parseYear} from "@/lib/ek/chronology";
import {formatYear,parseCalendarYear} from "@/lib/ek/calendar";
import {ExplorerDateLinks} from "@/components/ek/ExplorerDateLinks";
import {Input} from "@/components/ui/input";
import {Button} from "@/components/ui/button";
import {Network} from "lucide-react";
import {EmptyPrimer} from "@/components/ek/EmptyPrimer";
export const Route=createFileRoute("/_authenticated/p/$projectId/relationships")({
 loader:({context,params})=>{void context.queryClient.prefetchQuery(relationshipsQuery(params.projectId));void context.queryClient.prefetchQuery(loreIndexQuery(params.projectId));},
 errorComponent:PageLoadError,notFoundComponent:PageNotFound,staticData:{sitemap:false},
 validateSearch:(s:Record<string,unknown>):{realm?:string;year?:number;focus?:string}=>({realm:typeof s.realm==="string"?s.realm:undefined,year:typeof s.year==="number"||typeof s.year==="string"?parseYear(String(s.year))??undefined:undefined,focus:typeof s.focus==="string"?s.focus:undefined}),
 head:()=>({meta:[{title:"Relationships — Forge & Ink"},{name:"description",content:"Explore alliances, families, claims and connections in your world."}]}),component:Relationships
});
const political=new Set(["allied_with","enemy_of","claims","controls","member_of","serves","sworn_to","rules","vassal_of","rival_of","owns","leads","governs"]);
const geography=new Set(["located_within","borders","connects","capital_of","located_in","part_of"]);
const sel="min-h-11 w-full min-w-0 rounded-md border bg-background px-2 text-sm";
function Relationships(){
 const {projectId}=Route.useParams(),search=Route.useSearch();
 const {data:rels=[],isSuccess:relsReady,isError:relsError}=useRelationships(projectId),{data:lore=[],isError:loreError}=useLoreIndex(projectId),{data:role}=useMyRole(projectId);
 const chronology=useProjectChronology(projectId),realms=chronology.data?.realms??[],anchors=chronology.data?.anchors??[];
 const realmIds=realms.map(r=>r.id),realmNames=Object.fromEntries(realms.map(r=>[r.id,r.name]));
 const visible=useMemo(()=>lore.filter(e=>e.project_id===projectId&&(!e.is_secret||role==="owner"||role==="editor")),[lore,role,projectId]);
 const [type,setType]=useState(""),[view,setView]=useState<"web"|"family"|"list">("web"),[preset,setPreset]=useState("all"),[world,setWorld]=useState(""),[realm,setRealm]=useState(search.realm??""),[yearText,setYearText]=useState(search.year===undefined?"":String(search.year)),[applied,setApplied]=useState<{realm:string;year:number|null}>({realm:search.realm??"",year:search.year??null}),[error,setError]=useState(""),[limit,setLimit]=useState(80);
 useEffect(()=>{setRealm(search.realm??"");setYearText(search.year===undefined?"":String(search.year));setApplied({realm:search.realm??"",year:search.year??null});setError("");},[search.realm,search.year,search.focus]);
 const effective=realm||realmIds[0]||"",dateCal=calendarForRealm(chronology.data?.calendars??[],effective||null);
 const dateRealm=applied.realm||realmIds[0]||"",clock=referenceClock(realmIds,anchors,applied.year,dateRealm||null);
 const dateReady=applied.year===null||!!chronology.data&&(realmIds.length<=1||!!clock.realmId)&&(!applied.realm||realmIds.includes(applied.realm));
 const activeLore=visible.filter(e=>applied.year===null||dateReady&&periodAvailable(e,clock));
 const activeIds=new Set(activeLore.map(e=>e.id));
 const allowed=rels.filter(r=>activeIds.has(r.source_id)&&activeIds.has(r.target_id));
 const projected=applied.year===null?allowed:dateReady?projectRelationshipDates(allowed,visible,clock).filter(r=>activeIn(r,applied.year)):[];
 const activeEdgeIds=new Set(projected.map(r=>r.id)),byId=new Map(visible.map(e=>[e.id,e]));
 const scope=allowed.filter(r=>activeEdgeIds.has(r.id)&&(!world||byId.get(r.source_id)?.realm_id===world||byId.get(r.target_id)?.realm_id===world));
 const used=REL_TYPES.filter(r=>scope.some(x=>x.rel_type===r.key));
 const list=scope.filter(r=>(!type||r.rel_type===type)&&(preset==="all"||preset==="family"&&FAMILY_RELS.has(r.rel_type)||preset==="political"&&political.has(r.rel_type)||preset==="geography"&&geography.has(r.rel_type)));
 const name=(id:string)=>byId.get(id)?.name??"Unavailable";
 function apply(){const y=yearText.trim()?parseCalendarYear(yearText,dateCal):null;if(yearText.trim()&&y===null){setError("Enter a valid whole local year.");return;}if(y!==null&&(!chronology.data||realmIds.length>1&&!effective||effective&&!realmIds.includes(effective))){setError("Choose an available reference calendar.");return;}setApplied({realm:effective,year:y});setError("");setLimit(80);}
 return <div className="mx-auto max-w-6xl min-w-0 px-3 py-6 sm:px-5 md:px-10">
  <p className="eyebrow">Connections</p><h1 className="mt-1 text-3xl font-semibold">Relationships</h1><p className="mt-1 text-sm text-muted-foreground">Explore a focused network, expand world clusters, or browse families and recorded links.</p>
  <div className="mt-4 flex flex-wrap gap-1.5" role="tablist">{([["web","Explorer"],["family","Family tree"],["list","List"]] as const).map(([k,l])=><Button key={k} type="button" role="tab" aria-selected={view===k} size="sm" variant={view===k?"default":"outline"} onClick={()=>{setView(k);setLimit(80);}}>{l}</Button>)}</div>
  <details className="mt-3 rounded-lg border p-3" open={search.year!==undefined?true:undefined}><summary className="cursor-pointer text-sm font-medium">Filters &amp; historical date{applied.year!==null?" · "+formatYear(applied.year,calendarForRealm(chronology.data?.calendars??[],dateRealm||null)):""}</summary>
   <div className="mt-3 grid gap-2 sm:grid-cols-2">
    <label className="text-xs">World connections<select className={sel} value={world} onChange={e=>{setWorld(e.target.value);setType("");setLimit(80);}}><option value="">All worlds</option>{realms.map(r=><option key={r.id} value={r.id}>{r.name}</option>)}</select></label>
    <label className="text-xs">Relationship category<select className={sel} value={preset} onChange={e=>{setPreset(e.target.value);setType("");setLimit(80);}}><option value="all">All connections</option><option value="family">Family</option><option value="political">Political / ownership</option><option value="geography">Geographical</option></select></label>
    <label className="text-xs">Link type<select className={sel} value={type} onChange={e=>{setType(e.target.value);setLimit(80);}}><option value="">All link types</option>{used.map(r=><option key={r.key} value={r.key}>{r.label}</option>)}</select></label>
    <label className="text-xs">Reference calendar<select className={sel} value={effective} disabled={!chronology.data} onChange={e=>setRealm(e.target.value)}>{!realms.length&&<option value="">Project years</option>}{effective&&!realmIds.includes(effective)&&<option value={effective}>Unavailable calendar</option>}{realms.map(r=><option key={r.id} value={r.id}>{r.name}</option>)}</select></label>
    <label className="text-xs">As of local year<Input className="h-11" value={yearText} onChange={e=>setYearText(e.target.value)} placeholder={dateCal?.year_format==="gregorian"?"2026 AD":"All time"}/></label>
    <div className="flex items-end gap-2"><Button type="button" size="sm" onClick={apply}>Apply date</Button><Button type="button" size="sm" variant="ghost" onClick={()=>{setYearText("");setApplied({realm:effective,year:null});setError("");}}>All time</Button></div>
   </div>{error&&<p role="alert" className="mt-2 text-xs text-destructive">{error}</p>}
   <p className="mt-2 text-xs text-muted-foreground">Dated relationships use their source entry’s calendar. Historical views omit entries outside their active period and dated records that cannot be aligned.</p>
  </details>
  {applied.year!==null&&dateReady&&<div className="mt-3 space-y-2 rounded-lg border bg-card p-3"><p className="text-sm font-medium">{realms.find(r=>r.id===dateRealm)?.name??"Project"} · {formatYear(applied.year,calendarForRealm(chronology.data?.calendars??[],dateRealm||null))}</p><ExplorerDateLinks projectId={projectId} realmId={clock.realmId} year={applied.year} lore={visible} realms={realms} anchors={anchors} from="relationships" focus={search.focus}/></div>}
  {!dateReady&&<p role="alert" className="mt-3 text-sm text-destructive">The historical reference calendar is not available. Choose another calendar or use All time.</p>}
  {(relsError||loreError)&&<p className="mt-3 text-sm text-destructive">Some relationship or lore data could not be loaded.</p>}
  <p className="mt-3 text-xs text-muted-foreground">{list.length} connections in this view</p>
  {relsReady&&!rels.length?<EmptyPrimer icon={Network} chapter="relationships" title="Connect your world" intro="Every alliance, rivalry, family tie and rule between your entries appears here." points={["Link lore in the Relationships panel.","Use dates to define when a relationship applies.","Explore focused networks or family trees."]}><Button asChild><Link to="/p/$projectId/lore" params={{projectId}}>Choose an entry</Link></Button></EmptyPrimer>:<>
   {view==="web"&&dateReady&&<div className="mt-3"><RelationshipWeb projectId={projectId} lore={activeLore} edges={list} realmNames={realmNames} initialFocus={search.focus}/></div>}
   {view==="family"&&dateReady&&<div className="mt-3"><FamilyTree projectId={projectId} lore={activeLore} edges={list}/></div>}
   {view==="list"&&<><ul className="mt-3 divide-y rounded-xl border bg-card">{!list.length&&<li className="p-4 text-sm text-muted-foreground">No matching relationships.</li>}{list.slice(0,limit).map(r=>{const cal=calendarForRealm(chronology.data?.calendars??[],byId.get(r.source_id)?.realm_id??null);return <li key={r.id} className="flex flex-wrap items-baseline gap-x-2 px-3 py-3 text-sm"><Link to="/p/$projectId/lore/$entryId" params={{projectId,entryId:r.source_id}} className="font-medium hover:text-primary">{name(r.source_id)}</Link><span className="text-muted-foreground">{relLabel(r.rel_type,false)}</span><Link to="/p/$projectId/lore/$entryId" params={{projectId,entryId:r.target_id}} className="font-medium hover:text-primary">{name(r.target_id)}</Link>{(r.valid_from!==null||r.valid_to!==null)&&<span className="text-xs text-muted-foreground">({r.valid_from===null?"…":formatYear(r.valid_from,cal)}–{r.valid_to===null?"…":formatYear(r.valid_to,cal)})</span>}</li>})}</ul>{list.length>limit&&<Button className="mt-2" size="sm" variant="outline" onClick={()=>setLimit(n=>n+80)}>Show more links</Button>}</>}
  </>}
 </div>;
}
