import {physicalGrid} from "./world-geography";
import {planTerrainRoute,type PlanningTravel} from "./geography-planning";
import {localGeography,type DetailPhysical,type LocalGeography} from "./atlas-detail-context";
import type {Pt} from "./geometry";
import type {SpatialRecord} from "./atlas-spatial-context";
export type TerrainEstimate={method:PlanningTravel;km:number;days:number;climbM:number;cellKm:number};
const round=(x:number)=>Math.round(x*100)/100;
export function terrainJourney(physical:DetailPhysical,a:Pt,b:Pt,directKm:number|null):TerrainEstimate[]{
 if(!physical.plan?.landmasses?.length||!physical.elevation||!physical.latitudes||!physical.spanKm||physical.spanKm<=0||directKm===null||directKm<=0)return [];
 const g=physicalGrid({...physical.plan,elevation:physical.elevation,latitudes:physical.latitudes,spanKm:physical.spanKm,lakes:physical.water?.lakes??physical.plan.lakes,rivers:physical.water?.rivers??physical.plan.rivers},physical.aspect,physical.world);
 const cellKm=g.spanKm/g.width;
 // Do not report false precision for endpoints a few coarse grid cells apart.
 if(directKm<cellKm*4)return [];
 return (["foot","horse","caravan"] as const).flatMap(method=>{
  const r=planTerrainRoute(g,a,b,method);
  if(!r||!Number.isFinite(r.days)||r.km<directKm*.8)return [];
  return [{method,km:round(r.km),days:round(r.days),climbM:Math.round(r.climbM),cellKm:round(cellKm)}];
 });
}
export function enrichSpatial(records:SpatialRecord[],physical:ReadonlyMap<string,DetailPhysical>):SpatialRecord[]{
 let budget=4;
 return records.map(r=>{
  const data=r.mapId?physical.get(r.mapId):null;if(!data)return r;
  try{
   if(r.kind==="location")return {...r,geography:localGeography(r.point,data)};
   if(r.routeKm===null&&r.origin&&r.destination&&budget>0){budget--;const terrain=terrainJourney(data,r.origin,r.destination,r.directKm);return terrain.length?{...r,terrain}:r;}
  }catch{/* Missing or invalid physical data never becomes a guessed journey. */}
  return r;
 });
}
