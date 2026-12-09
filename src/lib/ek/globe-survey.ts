import type {Pt} from "./geometry";
import type {GlobeView} from "./globe";
import {classifyBiome,latAt,type Latitudes} from "./climate";
import {simulateAtlasClimate} from "./world-geography";
import type {GlobeTerrain} from "./globe-weather";
import {seasonalClimate,SEASON_PHASES,type SeasonalField} from "./atlas-seasonal-climate";
import {heightfield,elevColor,type ElevationRamp} from "./elevation";
export type GlobeSurface="artwork"|"elevation"|"temperature"|"rainfall"|"biomes";
export const GLOBE_SURFACES=[{id:"artwork",label:"Artwork"},{id:"elevation",label:"Elevation"},{id:"temperature",label:"Temperature"},{id:"rainfall",label:"Rainfall"},{id:"biomes",label:"Modelled biomes"}] as const;
export function validMapPoint(p:Pt){return p.every(v=>Number.isFinite(v)&&v>=0&&v<=1);}
export function globeCoordinates(p:Pt,fit:Pt=[1,1]):Pt{return [(p[0]-.5)*fit[0]*360,(.5-p[1])*fit[1]*180];}
export function centreGlobe(p:Pt,fit:Pt,view:GlobeView):GlobeView{const [lon,lat]=globeCoordinates(p,fit);return {...view,longitude:lon*Math.PI/180,latitude:lat*Math.PI/180};}
/** Inverse of the orthographic projection and texture fit used by the globe shader. */
export function pointFromGlobe(x:number,y:number,view:GlobeView,fit:Pt):Pt|null{
 if(!Number.isFinite(x)||!Number.isFinite(y)||x*x+y*y>1||fit.some(n=>!Number.isFinite(n)||n<=0||n>1))return null;
 const z=Math.sqrt(Math.max(0,1-x*x-y*y)),ct=Math.cos(view.latitude),st=Math.sin(view.latitude),cl=Math.cos(view.longitude),sl=Math.sin(view.longitude);
 const north=y*ct+z*st,forward=z*ct-y*st;
 const lon=Math.atan2(x*cl+forward*sl,forward*cl-x*sl),lat=Math.asin(Math.max(-1,Math.min(1,north)));
 const p:Pt=[.5+lon/(2*Math.PI*fit[0]),.5-lat/(Math.PI*fit[1])];
 return validMapPoint(p)?p:null;
}
export function greatCircleAngle(a:Pt,b:Pt,fit:Pt=[1,1]){
 const [x,y]=globeCoordinates(a,fit).map(n=>n*Math.PI/180),[u,v]=globeCoordinates(b,fit).map(n=>n*Math.PI/180);
 const h=Math.sin((v-y)/2)**2+Math.cos(y)*Math.cos(v)*Math.sin((u-x)/2)**2;
 return 2*Math.asin(Math.sqrt(Math.max(0,Math.min(1,h))));
}
export function globeDistanceKm(a:Pt,b:Pt,fit:Pt,spanKm:number|null){
 if(!validMapPoint(a)||!validMapPoint(b)||!spanKm||!Number.isFinite(spanKm)||spanKm<=0||Math.abs(fit[0]-1)>.000001||Math.abs(fit[1]-1)>.000001)return null;
 return greatCircleAngle(a,b,fit)*spanKm/(2*Math.PI);
}
export type GlobeSurvey={width:number;height:number;land:Uint8Array;heights:Float32Array;temperature:Float32Array;rain:Float32Array;latitudes:Latitudes;hasElevation:boolean};
export function makeGlobeSurvey(mask:Uint8Array,width:number,height:number,terrain:GlobeTerrain,wrap:boolean):GlobeSurvey{
 if(!Number.isInteger(width)||!Number.isInteger(height)||width<1||height<1||width*height>65536||mask.length!==width*height)throw Error("Invalid globe survey grid.");
 const heights=terrain.elevation?heightfield(terrain.elevation,mask,width,height):new Float32Array(width*height);
 const climate=simulateAtlasClimate(heights,mask,width,height,terrain.latitudes,terrain.spanKm/width,undefined,wrap,terrain);
 return {width,height,land:mask,heights,temperature:climate.temp,rain:climate.rain,latitudes:terrain.latitudes,hasElevation:!!terrain.elevation};
}
export function sampleGlobeSurvey(g:GlobeSurvey,p:Pt){
 if(!validMapPoint(p))return null;
 const i=Math.min(g.height-1,Math.floor(p[1]*g.height))*g.width+Math.min(g.width-1,Math.floor(p[0]*g.width)),land=!!g.land[i];
 return {land,latitude:latAt(g.latitudes,p[1]),elevation:land&&g.hasElevation?g.heights[i]:null,temperature:land?g.temperature[i]:null,rainfall:land?g.rain[i]:null,biome:land?classifyBiome(g.temperature[i],g.rain[i],g.heights[i]).label:null};
}
export const SURFACE_RAMPS:Record<"elevation"|"temperature"|"rainfall",ElevationRamp>={elevation:[[0,[63,112,66]],[250,[130,160,88]],[1000,[185,154,99]],[2500,[143,108,93]],[5000,[240,238,226]]],temperature:[[-25,[70,90,170]],[-5,[120,170,220]],[5,[150,210,190]],[15,[230,220,120]],[22,[240,150,60]],[30,[200,50,40]]],rainfall:[[0,[197,153,83]],[250,[225,207,124]],[750,[118,177,151]],[1500,[65,131,173]],[3000,[42,72,139]]]};
/** The existing annual survey remains immutable; derive an orbital step on demand. */
export function seasonalGlobeField(g:GlobeSurvey,spanKm:number,wrap:boolean,phase:number,tilt:number){
 return seasonalClimate({width:g.width,height:g.height,land:g.land,heightM:g.heights,temperature:g.temperature,rain:g.rain,latitudes:g.latitudes,spanKm,world:wrap},phase,tilt);
}
export function sampleSeasonalGlobe(g:GlobeSurvey,field:SeasonalField,p:Pt){
 if(!validMapPoint(p))return null;
 const i=Math.min(g.height-1,Math.floor(p[1]*g.height))*g.width+Math.min(g.width-1,Math.floor(p[0]*g.width));
 return g.land[i]?{temperature:field.temperature[i],precipitation:field.precipitation[i],snowWaterEquivalent:field.snowWaterEquivalent[i]}:null;
}
export function globeSurfacePixels(g:GlobeSurvey,surface:Exclude<GlobeSurface,"artwork">,seasonal?:SeasonalField){
 const out=new Uint8Array(g.width*g.height*4);
 for(let i=0;i<g.land.length;i++){
  if(!g.land[i])continue;
  const rgb=surface==="biomes"?[1,3,5].map(o=>parseInt(classifyBiome(g.temperature[i],g.rain[i],g.heights[i]).color.slice(o,o+2),16)):elevColor(surface==="elevation"?g.heights[i]:surface==="temperature"?(seasonal?.temperature[i]??g.temperature[i]):seasonal?seasonal.precipitation[i]*SEASON_PHASES:g.rain[i],SURFACE_RAMPS[surface]);
  out.set([rgb[0],rgb[1],rgb[2],255],i*4);
 }return out;
}
