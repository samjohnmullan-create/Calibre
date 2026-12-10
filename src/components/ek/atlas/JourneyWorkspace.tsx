import {useMemo,useState,type ReactNode} from "react";
import {useQuery} from "@tanstack/react-query";
import {Button} from "@/components/ui/button";
import {journeyDistance,type RoutePlanningRequest} from "@/lib/ek/journey-workspace";
import {fmtDist,fmtDays,TRAVEL} from "@/lib/ek/distance";
import {loadDetailPhysical} from "@/lib/ek/atlas-detail-files";
import {terrainJourney} from "@/lib/ek/atlas-terrain-context";
import {seasonalPhaseLabel,SEASON_PHASES} from "@/lib/ek/atlas-seasonal-climate";
import type {MapRow} from "@/lib/ek/api";
import type {Pt} from "@/lib/ek/geometry";
export function JourneyWorkspace({map,places,spanKm,aspect,start,end,mode,onStart,onEnd,onMode,roads,onTerrain,onGlobe,network,ambiguous=0}:{map:MapRow;places:{id:string;name:string;point:Pt}[];spanKm:number|null;aspect:number;start:string;end:string;mode:string;onStart:(v:string)=>void;onEnd:(v:string)=>void;onMode:(v:string)=>void;roads:ReactNode;onTerrain?:(request?:RoutePlanningRequest)=>void;onGlobe?:()=>void;network?:ReactNode;ambiguous?:number}){
 const [terrainOpen,setTerrainOpen]=useState(false),[phase,setPhase]=useState<number|null>(null);
 const a=places.find(p=>p.id===start),b=places.find(p=>p.id===end),valid=!!a&&!!b&&a.id!==b.id;
 const distance=journeyDistance(a?.point,b?.point,spanKm,aspect,map.scale==="world");
 const q=useQuery({queryKey:["journey-physical",map.project_id,map.id,map.image_path,spanKm],queryFn:()=>loadDetailPhysical(map,spanKm),enabled:terrainOpen&&valid&&!!onTerrain,retry:1,staleTime:0});
 const estimate=useMemo(()=>{if(!terrainOpen||!valid||!q.data||!a||!b)return null;try{return terrainJourney(q.data,a.point,b.point,distance,phase??undefined).find(r=>r.method===mode)??null;}catch{return null;}},[terrainOpen,valid,q.data,a,b,distance,mode,phase]);
 const request:RoutePlanningRequest|undefined=valid&&a&&b&&["foot","horse","caravan","ship"].includes(mode)?{points:[a.point,b.point],mode:mode as RoutePlanningRequest["mode"],phase}:undefined;
 return <section className="space-y-3" aria-label="Journey planner">
 <p className="text-xs text-muted-foreground">Choose your journey once. Compare direct distance, recorded connections and a separate terrain proposal.</p>
 <div className="grid gap-2 sm:grid-cols-2">{[{label:"From",v:start,set:onStart},{label:"To",v:end,set:onEnd}].map(f=><label key={f.label} className="block text-xs">{f.label}<select className="mt-1 min-h-11 w-full rounded border bg-background p-2" value={f.v} onChange={e=>f.set(e.target.value)}><option value="">Choose mapped place</option>{places.map(p=><option key={p.id} value={p.id}>{p.name}</option>)}</select></label>)}</div>
 {ambiguous>0&&<p className="text-xs text-muted-foreground">{ambiguous} places have different mapped positions in this view. Choose a specific era or review those placements before using them as endpoints.</p>}
 <label className="block text-xs">Travel method<select className="mt-1 min-h-11 w-full rounded border bg-background p-2" value={mode} onChange={e=>onMode(e.target.value)}>{TRAVEL.map(t=><option value={t.id} key={t.id}>{t.label}</option>)}</select></label>
 <section className="rounded-lg border p-3 space-y-1"><h3 className="font-medium text-sm">Direct distance</h3>{valid?<p className="font-medium">{distance===null?"Distance unavailable":fmtDist(distance)}</p>:<p className="text-xs text-muted-foreground">Choose two different mapped places.</p>}<p className="text-xs text-muted-foreground">{map.scale==="world"?"Shortest spherical distance on a registered 2:1 map.":"Straight-line distance on this map."} Not a traversable route or arrival estimate.</p>{onGlobe&&<Button variant="ghost" size="sm" onClick={onGlobe}>Measure arbitrary points on globe</Button>}</section>
 <section className="rounded-lg border p-3 space-y-2"><h3 className="font-medium text-sm">Recorded routes</h3>{roads}</section>
 {onTerrain&&<section className="rounded-lg border p-3 space-y-2"><h3 className="font-medium text-sm">Terrain proposal</h3><p className="text-xs text-muted-foreground">Uses accepted land, elevation and modelled climate. Seasonal alternatives do not prove a recorded road is passable.</p>{!terrainOpen?<Button size="sm" variant="outline" disabled={!valid} onClick={()=>setTerrainOpen(true)}>Compare modelled travel</Button>:!valid?<p className="text-xs text-muted-foreground">Choose two different mapped places to compare terrain.</p>:q.isPending?<p className="text-xs">Reading physical geography…</p>:q.isError?<Button size="sm" variant="outline" onClick={()=>void q.refetch()}>Retry physical data</Button>:<>
 <label className="block text-xs">Orbital season<select className="min-h-11 w-full rounded border bg-background p-2" value={phase??""} onChange={e=>setPhase(e.target.value===""?null:Number(e.target.value))}><option value="">Annual baseline</option>{q.data?.plan?.seasonalClimate&&Array.from({length:SEASON_PHASES},(_,i)=><option key={i} value={i}>{seasonalPhaseLabel(i)}</option>)}</select></label>
 {!q.data?.plan?.seasonalClimate&&<p className="text-xs text-muted-foreground">No saved orbital settings; only annual estimates are available.</p>}
 {estimate?<div className="rounded border p-2 text-xs"><p className="font-medium">{fmtDist(estimate.km)} · {fmtDays(estimate.days)}</p><p>{Math.round(estimate.climbM)} m estimated ascent · model cells ~{estimate.cellKm} km</p></div>:<p className="text-xs text-muted-foreground">No reliable terrain estimate for these endpoints, scale, season or travel mode. Try a more detailed map or the route editor.</p>}
 </>}<Button variant="outline" size="sm" onClick={()=>onTerrain(request)}>{request?"Inspect / draw this route on map":"Open route editor"}</Button></section>}
 {network&&<details className="rounded border p-3"><summary className="cursor-pointer text-sm font-medium">Advanced cross-map network</summary><div className="mt-2">{network}</div></details>}
 </section>;
}
