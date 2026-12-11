import {applyAffine,coverageFromAffine,type Affine,type Pt} from "./geometry";
import {validMapTransform} from "./atlas-integrity";
import {atlasSurvey,recordedJourney,type RoadLeg} from "./atlas-survey";
import {contextEdgeActive,automaticContextAllowed} from "./world-context";
import {lengthKm} from "./distance";
import {routeStops} from "./routes";
import {explicitNamedRouteStops,hasNamedRouteMetadata,sphericalNamedRouteKm} from "./atlas-route-stops";
import type {MapRow,Feature,LoreEntry} from "./api";
type MapData=Pick<MapRow,"id"|"name"|"project_id"|"parent_map_id"|"realm_id"|"lore_entry_id"|"scale"|"span_km"|"width"|"height"|"transform"|"calibration_status">;
type Entry=Pick<LoreEntry,"id"|"project_id"|"name"|"type"|"is_secret"|"properties"|"start_year"|"end_year">;
type Edge={project_id:string;source_id:string;target_id:string;rel_type:string;valid_from?:number|null;valid_to?:number|null};
type Layer={id:string;project_id:string;visible:boolean;category:string};
export const MAX_NETWORK_MAPS=12;
const validPoint=(p:Pt)=>p.every(n=>Number.isFinite(n)&&n>=-0.00001&&n<=1.00001);
export function mapNetworkFrame(maps:readonly MapData[],id:string,projectId:string){
 const byId=new Map(maps.filter(m=>m.project_id===projectId).map(m=>[m.id,m]));
 let cursor=byId.get(id);if(!cursor)return null;
 const chain:Affine[]=[],seen=new Set<string>(),mapIds:string[]=[];
 while(cursor){if(seen.has(cursor.id)||chain.length>20)return null;seen.add(cursor.id);mapIds.push(cursor.id);
  if(!cursor.parent_map_id)return {root:cursor,chain,mapIds,project:(p:Pt)=>chain.reduce((v,tf)=>applyAffine(tf,v),p)};
  const parent=byId.get(cursor.parent_map_id),tf=validMapTransform(cursor.transform);
  if(!parent||!tf||cursor.calibration_status!=="calibrated"||cursor.realm_id&&parent.realm_id&&cursor.realm_id!==parent.realm_id||!coverageFromAffine(tf).every(validPoint))return null;
  chain.push(tf);cursor=parent;
 }return null;
}
export type NetworkLeg=RoadLeg&{mapId:string;mapName:string;segment:number};
export function crossMapNetwork(input:{projectId:string;rootId:string;mapIds:readonly string[];maps:readonly MapData[];entries:readonly Entry[];features:readonly Feature[];edges:readonly Edge[];layers:readonly Layer[];year:number|null}){
 const {projectId,rootId,maps,entries,features,edges,layers,year}=input;
 const eligibleMaps=new Map<string,NonNullable<ReturnType<typeof mapNetworkFrame>>>();
 const eligibleEntries=new Set(entries.filter(e=>automaticContextAllowed(e,projectId,year)&&(year==null||e.end_year==null||e.end_year>=year)).map(e=>e.id));
 const rejected:string[]=[];
 for(const id of [...new Set(input.mapIds)].slice(0,MAX_NETWORK_MAPS)){
  const frame=mapNetworkFrame(maps,id,projectId);if(!frame||frame.root.id!==rootId||frame.mapIds.some(mid=>{const m=maps.find(x=>x.id===mid);return !!m?.lore_entry_id&&!eligibleEntries.has(m.lore_entry_id); })){rejected.push(id);continue;}eligibleMaps.set(id,frame);
 }
 const allowedLayers=new Set(layers.filter(l=>l.project_id===projectId&&l.visible&&l.category!=="fog").map(l=>l.id));
 const available=features.filter(f=>eligibleMaps.has(f.map_id)&&f.project_id===projectId&&!f.is_secret&&(!f.layer_id||allowedLayers.has(f.layer_id)));
 const markers=new Map<string,{mapId:string;point:Pt;tolerance:number}[]>();
 const roads=new Map<string,{legs:NetworkLeg[];order:string[];depth:number}[]>();
 const problems:string[]=[];let incomplete=0;
 for(const [mapId,frame] of eligibleMaps){
  const m=maps.find(m=>m.id===mapId)!;
  const survey=atlasSurvey(projectId,mapId,entries,available,edges,year);
  const localAspect=m.width&&m.height&&m.width>0&&m.height>0?m.height/m.width:1;
  const rootAspect=frame.root.width&&frame.root.height&&frame.root.width>0&&frame.root.height>0?frame.root.height/frame.root.width:null;
  const origin=frame.project([0,0]),opposite=frame.project([1,1]),extent=Math.max(.000001,Math.hypot(opposite[0]-origin[0],opposite[1]-origin[1]));
  for(const p of survey.places)for(const f of p.features.filter(f=>f.kind==="marker")){
   const list=markers.get(p.entry.id)??[];list.push({mapId,point:frame.project(f.geometry[0]!),tolerance:Math.min(.005,extent*.015)});markers.set(p.entry.id,list);
  }
  for(const p of survey.places.filter(p=>p.entry.type==="road")){
   const lines=p.features.filter(f=>f.kind==="line"&&f.geometry.length>=2);
   const ids=[...new Set(edges.filter(e=>e.source_id===p.entry.id&&e.rel_type==="connects"&&contextEdgeActive(e,projectId,year)).map(e=>e.target_id))];
   if(lines.some(hasNamedRouteMetadata)){
    if(lines.length!==1){incomplete++;continue;}
    const line=lines[0],linked=survey.routeConnections.filter(e=>e.source_id===p.entry.id).map(e=>e.target_id);
    const candidates=survey.places.flatMap(x=>x.features.filter(f=>f.kind==="marker"&&f.geometry.length===1).map(f=>({entryId:x.entry.id,point:f.geometry[0]})));
    const stops=explicitNamedRouteStops(line,linked,candidates);
    if(!stops){incomplete++;continue;}
    const order=stops.map(s=>s.entryId),legs:NetworkLeg[]=[];
    for(let i=1;i<stops.length;i++){
     const a=stops[i-1],b=stops[i],geometry=line.geometry.slice(a.index,b.index+1),projected=geometry.map(frame.project);
     const km=m.id===frame.root.id&&m.scale==="world"?sphericalNamedRouteKm(geometry,m.span_km,localAspect):frame.root.scale!=="world"&&rootAspect!==null&&!!frame.root.span_km&&frame.root.span_km>0?lengthKm(projected,frame.root.span_km,rootAspect):m.scale!=="world"&&!!m.span_km&&m.span_km>0&&!!m.width&&!!m.height?lengthKm(geometry,m.span_km,localAspect):null;
     legs.push({roadId:p.entry.id,featureId:line.id,mapId,mapName:m.name,segment:i,name:p.entry.name,a:a.entryId,b:b.entryId,km,water:line.style?.route==="shipping"});
    }
    const list=roads.get(p.entry.id)??[];list.push({legs,order,depth:frame.chain.length});roads.set(p.entry.id,list);continue;
   }
   if(lines.length!==1||ids.length<2||ids.length>80){incomplete++;continue;}
   const line=lines[0]!,candidates=survey.places.filter(x=>ids.includes(x.entry.id)).flatMap(x=>x.features.filter(f=>f.kind==="marker").map(f=>({...f,entryId:x.entry.id})));
   const localStops=routeStops(line.geometry,candidates,localAspect,.012);
   if(localStops.length!==ids.length||new Set(localStops.map(s=>s.f.entryId)).size!==ids.length){incomplete++;continue;}
   const lineLength=lengthKm(line.geometry,1,localAspect),first=localStops[0]!,last=localStops.at(-1)!;
   if(lineLength<=0||first.along>.012||lineLength-last.along>.012||localStops.some((s,i)=>i>0&&s.along-localStops[i-1]!.along<.000001)){incomplete++;continue;}
   const projectedLine=line.geometry.map(frame.project);
   const projectedStops=rootAspect?routeStops(projectedLine,localStops.map(s=>({...s.f,geometry:s.f.geometry.map(frame.project)})),rootAspect,.03):[];
   const rootDistances=new Map(projectedStops.map(s=>[s.f.entryId,s.along]));
   const rootMetric=frame.root.scale!=="world"&&rootAspect!==null&&!!frame.root.span_km&&frame.root.span_km>0&&rootDistances.size===ids.length;
   const localMetric=m.scale!=="world"&&!!m.span_km&&m.span_km>0&&!!m.width&&!!m.height;
   const order=localStops.map(s=>s.f.entryId),legs:NetworkLeg[]=[];
   for(let i=1;i<localStops.length;i++){const a=localStops[i-1]!,b=localStops[i]!;
    const km=rootMetric?Math.abs(rootDistances.get(b.f.entryId)!-rootDistances.get(a.f.entryId)!)*frame.root.span_km!:localMetric?(b.along-a.along)*m.span_km!:null;
    legs.push({roadId:p.entry.id,featureId:line.id,mapId,mapName:m.name,segment:i,name:p.entry.name,a:a.f.entryId,b:b.f.entryId,km,water:["shipping","sea","sea_lane"].includes(line.style?.route??"")});
   }
   const list=roads.get(p.entry.id)??[];list.push({legs,order,depth:frame.chain.length});roads.set(p.entry.id,list);
  }
 }
 const conflicts=new Set<string>();
 for(const [id,points] of markers){const a=points[0];if(a&&points.some(b=>Math.hypot(a.point[0]-b.point[0],a.point[1]-b.point[1])>Math.min(a.tolerance,b.tolerance))){conflicts.add(id);problems.push((entries.find(e=>e.id===id)?.name??"Mapped place")+" has inconsistent positions in the selected map hierarchy.");}}
 const legs:NetworkLeg[]=[];
 for(const [id,variants] of roads){const same=(a:string[],b:string[])=>a.join("|")===b.join("|")||a.join("|")===[...b].reverse().join("|");
  if(variants.some(v=>!same(variants[0]!.order,v.order)||v.legs[0]?.water!==variants[0]!.legs[0]?.water)){problems.push((entries.find(e=>e.id===id)?.name??"Road")+" has conflicting route representations.");continue;}
  const best=[...variants].sort((a,b)=>b.depth-a.depth||a.legs[0]!.mapId.localeCompare(b.legs[0]!.mapId))[0]!;
  legs.push(...best.legs.filter(l=>!conflicts.has(l.a)&&!conflicts.has(l.b)));
 }
 return {legs,problems,rejected,incomplete,maps:eligibleMaps.size};
}
export function crossMapJourney(legs:readonly NetworkLeg[],start:string,end:string,mode:string){const route=recordedJourney(legs,start,end,mode);return route?{...route,steps:route.steps.map(s=>({...s,leg:s.leg as NetworkLeg}))}:null;}
