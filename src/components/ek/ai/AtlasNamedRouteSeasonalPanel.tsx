import {useMemo,useState} from "react";
import {Button} from "@/components/ui/button";
import {physicalGrid,plannedLandMask} from "@/lib/ek/world-geography";
import {buildSeasonalWaterCycle} from "@/lib/ek/atlas-seasonal-water";
import {DEFAULT_AXIAL_TILT,SEASON_PHASES,seasonalPhaseLabel} from "@/lib/ek/atlas-seasonal-climate";
import {seasonalRouteExposure} from "@/lib/ek/atlas-living-environment";
import type {WorldPlan} from "@/lib/ek/world-plan";
import type {NamedRoute} from "@/lib/ek/atlas-named-routes-schema";
function RouteExposure({plan,routes}:{plan:WorldPlan;routes:NamedRoute[]}){
 const [selected,setSelected]=useState(""),[phase,setPhase]=useState(0);
 const route=routes.find(r=>r.entryId===selected)??routes[0];
 const tilt=plan.seasonalClimate?.axialTilt??DEFAULT_AXIAL_TILT;
 const result=useMemo(()=>{
  if(!plan.landmasses?.length||!plan.spanKm||plan.latitudes.north!==90||plan.latitudes.south!==-90)return null;
  try{
   const grid=physicalGrid(plan,2,true,128),permanent=plannedLandMask({...plan,lakes:[]},grid.width,grid.height);
   return {grid,permanent,cycle:buildSeasonalWaterCycle(grid,permanent,tilt)};
  }catch{return null;}
 },[plan,tilt]);
 const exposure=result&&route?.geometry&&(route.mode==="land"||route.mode==="sea")?seasonalRouteExposure(result.grid,result.permanent,result.cycle.steps[phase],route.geometry,route.mode):null;
 if(!result)return <p className="text-xs text-muted-foreground">Seasonal exposure requires a scaled, pole-to-pole world and consistent accepted physical terrain.</p>;
 return <div className="space-y-2 text-xs">
  <label className="block font-medium">Reviewed route<select className="block min-h-10 w-full rounded border bg-background p-2" value={route?.entryId??""} onChange={e=>setSelected(e.target.value)}>{routes.map(r=><option value={r.entryId} key={r.entryId}>{r.name}</option>)}</select></label>
  <label className="block">{seasonalPhaseLabel(phase)} · orbital step {phase+1}/{SEASON_PHASES}<input aria-label="Orbital season" type="range" min={0} max={SEASON_PHASES-1} step={1} value={phase} onChange={e=>setPhase(Number(e.target.value))} className="block w-full min-h-10"/></label>
  {exposure&&exposure.sampled>0?<div className="rounded border p-2 space-y-1"><p className="font-medium">{route.name} · {exposure.sampled} compatible route cells sampled</p>{route.mode==="land"?<><p>Stored snow at least 100 mm water equivalent: {exposure.snowCells}/{exposure.sampled} cells.</p><p>Potential catchment input at least twice its annual mean: {exposure.highInputCells}/{exposure.sampled} cells.</p><p>Maximum modelled snow storage: {Math.round(exposure.maxSnowWater??0)} mm water equivalent.</p></>:<><p>Potential ocean ice fraction at least 50%: {exposure.iceCells}/{exposure.sampled} cells.</p><p>Maximum modelled ice potential: {Math.round((exposure.maxIcePotential??0)*100)}%.</p></>}{exposure.omitted>0&&<p className="text-muted-foreground">{exposure.omitted} coarse cells did not match the route medium and were omitted, not counted as safe.</p>}</div>:<p>No compatible model cells resolve along this route at world-map scale.</p>}
  <p className="text-muted-foreground">These are model-cell exposure indicators, not measured distances of affected road, passability, bridge condition, river discharge, ice thickness or verified closures. Twelve equal orbital steps are not calendar months; axial tilt is {plan.seasonalClimate?"saved":"assumed"} at {tilt.toFixed(2)}°. Reviewed route geometry and travel estimates are unchanged.</p>
 </div>;
}
export function AtlasNamedRouteSeasonalPanel({plan,routes}:{plan:WorldPlan;routes:NamedRoute[]}){
 const [open,setOpen]=useState(false);
 const eligible=routes.filter(r=>r.geometry&&(r.mode==="land"||r.mode==="sea"));
 if(!eligible.length)return null;
 return <section className="rounded border p-2 space-y-2"><h5 className="text-xs font-medium">Seasonal route conditions</h5><Button type="button" size="sm" variant="outline" className="w-full min-h-10" onClick={()=>setOpen(v=>!v)}>{open?"Close seasonal review":"Inspect seasonal exposure · free"}</Button>{open&&<RouteExposure plan={plan} routes={eligible}/>}</section>;
}
