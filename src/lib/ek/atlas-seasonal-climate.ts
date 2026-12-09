import {z} from "zod";
import {bandMoisture,latAt} from "./climate";
import type {PlanningGrid} from "./geography-planning";

/** Twelve equal fractions of a circular orbit, starting at the northward
 * equinox. These are not months in the author's calendar. */
export const SEASON_PHASES=12;
export const DEFAULT_AXIAL_TILT=23.44;
/** Optional authored orbital configuration. Versioned independently of annual climate. */
export const seasonalClimateSettingsSchema=z.object({version:z.literal(1),axialTilt:z.number().min(0).max(45)});
export type SeasonalClimateSettings=z.infer<typeof seasonalClimateSettingsSchema>;
const TAU=Math.PI*2, RAD=Math.PI/180;
const clamp=(x:number,a:number,b:number)=>Math.max(a,Math.min(b,x));
export function solarDeclination(phase:number,tilt:number){
 return Math.asin(Math.sin(tilt*RAD)*Math.sin(TAU*phase/SEASON_PHASES))/RAD;
}
/** Daily mean insolation in units of the solar constant, including polar
 * day and night. Circular orbit and Earth-like atmosphere approximation. */
export function dailyInsolation(latitude:number,declination:number){
 const p=clamp(latitude,-90,90)*RAD,d=clamp(declination,-90,90)*RAD;
 const a=Math.sin(p)*Math.sin(d),b=Math.cos(p)*Math.cos(d);
 const h=Math.abs(b)<1e-12?(a>0?Math.PI:0):Math.acos(clamp(-a/b,-1,1));
 return Math.max(0,(h*a+b*Math.sin(h))/Math.PI);
}
export function seasonalPhaseLabel(phase:number){
 return ({0:"Northward equinox",3:"Northern summer solstice",6:"Southward equinox",9:"Southern summer solstice"} as Record<number,string>)[phase]??`Orbit step ${phase+1} of ${SEASON_PHASES}`;
}
/** Distance to mapped water on the raster, not a navigable distance. A
 * wrapped longitude prevents artificial continental edges at the seam.
 * Lakes also moderate the model; large-scale ocean circulation is not
 * represented. Integer distances are converted to approximate kilometres. */
export function waterDistanceCells(grid:Pick<PlanningGrid,"width"|"height"|"land"|"world">){
 const {width:w,height:h,land,world}=grid,n=w*h;
 if(!Number.isInteger(w)||!Number.isInteger(h)||w<2||h<2||n>65536||land.length!==n)throw Error("Invalid seasonal climate raster.");
 const distance=new Int32Array(n).fill(-1),queue=new Int32Array(n);
 let tail=0;
 for(let i=0;i<n;i++)if(!land[i]){distance[i]=0;queue[tail++]=i;}
 for(let head=0;head<tail;head++){
  const i=queue[head],x=i%w,y=Math.floor(i/w);
  for(const [dx,dy] of [[-1,0],[1,0],[0,-1],[0,1]]){
   let xx=x+dx;const yy=y+dy;
   if(yy<0||yy>=h)continue;
   if(world)xx=(xx+w)%w;
   if(xx<0||xx>=w)continue;
   const next=yy*w+xx;
   if(distance[next]!==-1)continue;
   distance[next]=distance[i]+1;queue[tail++]=next;
  }
 }
 return distance;
}
export type SeasonalField={temperature:Float32Array;precipitation:Float32Array;snowWaterEquivalent:Float32Array};
/** Preview-only climate downscaling. Annual temperature and precipitation
 * remain authoritative; this redistributes them over equal orbital steps.
 * The sum of the twelve precipitation estimates equals annual rainfall,
 * and the mean of twelve temperatures equals the annual mean. Water cells
 * remain zero. No mutation, provider calls or canonical changes. */
export function seasonalClimate(grid:PlanningGrid,phase:number,axialTilt=DEFAULT_AXIAL_TILT,distances?:Int32Array):SeasonalField{
 const {width:w,height:h,land,latitudes,spanKm,world}=grid,n=w*h;
 if(!Number.isInteger(phase)||phase<0||phase>=SEASON_PHASES||!Number.isFinite(axialTilt)||axialTilt<0||axialTilt>45)throw Error("Invalid seasonal preview settings.");
 if(!Number.isInteger(w)||!Number.isInteger(h)||w<2||h<2||n>65536||[land,grid.temperature,grid.rain].some(a=>a.length!==n)||!Number.isFinite(spanKm)||spanKm<=0)throw Error("Invalid seasonal climate raster.");
 const distance=distances??waterDistanceCells(grid);
 if(distance.length!==n)throw Error("Invalid water distance raster.");
 const temperature=new Float32Array(n),precipitation=new Float32Array(n),snowWaterEquivalent=new Float32Array(n);
 for(let y=0;y<h;y++){
  const latitude=latAt(latitudes,(y+.5)/h);
  // Lag thermal response by one step; use a migrating moisture belt.
  const energy=Array.from({length:SEASON_PHASES},(_,m)=>dailyInsolation(latitude,solarDeclination(m-1,axialTilt)));
  const mean=energy.reduce((a,b)=>a+b,0)/SEASON_PHASES;
  const weights=Array.from({length:SEASON_PHASES},(_,m)=>.25+bandMoisture(clamp(latitude-.65*solarDeclination(m,axialTilt),-90,90)));
  const total=weights.reduce((a,b)=>a+b,0);
  const delta=energy[phase]-mean;
  // Longitude cells shrink poleward. The distance metric remains a rough
  // raster proxy, not a physical coastal/ocean model.
  const kmPerCell=spanKm/w*(world?Math.max(.2,Math.cos(latitude*RAD)):1);
  for(let x=0;x<w;x++){
   const i=y*w+x;if(!land[i])continue;
   const km=distance[i]<0?3000:distance[i]*kmPerCell;
   const inland=1-Math.exp(-Math.max(0,km-kmPerCell)/800);
   const annualT=grid.temperature[i],annualP=grid.rain[i];
   if(!Number.isFinite(annualT)||!Number.isFinite(annualP)||annualP<0)throw Error("Invalid annual climate field.");
   const t=annualT+delta*(35+35*inland),p=annualP*weights[phase]/total;
   temperature[i]=t;precipitation[i]=p;
   snowWaterEquivalent[i]=p*clamp((2-t)/4,0,1);
  }
 }
 return {temperature,precipitation,snowWaterEquivalent};
}
