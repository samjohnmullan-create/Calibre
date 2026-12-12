import {formatYear,type YearFormat} from "@/lib/ek/calendar";
import {useState,useMemo} from "react";
import {uniqueJourneyPlaces,type RoutePlanningRequest} from "@/lib/ek/journey-workspace";
import type {SurveyTab} from "@/lib/ek/atlas-tasks";
import type {ReactNode} from "react";
import {JourneyWorkspace} from "./JourneyWorkspace";
import {LivingGeographyView} from "./LivingGeographyView";
import {buildLivingGeography,mappedLivingAnchors} from "@/lib/ek/atlas-living-geography";
import {publicCanonical,resolveGeographicRealms} from "@/lib/ek/geographic-realm";
import {Link} from "@tanstack/react-router";
import {Button} from "@/components/ui/button";
import {Input} from "@/components/ui/input";
import {atlasSurvey,mappedRoadLegs,recordedJourney} from "@/lib/ek/atlas-survey";
import {fmtDist,fmtDays,TRAVEL} from "@/lib/ek/distance";
import {relLabel} from "@/lib/ek/lore-types";
import type {LoreEntry,Feature,MapRow} from "@/lib/ek/api";
type Edge={project_id:string;source_id:string;target_id:string;rel_type:string;valid_from?:number|null;valid_to?:number|null};
export function AtlasSurvey({projectId,map,entries,features,relationships,year,calendar,sourceDateLabels,spanKm,aspect,onFocus,initialTab="places",onTerrain,onGlobe,networkPlanner,livingRealmId}:{projectId:string;map:MapRow;entries:LoreEntry[];features:Feature[];relationships:Edge[];year:number|null;calendar?:YearFormat|null;sourceDateLabels?:Record<string,string>;spanKm:number|null;aspect:number;onFocus:(featureId:string)=>void;initialTab?:SurveyTab;onTerrain?:(request?:RoutePlanningRequest)=>void;onGlobe?:()=>void;networkPlanner?:ReactNode;livingRealmId?:string|null}){
 const [tab,setTab]=useState<SurveyTab>(initialTab),[query,setQuery]=useState(""),[start,setStart]=useState(""),[end,setEnd]=useState(""),[mode,setMode]=useState("foot"),[limit,setLimit]=useState(30);
 const survey=useMemo(()=>atlasSurvey(projectId,map.id,entries,features,relationships,year),[projectId,map.id,entries,features,relationships,year]);
 const network=useMemo(()=>mappedRoadLegs(survey,spanKm,aspect,map.scale==="world"),[survey,spanKm,aspect,map.scale]);
 const endpoints=useMemo(()=>uniqueJourneyPlaces(survey.places),[survey.places]),uniqueIds=new Set(endpoints.places.map(p=>p.id));
 const living=useMemo(()=>{
  if(tab!=="ecology"||map.scale!=="world"||!map.lore_entry_id)return null;
  const scoped=entries.filter(e=>e.project_id===projectId),fs=features.filter(f=>f.project_id===projectId&&f.map_id===map.id&&!f.is_secret),world=scoped.find(e=>e.id===map.lore_entry_id&&e.type==="world");
  const realm=livingRealmId??map.realm_id??world?.realm_id??null,links=relationships.filter(e=>e.project_id===projectId),resolved=resolveGeographicRealms(scoped,links);
  const coasts=fs.filter(f=>f.kind==="area"&&scoped.some(e=>e.id===f.lore_entry_id&&e.type==="continent"&&publicCanonical(e)&&resolved.get(e.id)?.realmId===realm&&resolved.get(e.id)?.ancestors.has(map.lore_entry_id!))).map(f=>f.geometry);
  return {report:buildLivingGeography(scoped,links,mappedLivingAnchors(scoped,fs),map.lore_entry_id,realm,year),coasts};
 },[tab,map.id,map.scale,map.lore_entry_id,map.realm_id,livingRealmId,entries,features,relationships,projectId,year]);
 const names=new Map(survey.places.map(p=>[p.entry.id,p.entry.name])),route=recordedJourney(network.legs.filter(l=>uniqueIds.has(l.a)&&uniqueIds.has(l.b)),start,end,mode);

 const matches=(v:string)=>v.toLowerCase().includes(query.trim().toLowerCase());
 const loreLink=(id:string)=><Link to="/p/$projectId/lore/$entryId" params={{projectId,entryId:id}} className="text-primary hover:underline break-words">{names.get(id)??"Unavailable"}</Link>;
 const relations=tab==="trade"?survey.trade:tab==="ecology"?survey.ecology:[];
 const places=tab==="history"?survey.history:survey.places;
 return <div className="space-y-3 min-w-0"><p className="text-xs text-muted-foreground">Current map · {year==null?"All recorded years":formatYear(year,calendar)}. Uses visible, non-secret canonical map features only. Hidden layers and fog may limit the survey. No AI calls or inferred trade agreements.</p>
 <div className="flex flex-wrap gap-1">{(["places","trade","ecology","history","journey"] as const).map(t=><Button key={t} size="sm" variant={t===tab?"secondary":"outline"} onClick={()=>{setTab(t);setLimit(30);setQuery("");}}>{t==="journey"?"Journey planner":t[0]!.toUpperCase()+t.slice(1)}</Button>)}</div>
 {tab!=="journey"&&<Input aria-label="Search visible map survey" value={query} onChange={e=>{setQuery(e.target.value);setLimit(30);}} placeholder="Search mapped names…"/>}
 {(tab==="places"||tab==="history")&&<>{places.filter(p=>matches(p.entry.name)).slice(0,limit).map(p=><article key={p.entry.id} className="rounded border p-2 text-sm space-y-1"><p>{loreLink(p.entry.id)}</p><p className="text-xs text-muted-foreground">{p.entry.type} · {p.features.length} mapped features{p.entry.start_year!=null?" · "+(year===null?(sourceDateLabels?.[p.entry.id]??"Local coordinate "+p.entry.start_year):formatYear(p.entry.start_year,calendar)):""}</p><Button size="sm" variant="outline" onClick={()=>onFocus(p.features[0]!.id)}>Show on map</Button></article>)}{!places.filter(p=>matches(p.entry.name)).length&&<p className="text-xs text-muted-foreground">No matching mapped records in this view.</p>}{places.filter(p=>matches(p.entry.name)).length>limit&&<Button size="sm" variant="outline" onClick={()=>setLimit(n=>n+30)}>Show more</Button>}</>}
 {tab==="ecology"&&living&&<LivingGeographyView projectId={projectId} report={living.report} coasts={living.coasts} year={year} calendar={calendar} onFocus={onFocus}/>}
 {(tab==="trade"||tab==="ecology")&&<><p className="text-xs font-medium">{relations.length} recorded connections between visible mapped entries</p>{relations.filter(e=>matches((names.get(e.source_id)??"")+" "+(names.get(e.target_id)??""))).slice(0,limit).map((e,i)=><p key={i} className="rounded border p-2 text-sm break-words">{loreLink(e.source_id)} <span className="text-muted-foreground">{relLabel(e.rel_type,false)}</span> {loreLink(e.target_id)}</p>)}{relations.length>limit&&<Button size="sm" variant="outline" onClick={()=>setLimit(n=>n+30)}>Show more connections</Button>}{tab==="trade"&&<><h3 className="font-medium text-sm">Recorded markets & resources</h3>{survey.markets.filter(p=>matches(p.entry.name)).slice(0,limit).map(p=><article key={p.entry.id} className="rounded border p-2 text-xs space-y-1"><p className="text-sm">{loreLink(p.entry.id)}</p>{p.facts.filter(f=>["Exports","Imports","Natural resources","Economy","Trade monopoly"].includes(f.label)).map(f=><p className="break-words" key={f.label}>{f.label}: {f.value}</p>)}<Button size="sm" variant="ghost" onClick={()=>onFocus(p.features[0]!.id)}>Show on map</Button></article>)}</>}</>}
 {tab==="journey"&&<JourneyWorkspace map={map} places={endpoints.places} ambiguous={endpoints.ambiguous} spanKm={spanKm} aspect={aspect} start={start} end={end} mode={mode} onStart={setStart} onEnd={setEnd} onMode={setMode} onTerrain={onTerrain} onGlobe={onGlobe} network={networkPlanner} roads={<div className="space-y-2"><p className="text-xs text-muted-foreground">Only explicitly connected roads with matching geometry. {network.incomplete} incomplete road records.{year===null?" All recorded periods; choose an era for historical consistency.":""}</p>{route?<><p className="text-sm font-medium">{route.steps.length} legs · {route.km===null?"Distance unavailable":fmtDist(route.km)+" · approx. "+fmtDays(route.days!)}</p><p className="text-xs text-muted-foreground">Optimised by {route.criterion}. Standard pace excludes rests, weather, terrain penalties and road closures. World-scale route lengths require more detailed calibration.</p><details><summary className="cursor-pointer text-xs font-medium">Route steps</summary><div className="mt-2 space-y-1">{route.steps.map((s,i)=><article key={i} className="rounded border p-2 text-sm"><p>{i+1}. {loreLink(s.from)} — {loreLink(s.to)}</p><p className="text-xs text-muted-foreground">{s.leg.name}{s.leg.km!==null?" · "+fmtDist(s.leg.km):""}</p><Button size="sm" variant="ghost" onClick={()=>onFocus(s.leg.featureId)}>Show road</Button></article>)}</div></details></>:<p className="text-xs text-muted-foreground">{start&&end?"No complete recorded path for these endpoints and method.":"Choose the journey endpoints."}</p>}</div>}/>}

 </div>;
}
