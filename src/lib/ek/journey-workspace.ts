import type {Pt} from "./geometry";
import {lengthKm} from "./distance";
import {globeDistanceKm} from "./globe-survey";
import type {PlanningTravel} from "./geography-planning";
export type RoutePlanningRequest={points:[Pt,Pt];mode:PlanningTravel;phase:number|null};
export function directMapDistance(a:Pt|undefined,b:Pt|undefined,span:number|null,aspect:number,world:boolean){if(world||!a||!b||!span||span<=0||!Number.isFinite(span)||!Number.isFinite(aspect)||aspect<=0||![...a,...b].every(n=>Number.isFinite(n)&&n>=0&&n<=1))return null;return lengthKm([a,b],span,aspect);}
export const JOURNEY_METHODS=[{id:"direct",label:"Direct distance",description:"Measure between places. Does not account for obstacles."},{id:"roads",label:"Recorded roads",description:"Follow connected mapped routes on this map."},{id:"terrain",label:"Terrain-aware route",description:"Propose a path using accepted elevation and land/water."},{id:"network",label:"Cross-map journey",description:"Connect mapped routes across a calibrated hierarchy."}] as const;

export function journeyDistance(a:Pt|undefined,b:Pt|undefined,span:number|null,aspect:number,world:boolean){
 if(!world)return directMapDistance(a,b,span,aspect,false);
 if(!a||!b||!span||Math.abs(aspect-.5)>1e-6)return null;
 return globeDistanceKm(a,b,[1,1],span);
}
export function uniqueJourneyPlaces(rows:readonly {entry:{id:string;name:string};features:readonly {kind:string;geometry:Pt[]}[]}[]){
 let ambiguous=0;const places:{id:string;name:string;point:Pt}[]=[];
 for(const row of rows){const markers=row.features.filter(f=>f.kind==="marker"&&f.geometry.length===1&&f.geometry[0].every(n=>Number.isFinite(n)&&n>=0&&n<=1));
  if(!markers.length)continue;const p=markers[0].geometry[0];
  if(markers.some(f=>Math.hypot(f.geometry[0][0]-p[0],f.geometry[0][1]-p[1])>1e-8)){ambiguous++;continue;}
  places.push({id:row.entry.id,name:row.entry.name,point:p});
 }
 return {places,ambiguous};
}
