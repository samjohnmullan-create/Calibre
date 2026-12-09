import {latAt} from "./climate";
import {drainageModel,validGrid,type PlanningGrid} from "./geography-planning";
import {seasonalClimate,waterDistanceCells,solarDeclination,dailyInsolation,SEASON_PHASES,DEFAULT_AXIAL_TILT} from "./atlas-seasonal-climate";
import {modelCirculation} from "./atlas-circulation";

const clamp=(v:number,a:number,b:number)=>Math.max(a,Math.min(b,v));
export const SNOW_STORAGE_LIMIT=1500; // mm water equivalent; excess is tracked separately
export const WATER_SPINUP_YEARS=5;
export type WaterCycleStep={
 snowpack:Float32Array;snowmelt:Float32Array;snowExport:Float32Array;
 liquidInput:Float32Array;catchmentInput:Float64Array;flowRatio:Float32Array;
 seaIce:Float32Array;
};
export type SeasonalWaterCycle={steps:WaterCycleStep[];startingSnowpack:Float32Array;meanCatchmentInput:Float64Array;downstream:Int32Array;permanentLand:Uint8Array};

/** Simple bounded snow reservoir. Excess persistent storage is reported
 * separately, not counted as melt or invented runoff. All terms are mm
 * water equivalent per orbital step, not snow depth. */
export function snowWaterStep(previous:number,snowfall:number,precipitation:number,temp:number){
 const total=previous+snowfall,melt=Math.min(total,Math.max(0,temp)*60);
 const remainder=total-melt,storage=Math.min(SNOW_STORAGE_LIMIT,remainder);
 return {storage,melt,exported:Math.max(0,remainder-storage),liquid:Math.max(0,precipitation-snowfall)+melt};
}
function topologicalOrder(grid:PlanningGrid,downstream:Int32Array){
 const n=grid.land.length,degree=new Int32Array(n),order:number[]=[];
 for(let i=0;i<n;i++)if(grid.land[i]&&downstream[i]>=0)degree[downstream[i]]++;
 for(let i=0;i<n;i++)if(grid.land[i]&&degree[i]===0)order.push(i);
 for(let i=0;i<order.length;i++){const d=downstream[order[i]];if(d>=0&&--degree[d]===0)order.push(d);}
 if(order.length!==grid.land.reduce((a,b)=>a+Number(!!b),0))throw Error("Invalid seasonal drainage graph.");
 return order;
}
/** The grid is a full equirectangular world. Correct polar cell areas
 * using spherical strips, with the map span interpreted as circumference. */
export function worldCellAreaKm2(grid:PlanningGrid,y:number){
 const radius=grid.spanKm/(2*Math.PI),north=latAt(grid.latitudes,y/grid.height)*Math.PI/180,south=latAt(grid.latitudes,(y+1)/grid.height)*Math.PI/180;
 return radius*radius*(2*Math.PI/grid.width)*(Math.sin(north)-Math.sin(south));
}
export function accumulateSeasonalInput(grid:PlanningGrid,downstream:Int32Array,order:readonly number[],liquid:Float32Array){
 const n=grid.land.length,out=new Float64Array(n);
 for(const i of order){
  // mm × km² = 1,000 cubic metres. This is potential water input,
  // not stream discharge; no infiltration, travel delay or evaporation.
  out[i]+=liquid[i]*worldCellAreaKm2(grid,Math.floor(i/grid.width))*1000;
  const next=downstream[i];if(next>=0)out[next]+=out[i];
 }
 return out;
}
/** Diagnostic yearly cycle after a finite five-orbit spin-up. The D8
 * topology is calculated once from accepted terrain and water; the
 * authored river paths, land mask, lakes and polar settings never change.
 * Freshwater lakes are excluded from the ocean ice calculation. */
export function buildSeasonalWaterCycle(grid:PlanningGrid,permanentLand:Uint8Array,tilt=DEFAULT_AXIAL_TILT):SeasonalWaterCycle{
 if(!validGrid(grid)||!grid.world||grid.latitudes.north!==90||grid.latitudes.south!==-90||permanentLand.length!==grid.land.length||!Number.isFinite(tilt)||tilt<0||tilt>45)throw Error("Seasonal water cycle needs a valid pole-to-pole world grid.");
 const n=grid.land.length,w=grid.width,h=grid.height;
 if(grid.land.some((v,i)=>v&&!permanentLand[i]))throw Error("Inconsistent permanent coastline.");
 const distance=waterDistanceCells(grid),climates=Array.from({length:SEASON_PHASES},(_,phase)=>seasonalClimate(grid,phase,tilt,distance));
 const drainage=drainageModel(grid,{routeFlats:true}),order=topologicalOrder(grid,drainage.downstream);
 const ocean=modelCirculation({width:w,height:h,land:permanentLand,latitudes:grid.latitudes,world:true});
 const seaTemperatures=Array.from({length:SEASON_PHASES},(_,phase)=>{
  const row=new Float32Array(h);
  for(let y=0;y<h;y++){
   const lat=latAt(grid.latitudes,(y+.5)/h),a=Math.abs(lat)/90;
   const energies=Array.from({length:SEASON_PHASES},(_,m)=>dailyInsolation(lat,solarDeclination(m-2,tilt)));
   const mean=energies.reduce((s,v)=>s+v,0)/SEASON_PHASES;
   row[y]=27-29*a**1.5+22*(energies[phase]-mean);
  }
  return row;
 });
 const storage=new Float64Array(n),ice=new Float64Array(n),steps:WaterCycleStep[]=[];
 let startingSnowpack=new Float32Array(n);
 for(let year=0;year<=WATER_SPINUP_YEARS;year++){
  if(year===WATER_SPINUP_YEARS)startingSnowpack=Float32Array.from(storage);
  for(let phase=0;phase<SEASON_PHASES;phase++){
   const c=climates[phase],record=year===WATER_SPINUP_YEARS;
   const snowmelt=new Float32Array(n),snowExport=new Float32Array(n),liquidInput=new Float32Array(n);
   for(let i=0;i<n;i++){
    if(grid.land[i]){
     const next=snowWaterStep(storage[i],c.snowWaterEquivalent[i],c.precipitation[i],c.temperature[i]);
     storage[i]=next.storage;
     if(record){snowmelt[i]=next.melt;snowExport[i]=next.exported;liquidInput[i]=next.liquid;}
    }else if(!permanentLand[i]){
     // Temperature proxy with thermal lag and annual heat transport
     // tendency. Relax toward a local potential ice fraction, not a
     // prediction of actual ice thickness, drift or navigable water.
     const seaT=seaTemperatures[phase][Math.floor(i/w)]+ocean.oceanHeatAnomaly[i];
     const target=clamp((-1.8-seaT)/4,0,1);
     ice[i]+= (target-ice[i])*(target>ice[i]?.45:.60);
    }
   }
   if(record)steps.push({snowpack:Float32Array.from(storage),snowmelt,snowExport,liquidInput,catchmentInput:accumulateSeasonalInput(grid,drainage.downstream,order,liquidInput),flowRatio:new Float32Array(n),seaIce:Float32Array.from(ice)});
  }
 }
 const meanCatchmentInput=new Float64Array(n);
 for(const step of steps)for(let i=0;i<n;i++)meanCatchmentInput[i]+=step.catchmentInput[i]/SEASON_PHASES;
 for(const step of steps)for(let i=0;i<n;i++)if(meanCatchmentInput[i]>0)step.flowRatio[i]=step.catchmentInput[i]/meanCatchmentInput[i];
 return {steps,startingSnowpack,meanCatchmentInput,downstream:drainage.downstream,permanentLand:Uint8Array.from(permanentLand)};
}
