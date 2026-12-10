import {physicalGrid} from "./world-geography";
import {planTerrainRoute,type PlanningTravel} from "./geography-planning";
import {localGeography,type DetailPhysical} from "./atlas-detail-context";
import {seasonalClimate,SEASON_PHASES} from "./atlas-seasonal-climate";
import type {Pt} from "./geometry";
import type {SpatialRecord} from "./atlas-spatial-context";
export type TerrainEstimate={method:PlanningTravel;km:number;days:number;climbM:number;cellKm:number;phase?:number};
export type SeasonalRouteRequest={fromId:string;toId:string;phase:number};
const round=(x:number)=>Math.round(x*100)/100;
export function terrainJourney(physical:DetailPhysical,a:Pt,b:Pt,directKm:number|null,phase?:number):TerrainEstimate[]{
 if(!physical.plan?.landmasses?.length||!physical.elevation||!physical.latitudes||!physical.spanKm||physical.spanKm<=0||directKm===null||directKm<=0)return [];
 if(phase!==undefined&&(!Number.isInteger(phase)||phase<0||phase>=SEASON_PHASES||!physical.plan.seasonalClimate))return [];
 const g=physicalGrid({...physical.plan,elevation:physical.elevation,latitudes:physical.latitudes,spanKm:physical.spanKm,lakes:physical.water?.lakes??physical.plan.lakes,rivers:physical.water?.rivers??physical.plan.rivers},physical.aspect,physical.world);
 const cellKm=g.spanKm/g.width;
 if(directKm<cellKm*4)return [];
 const seasonal=phase===undefined?null:seasonalClimate(g,phase,physical.plan.seasonalClimate!.axialTilt);
 const grid=seasonal?{...g,temperature:seasonal.temperature,rain:Float32Array.from(seasonal.precipitation,p=>p*SEASON_PHASES)}:g;
 return (["foot","horse","caravan"] as const).flatMap(method=>{
  const r=planTerrainRoute(grid,a,b,method,seasonal?{snowWater:seasonal.snowWaterEquivalent}:undefined);
  if(!r||!Number.isFinite(r.days)||r.km<directKm*.8)return [];
  return [{method,km:round(r.km),days:round(r.days),climbM:Math.round(r.climbM),cellKm:round(cellKm),...(phase!==undefined?{phase}:{})}];
 });
}
export function enrichSpatial(records:SpatialRecord[],physical:ReadonlyMap<string,DetailPhysical>,seasonalRequests:readonly SeasonalRouteRequest[]=[]):SpatialRecord[]{
 let budget=6;
 return records.map(r=>{
  const data=r.mapId?physical.get(r.mapId):null;if(!data)return r;
  try{
   if(r.kind==="location")return {...r,geography:localGeography(r.point,data)};
   if(r.origin&&r.destination&&budget>0){
    const estimates:TerrainEstimate[]=[];
    if(r.routeKm===null){budget--;estimates.push(...terrainJourney(data,r.origin,r.destination,r.directKm));}
    // The seasonal model is a separate terrain proposal; it does not establish road passability.
    const phases=[...new Set(seasonalRequests.filter(q=>(q.fromId===r.fromId&&q.toId===r.toId)||(q.fromId===r.toId&&q.toId===r.fromId)).map(q=>q.phase))].slice(0,2);
    for(const phase of phases){if(budget<=0)break;budget--;estimates.push(...terrainJourney(data,r.origin,r.destination,r.directKm,phase));}
    return estimates.length?{...r,terrain:estimates}:r;
   }
  }catch{/* Missing physical data never becomes guessed travel. */}
  return r;
 });
}
