import {pointInPolygon,type Pt} from "./geometry";
import type {CirculationGrid,CirculationField} from "./atlas-circulation";
import type {PlanningGrid} from "./geography-planning";
import type {WaterCycleStep} from "./atlas-seasonal-water";
export type NamedBasin={entryId:string;name:string;geometry:Pt[]};
/** Summaries are model indices sampled only from mapped marine cells.
 * A basin core is not a complete ocean partition; no current speed,
 * depth or transport quantity is invented. */
export function namedBasinDiagnostics(grid:CirculationGrid,field:CirculationField,basins:readonly NamedBasin[]){
 const {width:w,height:h,land}=grid,n=w*h;
 if(land.length!==n||[field.currentEast,field.currentSouth,field.oceanHeatAnomaly].some(a=>a.length!==n))return [];
 return basins.map(b=>{
  let cells=0,heat=0,weight=0,east=0,west=0,north=0,south=0,flow=0;
  for(let i=0;i<n;i++){
   if(land[i])continue;
   const y=(Math.floor(i/w)+.5)/h,p:Pt=[(i%w+.5)/w,y];
   if(!pointInPolygon(p,b.geometry))continue;
   const latitude=(grid.latitudes.north+(grid.latitudes.south-grid.latitudes.north)*y)*Math.PI/180,area=Math.max(.000001,Math.cos(latitude));
   const x=field.currentEast[i],v=field.currentSouth[i];
   if(![x,v,field.oceanHeatAnomaly[i]].every(Number.isFinite))continue;
   cells++;heat+=field.oceanHeatAnomaly[i]*area;weight+=area;
   east+=Math.max(0,x)*area;west+=Math.max(0,-x)*area;north+=Math.max(0,-v)*area;south+=Math.max(0,v)*area;flow+=(Math.abs(x)+Math.abs(v))*area;
  }
  const directions=[{direction:"East",share:east},{direction:"West",share:west},{direction:"North",share:north},{direction:"South",share:south}].map(d=>({...d,share:flow>1e-9?d.share/flow:0}));
  return {entryId:b.entryId,name:b.name,cells,heatAnomaly:weight>0?heat/weight:null,directions,hasCurrent:flow>1e-9};
 });
}
/** Sample the existing route in model cells without moving it. These
 * are seasonal exposure indicators, not predicted road/ferry closures.
 * Distinct cells, rather than vertex count, keep the sampling stable
 * when the same polyline is stored with additional vertices. */
export function seasonalRouteExposure(grid:PlanningGrid,permanentLand:Uint8Array,step:WaterCycleStep,geometry:Pt[],mode:"land"|"sea"){
 const n=grid.width*grid.height;
 if(permanentLand.length!==n||grid.land.length!==n||[step.seaIce,step.snowpack,step.flowRatio].some(a=>a.length!==n)||geometry.length<2)return null;
 const seen=new Set<number>();
 for(let i=1;i<geometry.length;i++){
  const a=geometry[i-1],b=geometry[i];
  if([...a,...b].some(v=>!Number.isFinite(v)||v<0||v>1)||Math.abs(a[0]-b[0])>.5)return null;
  const steps=Math.max(1,Math.ceil(2*Math.max(Math.abs(a[0]-b[0])*grid.width,Math.abs(a[1]-b[1])*grid.height)));
  for(let j=0;j<=steps;j++){const t=j/steps,x=Math.min(grid.width-1,Math.floor((a[0]+(b[0]-a[0])*t)*grid.width)),y=Math.min(grid.height-1,Math.floor((a[1]+(b[1]-a[1])*t)*grid.height));seen.add(y*grid.width+x);}
 }
 const samples=[...seen].filter(i=>mode==="land"?!!grid.land[i]:!permanentLand[i]);
 const snow=samples.filter(i=>step.snowpack[i]>=100).length,runoff=samples.filter(i=>step.flowRatio[i]>=2).length,ice=samples.filter(i=>step.seaIce[i]>=.5).length;
 return {sampled:samples.length,omitted:seen.size-samples.length,snowCells:mode==="land"?snow:0,highInputCells:mode==="land"?runoff:0,iceCells:mode==="sea"?ice:0,maxSnowWater:mode==="land"&&samples.length?Math.max(...samples.map(i=>step.snowpack[i])):null,maxIcePotential:mode==="sea"&&samples.length?Math.max(...samples.map(i=>step.seaIce[i])):null};
}
