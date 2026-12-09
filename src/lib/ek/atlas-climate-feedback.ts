import {latAt,simulate,type Climate,type Latitudes} from "./climate";
import {diagnosticWind,modelCirculation,pressureBelt} from "./atlas-circulation";
import {dailyInsolation,solarDeclination,DEFAULT_AXIAL_TILT,SEASON_PHASES,type SeasonalClimateSettings} from "./atlas-seasonal-climate";

export const CIRCULATION_CLIMATE_MODEL="circulation-v1" as const;
export type ClimateFeedbackModel=typeof CIRCULATION_CLIMATE_MODEL;
const clamp=(v:number,a:number,b:number)=>Math.max(a,Math.min(b,v));
export const FEEDBACK_WIDTH=96,FEEDBACK_HEIGHT=48;
export type ClimateFeedbackField={width:number;height:number;temperatureOffset:Float32Array;rainMultiplier:Float32Array};

/** A small, reproducible correction layer for the existing Earth-like annual
 * model. Uses a fixed-resolution permanent land mask (freshwater lakes
 * excluded from ocean fetch). Coefficients are bounded design heuristics,
 * not fitted atmospheric physics. Ocean heat is from the circulation
 * diagnostic and mean pressure/insolation are sampled over a circular orbit.
 * A user wind override changes inland advection but not ocean gyres. */
export function buildClimateFeedback(permanentLand:Uint8Array,latitudes:Latitudes,spanKm:number,axialTilt=DEFAULT_AXIAL_TILT):ClimateFeedbackField{
 const w=FEEDBACK_WIDTH,h=FEEDBACK_HEIGHT,n=w*h;
 if(permanentLand.length!==n||latitudes.north!==90||latitudes.south!==-90||!Number.isFinite(spanKm)||spanKm<=0||!Number.isFinite(axialTilt)||axialTilt<0||axialTilt>45)throw Error("Invalid planetary climate feedback inputs.");
 const field=modelCirculation({width:w,height:h,land:permanentLand,latitudes,world:true});
 const temperatureOffset=new Float32Array(n),rainMultiplier=new Float32Array(n);
 const orbital=Array.from({length:SEASON_PHASES},(_,m)=>solarDeclination(m,axialTilt));
 const reference=Array.from({length:SEASON_PHASES},(_,m)=>solarDeclination(m,DEFAULT_AXIAL_TILT));
 for(let y=0;y<h;y++){
  const lat=latAt(latitudes,(y+.5)/h);
  const solar=orbital.reduce((s,d)=>s+dailyInsolation(lat,d),0)/SEASON_PHASES;
  const earth=reference.reduce((s,d)=>s+dailyInsolation(lat,d),0)/SEASON_PHASES;
  const pressure=orbital.reduce((s,d)=>s+pressureBelt(lat,d),0)/SEASON_PHASES;
  const wind=diagnosticWind(lat,0,latitudes.wind);
  // Walk upwind toward the first ocean cell. A warm/cold ocean affects
  // coastal climate; influence decays with fetch distance. No lake source.
  const zonal=Math.max(.15,Math.cos(lat*Math.PI/180))*spanKm/w,meridional=spanKm/(2*h);
  const speed=Math.hypot(wind.east,wind.south);
  const dx=speed>1e-6?wind.east/speed:0,dy=speed>1e-6?wind.south/speed:0;
  for(let x=0;x<w;x++){
   const i=y*w+x;
   let ocean=permanentLand[i]?0:field.oceanHeatAnomaly[i];
   if(permanentLand[i]&&speed>1e-6){
    for(let step=1;step<=Math.min(48,w-1);step++){
     const yy=Math.round(y-dy*step);
     if(yy<0||yy>=h)break;
     const km=Math.hypot(dx*zonal,dy*meridional)*step;
     if(km>4000)break;
     const xx=((Math.round(x-dx*step)%w)+w)%w,j=yy*w+xx;
     if(!permanentLand[j]){ocean=field.oceanHeatAnomaly[j]*Math.exp(-km/1200);break;}
    }
   }
   temperatureOffset[i]=clamp(60*(solar-earth)+1.5*ocean,-5,5);
   rainMultiplier[i]=clamp(1-.25*pressure+.12*ocean,.65,1.35);
  }
 }
 return {width:w,height:h,temperatureOffset,rainMultiplier};
}
/** Periodic bilinear interpolation at cell centres. Same source field is
 * used at every target raster size; no seam or nearest-cell striping. */
export function sampleClimateFeedback(f:ClimateFeedbackField,x:number,y:number){
 const px=x*f.width-.5,py=clamp(y*f.height-.5,0,f.height-1);
 const x0=Math.floor(px),y0=Math.floor(py),u=px-x0,v=py-y0;
 const wrap=(a:number)=>((a%f.width)+f.width)%f.width;
 const a=y0*f.width+wrap(x0),b=y0*f.width+wrap(x0+1),c=Math.min(f.height-1,y0+1)*f.width+wrap(x0),d=Math.min(f.height-1,y0+1)*f.width+wrap(x0+1);
 const value=(grid:Float32Array)=>(grid[a]*(1-u)+grid[b]*u)*(1-v)+(grid[c]*(1-u)+grid[d]*u)*v;
 return {temperatureOffset:value(f.temperatureOffset),rainMultiplier:value(f.rainMultiplier)};
}
export function applyClimateFeedback(base:Climate,mask:Uint8Array,w:number,h:number,field:ClimateFeedbackField):Climate{
 if(!Number.isInteger(w)||!Number.isInteger(h)||w<1||h<1||mask.length!==w*h||base.temp.length!==mask.length||base.rain.length!==mask.length)throw Error("Invalid climate target grid.");
 const temp=Float32Array.from(base.temp),rain=Float32Array.from(base.rain);
 for(let i=0;i<mask.length;i++){
  if(!mask[i])continue;
  const correction=sampleClimateFeedback(field,(i%w+.5)/w,(Math.floor(i/w)+.5)/h);
  temp[i]+=correction.temperatureOffset;
  rain[i]=clamp(rain[i]*correction.rainMultiplier,0,8100);
 }
 return {temp,rain};
}
/** Only approved pole-to-pole geometry supports feedback. Legacy callers
 * get the exact original simulation, without even constructing the field. */
export function simulateWithClimateFeedback(hf:Float32Array,mask:Uint8Array,w:number,h:number,latitudes:Latitudes,cellKm:number,green:Float32Array|null|undefined,world:boolean,permanentLand?:Uint8Array|null,seasonal?:SeasonalClimateSettings):Climate{
 const base=simulate(hf,mask,w,h,latitudes,cellKm,green,world);
 if(!permanentLand||!world||latitudes.north!==90||latitudes.south!==-90)return base;
 return applyClimateFeedback(base,mask,w,h,buildClimateFeedback(permanentLand,latitudes,cellKm*w,seasonal?.axialTilt));
}
