import {automaticContextAllowed,contextEdgeActive} from "./world-context";
import {lengthKm,TRAVEL} from "./distance";
import {explicitNamedRouteStops,hasNamedRouteMetadata,sphericalNamedRouteKm} from "./atlas-route-stops";
import {resourcesOf} from "./economy";
import {economicFacts} from "./commerce-forge";
import type {Property} from "./api";
import type {Pt} from "./geometry";
type Entry={id:string;project_id:string;name:string;type:string;is_secret:boolean;properties:unknown;start_year?:number|null;end_year?:number|null};
type Feature={id:string;project_id:string;map_id:string;lore_entry_id:string|null;kind:string;geometry:Pt[];is_secret?:boolean;valid_from?:number|null;valid_to?:number|null;style?:unknown};
type Edge={project_id:string;source_id:string;target_id:string;rel_type:string;valid_from?:number|null;valid_to?:number|null};
const active=(from:number|null|undefined,to:number|null|undefined,year?:number|null)=>year==null||(from==null||from<=year)&&(to==null||year<=to);
const goodPoint=(p:Pt)=>Array.isArray(p)&&p.length===2&&p.every(v=>Number.isFinite(v)&&v>=0&&v<=1);
export function atlasSurvey<T extends Entry,F extends Feature,E extends Edge>(projectId:string,mapId:string,entries:readonly T[],visibleFeatures:readonly F[],edges:readonly E[],year?:number|null){
 const eligible=new Map(entries.filter(e=>automaticContextAllowed(e,projectId,year)&&active(e.start_year,e.end_year,year)).map(e=>[e.id,e]));
 const mapped=new Map<string,{entry:T;features:F[]}>();
 for(const f of visibleFeatures){if(f.project_id!==projectId||f.map_id!==mapId||f.is_secret||!f.lore_entry_id||!active(f.valid_from,f.valid_to,year)||!f.geometry.length||!f.geometry.every(goodPoint))continue;const entry=eligible.get(f.lore_entry_id);if(!entry)continue;const item=mapped.get(entry.id)??{entry,features:[]};item.features.push(f);mapped.set(entry.id,item);}
 const connections=edges.filter(e=>contextEdgeActive(e,projectId,year)&&mapped.has(e.source_id)&&mapped.has(e.target_id)&&e.source_id!==e.target_id);
 const places=[...mapped.values()].sort((a,b)=>a.entry.name.localeCompare(b.entry.name));
 const trade=connections.filter(e=>["trades_with","supplies"].includes(e.rel_type));
 const ecology=connections.filter(e=>["inhabits","feeds_on","pollinates","disperses_seeds_of","competes_with","symbiotic_with"].includes(e.rel_type));
 const history=places.filter(p=>p.entry.type==="event");
 const markets=places.flatMap(p=>{const facts=economicFacts(p.entry.properties),resources=resourcesOf(Array.isArray(p.entry.properties)?p.entry.properties as Property[]:[]);return facts.length||resources.length?[{...p,facts,resources}]:[];});
 const routeConnections=edges.filter(e=>contextEdgeActive(e,projectId,year)&&e.rel_type==="connects"&&eligible.get(e.source_id)?.type==="road"&&eligible.get(e.target_id)?.type==="settlement");
 return {places,trade,ecology,history,markets,connections,routeConnections};
}
export type RoadLeg={roadId:string;featureId:string;name:string;a:string;b:string;km:number|null;water:boolean};
export function mappedRoadLegs<T extends Entry,F extends Feature,E extends Edge>(survey:ReturnType<typeof atlasSurvey<T,F,E>>,spanKm:number|null,aspect:number,world:boolean){
 const places=new Map(survey.places.map(p=>[p.entry.id,p]));
 const legs:RoadLeg[]=[];let incomplete=0;
 for(const p of survey.places.filter(p=>p.entry.type==="road")){
 const ids=[...new Set(survey.connections.filter(e=>e.source_id===p.entry.id&&e.rel_type==="connects"&&places.get(e.target_id)?.features.some(f=>f.kind==="marker")).map(e=>e.target_id))];
 const lines=p.features.filter(f=>f.kind==="line"&&f.geometry.length>=2);
 if(lines.some(hasNamedRouteMetadata)){
  if(lines.length!==1){incomplete++;continue;}
  const line=lines[0],linked=survey.routeConnections.filter(e=>e.source_id===p.entry.id).map(e=>e.target_id);
  const markers=survey.places.flatMap(x=>x.features.filter(f=>f.kind==="marker"&&f.geometry.length===1).map(f=>({entryId:x.entry.id,point:f.geometry[0]})));
  const stops=explicitNamedRouteStops(line,linked,markers);
  if(!stops){incomplete++;continue;}
  for(let i=1;i<stops.length;i++){
   const a=stops[i-1],b=stops[i],geometry=line.geometry.slice(a.index,b.index+1);
   const km=world?sphericalNamedRouteKm(geometry,spanKm,aspect):spanKm&&spanKm>0&&Number.isFinite(aspect)&&aspect>0?lengthKm(geometry,spanKm,aspect):null;
   legs.push({roadId:p.entry.id,featureId:line.id,name:p.entry.name,a:a.entryId,b:b.entryId,km,water:(line.style as {route?:string}|undefined)?.route==="shipping"});
  }
  continue;
 }
 if(ids.length!==2||lines.length!==1){incomplete++;continue;}
 const f=lines[0]!,style=f.style as {route?:string}|null;
 // Endpoints must actually correspond to the recorded road geometry. Do not infer a connection from nearby markers alone.
 const endpoints=[f.geometry[0]!,f.geometry.at(-1)!];
 const near=(id:string,pt:Pt)=>places.get(id)?.features.some(x=>x.kind==="marker"&&Math.hypot(x.geometry[0]![0]-pt[0],x.geometry[0]![1]-pt[1])<=.015);
 if(!(near(ids[0]!,endpoints[0])&&near(ids[1]!,endpoints[1])||near(ids[1]!,endpoints[0])&&near(ids[0]!,endpoints[1]))){incomplete++;continue;}
 const km=!world&&spanKm!=null&&spanKm>0&&Number.isFinite(aspect)&&aspect>0?lengthKm(f.geometry,spanKm,aspect):null;
 legs.push({roadId:p.entry.id,featureId:f.id,name:p.entry.name,a:ids[0]!,b:ids[1]!,km,water:["shipping","sea","sea_lane"].includes(style?.route??"")});
 }
 return {legs,incomplete};
}
export function recordedJourney(legs:readonly RoadLeg[],start:string,end:string,mode:string){
 const travel=TRAVEL.find(t=>t.id===mode);if(!travel||!start||!end||start===end)return null;
 const eligible=legs.filter(l=>l.water===!!travel.water),distanceMode=eligible.every(l=>l.km!==null&&Number.isFinite(l.km));
 const best=new Map<string,number>([[start,0]]),previous=new Map<string,{from:string;leg:RoadLeg}>(),done=new Set<string>();
 const nodes=new Set([start,end,...eligible.flatMap(l=>[l.a,l.b])]);
 while(done.size<nodes.size){let next:string|undefined,cost=Infinity;for(const n of nodes)if(!done.has(n)&&(best.get(n)??Infinity)<cost){next=n;cost=best.get(n)!;}if(next===undefined||next===end)break;done.add(next);
 for(const leg of eligible){const to=leg.a===next?leg.b:leg.b===next?leg.a:null;if(!to||done.has(to))continue;const value=cost+(distanceMode?leg.km!:1);if(value<(best.get(to)??Infinity)){best.set(to,value);previous.set(to,{from:next,leg});}}}
 if(!previous.has(end))return null;
 const steps:{from:string;to:string;leg:RoadLeg}[]=[];let cursor=end;while(cursor!==start){const prev=previous.get(cursor);if(!prev)return null;steps.unshift({from:prev.from,to:cursor,leg:prev.leg});cursor=prev.from;}
 const km=steps.every(s=>s.leg.km!==null)?steps.reduce((n,s)=>n+s.leg.km!,0):null;return {steps,km,days:km===null?null:km/travel.kmPerDay,criterion:distanceMode?"mapped distance":"fewest recorded legs"};
}
