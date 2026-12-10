import {bandMoisture,latAt,temperatureC,windAt,type Latitudes} from "./climate";
import {simulateAtlasClimate,type AtlasClimateConfig} from "./world-geography";
import {heightfield,type ElevationModel} from "./elevation";
import {seasonalClimate,solarDeclination,SEASON_PHASES,type SeasonalField} from "./atlas-seasonal-climate";
import {diagnosticWind} from "./atlas-circulation";

export type GlobeTerrain=AtlasClimateConfig&{elevation:ElevationModel|null;latitudes:Latitudes;spanKm:number;weatherSeed?:number};
const clamp=(v:number,a=0,b=1)=>Math.max(a,Math.min(b,v));
const byte=(v:number)=>Math.round(255*clamp(v));
const smooth=(a:number,b:number,v:number)=>{const t=clamp((v-a)/(b-a));return t*t*(3-2*t);};
export type AtmosphereSurvey={heights:Float32Array;temperature:Float32Array;rain:Float32Array};
export type Atmosphere={width:number;height:number;wrap:boolean;seed:number;
 potential:Float32Array;uplift:Float32Array;lee:Float32Array;
 east:Float32Array;south:Float32Array;rain:Float32Array;snow:Float32Array;
};

/** Local condensation potential on top of the accepted annual climate.
 * Upwind samples use actual dry-land heights and ocean/lake cells, not
 * artwork colours or lore polygon edges. Units are relative indices,
 * not observed humidity, pressure, wind speed or precipitation rates. */
export function buildAtmosphere(mask:Uint8Array,width:number,height:number,terrain:GlobeTerrain,wrap:boolean,phase:number|null=null,survey?:AtmosphereSurvey,seasonal?:SeasonalField):Atmosphere{
 const n=width*height;
 if(!Number.isInteger(width)||!Number.isInteger(height)||width<2||height<2||n>65536||mask.length!==n||!Number.isFinite(terrain.spanKm)||terrain.spanKm<=0)throw Error("Invalid atmosphere grid.");
 const {latitudes,spanKm,elevation}=terrain;
 const heights=survey?.heights??(elevation?heightfield(elevation,mask,width,height):new Float32Array(n));
 const annual=survey?{temp:survey.temperature,rain:survey.rain}:simulateAtlasClimate(heights,mask,width,height,latitudes,spanKm/width,undefined,wrap,terrain);
 const tilt=terrain.seasonalClimate?.axialTilt;
 const activeSeason=phase!==null&&Number.isInteger(phase)&&phase>=0&&phase<SEASON_PHASES&&tilt!==undefined;
 const declination=activeSeason?solarDeclination(phase!,tilt!):0;
 const season=activeSeason?(seasonal??seasonalClimate({width,height,land:mask,heightM:heights,temperature:annual.temp,rain:annual.rain,latitudes,spanKm,world:wrap},phase!,tilt!)):undefined;
 if([heights,annual.temp,annual.rain,...(season?[season.temperature,season.precipitation]:[])].some(a=>a.length!==n))throw Error("Invalid atmosphere inputs.");
 const potential=new Float32Array(n),uplift=new Float32Array(n),lee=new Float32Array(n),east=new Float32Array(n),south=new Float32Array(n),rain=new Float32Array(n),snow=new Float32Array(n);
 const index=(x:number,y:number)=>{
  const yy=Math.round(y);let xx=Math.round(x);
  if(yy<0||yy>=height)return -1;
  if(wrap)xx=((xx%width)+width)%width;
  return xx<0||xx>=width?-1:yy*width+xx;
 };
 for(let y=0;y<height;y++){
  const latitude=latAt(latitudes,(y+.5)/height),band=bandMoisture(clamp(latitude-.65*declination,-90,90));
  const prev=windAt(latitude,latitudes.wind),wind=activeSeason?diagnosticWind(latitude,declination,latitudes.wind):{east:prev.dx,south:prev.dy};
  const norm=Math.max(.15,Math.hypot(wind.east,wind.south)),dx=wind.east/norm,dy=wind.south/norm;
  // A short bounded upwind fetch and neighbouring slope samples. Even at
  // the longitude seam the atmosphere follows the same accepted terrain.
  const cellKm=spanKm/width*(wrap?Math.max(.2,Math.cos(latitude*Math.PI/180)):1);
  const fetchSteps=Math.min(12,Math.max(3,Math.ceil(1200/Math.max(cellKm,1))));
  for(let x=0;x<width;x++){
   const i=y*width+x;
   east[i]=wind.east;south[i]=wind.south;
   if(!mask[i]){potential[i]=.12+band*.62;continue;}
   const annualisedRain=Math.max(0,season?season.precipitation[i]*SEASON_PHASES:annual.rain[i]);
   const t=season?season.temperature[i]:annual.temp[i];
   const h=Math.max(0,heights[i]);
   let low=h,high=h,waterFetch=0;
   for(let d=1;d<=fetchSteps;d++){
    const j=index(x-d*dx,y-d*dy);if(j<0)break;
    if(!mask[j])waterFetch=Math.max(waterFetch,Math.exp(-(d-1)/5));
    if(d<=3){const up=mask[j]?heights[j]:0;low=Math.min(low,up);high=Math.max(high,up);}
   }
   // Moist low-level air cools on the rising side; descending air warms
   // and has less relative humidity. High terrain alone is not a cloud.
   const moisture=clamp(.14+.30*band+.38*waterFetch+.40*clamp(annualisedRain/2400));
   const climbing=clamp((h-low)/1800),descending=clamp((high-h)/2200);
   uplift[i]=clamp(moisture*(.80*climbing+.32*clamp((h-700)/2300))*(1-.55*descending));
   lee[i]=descending;
   potential[i]=clamp(.12+Math.min(.84,annualisedRain/2600)+.40*uplift[i]-.20*descending);
   const falling=clamp(annualisedRain/1400),frozen=clamp((4-t)/8);
   rain[i]=falling*(1-frozen);snow[i]=falling*frozen;
  }
 }
 return {width,height,wrap,seed:terrain.weatherSeed??2718,potential,uplift,lee,east,south,rain,snow};
}

/** A reproducible, continuously interpolated value-noise field. Wrapped
 * longitude uses a periodic lattice; poles/partial maps don't wrap in y. */
function weatherNoise(x:number,y:number,seed:number,period:number){
 const ix=Math.floor(x),iy=Math.floor(y),fx=smooth(0,1,x-ix),fy=smooth(0,1,y-iy);
 const at=(xx:number,yy:number)=>{
  if(period)xx=((xx%period)+period)%period;
  let h=seed^Math.imul(xx,374761393)^Math.imul(yy,668265263);
  h=Math.imul(h^(h>>>13),1274126177);
  return ((h^(h>>>16))>>>0)/4294967295;
 };
 const a=at(ix,iy)*(1-fx)+at(ix+1,iy)*fx,b=at(ix,iy+1)*(1-fx)+at(ix+1,iy+1)*fx;
 return a*(1-fy)+b*fy;
}
/** Moving fronts, smaller cloud cells and intermittent orographic
 * condensation. Time is accelerated display time, not a lore date.
 * R=cloud coverage, G=rain potential during showers, B=snow potential,
 * A=opaque. No rainfall or snow accumulation is written to geography. */
export function atmosphereFrame(model:Atmosphere,seconds:number){
 const {width:w,height:h,wrap,seed,potential,uplift,lee,east,south,rain,snow}=model;
 const out=new Uint8Array(w*h*4),t=Number.isFinite(seconds)?Math.max(0,seconds):0;
 // Slow evolution of the systems as they travel; blend epochs to avoid
 // abrupt resets or a rigid cloud texture forever following one path.
 const epoch=Math.floor(t/80),blend=smooth(0,1,t/80-epoch);
 for(let i=0;i<w*h;i++){
  const u=(i%w+.5)/w,v=(Math.floor(i/w)+.5)/h;
  const x=u-t*.0015*east[i],y=v-t*.0009*south[i];
  const f=(s:number)=>.72*weatherNoise(x*9,y*5,s,wrap?9:0)+.28*weatherNoise(x*27,y*15,s+1129,wrap?27:0);
  const a=f(seed+Math.imul(epoch,7919)),b=f(seed+Math.imul(epoch+1,7919)),front=a*(1-blend)+b*blend;
  const cloudThreshold=.80-.42*potential[i];
  const passing=smooth(cloudThreshold-.14,cloudThreshold+.10,front);
  const mountain=uplift[i]*smooth(.32,.72,front)*(1-.50*lee[i]);
  const cloud=clamp(passing*.83+mountain*.72);
  const shower=smooth(.40,.82,cloud);
  out.set([byte(cloud),byte(rain[i]*shower),byte(snow[i]*shower),255],i*4);
 }
 return out;
}
export function atmosphereAt(model:Atmosphere,frame:Uint8Array,x:number,y:number){
 if(y<0||y>1||!model.wrap&&(x<0||x>1))return {cloud:0,rain:0,snow:0};
 const u=model.wrap?((x%1)+1)%1:x,i=Math.min(model.height-1,Math.floor(y*model.height))*model.width+Math.min(model.width-1,Math.floor(u*model.width));
 return {cloud:frame[i*4]/255,rain:frame[i*4+1]/255,snow:frame[i*4+2]/255};
}
/** Long-term diagnostic retained for climate tests and callers that want
 * potential rather than a particular moving weather frame. */
export function globeWeatherGrid(mask:Uint8Array,width:number,height:number,terrain:GlobeTerrain,wrapLongitude:boolean){
 const m=buildAtmosphere(mask,width,height,terrain,wrapLongitude),pixels=new Uint8Array(width*height*4);
 for(let i=0;i<width*height;i++)pixels.set([byte(m.potential[i]),byte(m.rain[i]),byte(m.snow[i]),255],i*4);
 return pixels;
}
