import type {MapRow,Feature,Layer,LoreEntry} from "./api";
import {bbox,centroid,pointInPolygon,type Pt} from "./geometry";
import {atlasSurvey,mappedRoadLegs,recordedJourney} from "./atlas-survey";
import {mapNetworkFrame,crossMapNetwork,MAX_NETWORK_MAPS} from "./atlas-network";
import {lengthKm,TRAVEL} from "./distance";
import {greatCircleAngle} from "./globe-survey";
import {automaticContextAllowed} from "./world-context";
import {enclosingEntries} from "./placement";
import {featureYearAllowed} from "./atlas-integrity";
export type SpatialEntry=Pick<LoreEntry,"id"|"project_id"|"name"|"type"|"is_secret"|"properties"|"start_year"|"end_year"|"realm_id">;
export type SpatialEdge={project_id:string;source_id:string;target_id:string;rel_type:string;valid_from?:number|null;valid_to?:number|null};
export type SpatialMap=Pick<MapRow,"id"|"name"|"project_id"|"parent_map_id"|"realm_id"|"lore_entry_id"|"scale"|"span_km"|"width"|"height"|"transform"|"calibration_status">;
export type SpatialLayer=Pick<Layer,"id"|"project_id"|"visible"|"category">;
import type {LocalGeography} from "./atlas-detail-context";
import type {TerrainEstimate} from "./atlas-terrain-context";
export type SpatialRecord={kind:"location";mapId?:string;geography?:LocalGeography;shape?:"marker"|"area";validFrom?:number|null;validTo?:number|null;id:string;name:string;map:string;featureId:string;point:Pt;within:string[];calibration:string|null}
 |{kind:"journey";mapId?:string;fromId?:string;toId?:string;origin?:Pt;destination?:Pt;terrain?:TerrainEstimate[];from:string;to:string;map:string;directKm:number|null;routeKm:number|null;routeNames:string[];travelDays:{method:string;days:number;kmPerDay:number}[];basis:string};
const round=(v:number)=>Math.round(v*100)/100;
const validPoint=(p:Pt)=>Array.isArray(p)&&p.length===2&&p.every(n=>Number.isFinite(n)&&n>=0&&n<=1);
const metric=(m:SpatialMap,points:Pt[])=>{
 if(!m.span_km||m.span_km<=0||!Number.isFinite(m.span_km)||!m.width||!m.height||m.width<=0||m.height<=0)return null;
 if(m.scale==="world"){
  if(Math.abs(m.width/m.height-2)>.00001||points.length!==2)return null;
  return greatCircleAngle(points[0]!,points[1]!,[1,1])*m.span_km/(2*Math.PI);
 }
 return lengthKm(points,m.span_km,m.height/m.width);
};
export function spatialContext(input:{projectId:string;maps:readonly SpatialMap[];entries:readonly SpatialEntry[];features:readonly Feature[];layers:readonly SpatialLayer[];edges:readonly SpatialEdge[];seedIds:readonly string[];year:number|null}):SpatialRecord[]{
 const {projectId,year}=input;
 const entries=input.entries.filter(e=>automaticContextAllowed(e,projectId,year)&&(year===null||e.end_year==null||e.end_year>=year));
 const byId=new Map(entries.map(e=>[e.id,e]));
 const maps=input.maps.filter(m=>m.project_id===projectId);
 const byMap=new Map(maps.map(m=>[m.id,m]));
 const allowedMap=(m:SpatialMap)=>{let cursor:SpatialMap|undefined=m;const seen=new Set<string>();while(cursor){if(seen.has(cursor.id)||cursor.lore_entry_id&&!byId.has(cursor.lore_entry_id))return false;seen.add(cursor.id);if(!cursor.parent_map_id)return true;cursor=byMap.get(cursor.parent_map_id);}return false;};
 const usable=maps.filter(allowedMap),usableIds=new Set(usable.map(m=>m.id));
 const layers=new Set(input.layers.filter(l=>l.project_id===projectId&&l.visible&&l.category!=="fog").map(l=>l.id));
 const features=input.features.filter(f=>f.project_id===projectId&&usableIds.has(f.map_id)&&!f.is_secret&&(!f.layer_id||layers.has(f.layer_id))&&featureYearAllowed(f,entries,year,false)&&f.geometry.length>0&&f.geometry.every(validPoint));
 const ids=[...new Set(input.seedIds)].filter(id=>byId.has(id)).slice(0,8),results:SpatialRecord[]=[];
 const locations=new Map<string,{map:SpatialMap;point:Pt;feature:Feature}[]>();
 for(const id of ids){
  const choices=features.filter(f=>f.lore_entry_id===id&&f.kind==="marker").map(f=>({map:byMap.get(f.map_id)!,point:f.geometry[0]!,feature:f}));
  locations.set(id,choices);
 }
 const frames=new Map(usable.map(m=>[m.id,mapNetworkFrame(usable,m.id,projectId)]));
 const networkByRoot=new Map<string,ReturnType<typeof crossMapNetwork>>();
 const mapOrder=[...usable].sort((a,b)=>(a.span_km??Infinity)-(b.span_km??Infinity)||a.id.localeCompare(b.id));
 const sameRoot=(a:SpatialMap,b:SpatialMap)=>!!frames.get(a.id)&&frames.get(a.id)?.root.id===frames.get(b.id)?.root.id;
 const names=(id:string)=>byId.get(id)?.name??"Mapped place";
 const consistent=(choices:{map:SpatialMap;point:Pt}[])=>{
  if(choices.length<2)return true;const a=choices[0]!,frame=frames.get(a.map.id);
  return choices.slice(1).every(b=>{if(a.map.id===b.map.id)return Math.hypot(a.point[0]-b.point[0],a.point[1]-b.point[1])<.00001;
   const bf=frames.get(b.map.id);if(!frame||!bf||!sameRoot(a.map,b.map))return false;
   const p=frame.project(a.point),q=bf.project(b.point);return Math.hypot(p[0]-q[0],p[1]-q[1])<.001;});
 };
 // For ambiguous / duplicated positions, do not choose a travel origin.
 for(let i=0;i<ids.length;i++)for(let j=i+1;j<ids.length;j++){
  const a=ids[i]!,b=ids[j]!,aa=locations.get(a)??[],bb=locations.get(b)??[];
  if(!aa.length||!bb.length||!consistent(aa)||!consistent(bb))continue;
  let selected:{map:SpatialMap;direct:number|null;origin?:Pt;destination?:Pt;legs:ReturnType<typeof mappedRoadLegs>["legs"]}|undefined;
  for(const m of mapOrder){const pa=aa.find(x=>x.map.id===m.id),pb=bb.find(x=>x.map.id===m.id);if(!pa||!pb)continue;
   const survey=atlasSurvey(projectId,m.id,entries,features,input.edges,year);
   const span=m.span_km&&m.span_km>0?m.span_km:null;
   const legs=mappedRoadLegs(survey,span,m.width&&m.height?m.height/m.width:1,m.scale==="world").legs;
   selected={map:m,direct:metric(m,[pa.point,pb.point]),origin:pa.point,destination:pb.point,legs};break;
  }
  if(!selected){
   const pa=aa[0]!,pb=bb[0]!,fa=frames.get(pa.map.id),fb=frames.get(pb.map.id);
   if(!fa||!fb||fa.root.id!==fb.root.id)continue;
   const root=fa.root,rootMaps=usable.filter(m=>frames.get(m.id)?.root.id===root.id);
   if(!networkByRoot.has(root.id)&&rootMaps.length<=MAX_NETWORK_MAPS)networkByRoot.set(root.id,crossMapNetwork({projectId,rootId:root.id,mapIds:rootMaps.map(m=>m.id),maps:usable,entries,features,edges:input.edges,layers:input.layers,year}));
   selected={map:root,direct:metric(root,[fa.project(pa.point),fb.project(pb.point)]),legs:networkByRoot.get(root.id)?.legs??[]};
  }
  const journeys=TRAVEL.filter(t=>t.id!=="courier").map(t=>({method:t,journey:recordedJourney(selected!.legs,a,b,t.id)}));
  const best=journeys.find(v=>v.journey?.km!=null)??journeys.find(v=>v.journey);
  results.push({kind:"journey",mapId:selected.map.id,fromId:a,toId:b,origin:selected.origin,destination:selected.destination,from:names(a),to:names(b),map:selected.map.name,directKm:selected.direct===null?null:round(selected.direct),routeKm:best?.journey?.km==null?null:round(best.journey.km),routeNames:best?.journey?.steps.map(s=>s.leg.name).slice(0,12)??[],travelDays:journeys.filter(v=>v.journey?.days!=null).map(v=>({method:v.method.label,days:round(v.journey!.days!),kmPerDay:v.method.kmPerDay})),basis:best?.journey?"Recorded connected routes; standard pace, no allowance for stops, weather or obstacles. Route distance shown for "+best.method.label+".":"Direct distance only; no verified connected route. Do not treat as journey length or time."});
  if(results.length>=8)break;
 }
 for(const id of ids){const choices=locations.get(id)??[];
  // Area-only lore supplies a representative point, never a travel endpoint.
  const areaChoices=features.filter(f=>f.lore_entry_id===id&&f.kind==="area"&&f.geometry.length>=3).slice(0,2).flatMap(f=>{const b=bbox(f.geometry),c=centroid(f.geometry);let p:Pt|null=pointInPolygon(c,f.geometry)?c:null;for(let y=0;!p&&y<12;y++)for(let x=0;!p&&x<12;x++){const q:Pt=[b.x0+(b.x1-b.x0)*(x+.5)/12,b.y0+(b.y1-b.y0)*(y+.5)/12];if(pointInPolygon(q,f.geometry))p=q;}return p?[{map:byMap.get(f.map_id)!,point:p,feature:f}]:[];});
  for(const choice of (choices.length?choices:areaChoices).slice(0,2)){
  const f=choice.feature,m=choice.map;
  const within=enclosingEntries(choice.point,features.filter(x=>x.map_id===m.id),id).map(names).slice(0,8);
  results.push({kind:"location",mapId:m.id,id,name:names(id),map:m.name,featureId:f.id,point:choice.point,within,calibration:m.calibration_status,shape:f.kind==="area"?"area":"marker",validFrom:f.valid_from,validTo:f.valid_to});
 }}
 return results.slice(0,24);
}
