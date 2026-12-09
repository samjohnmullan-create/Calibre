import {latAt,type Latitudes} from "./climate";
import {DEFAULT_AXIAL_TILT,SEASON_PHASES,solarDeclination,waterDistanceCells} from "./atlas-seasonal-climate";

/** A bounded, Earth-like circulation diagnostic, not a fluid dynamics solver.
 * Vector coordinates follow the map: east is +x, south is +y.
 * Land is the permanent coastline mask (including inland lakes as barriers). */
export type CirculationGrid={width:number;height:number;land:Uint8Array;latitudes:Latitudes;world:boolean};
export type CirculationField={
 pressure:Float32Array;windEast:Float32Array;windSouth:Float32Array;
 currentEast:Float32Array;currentSouth:Float32Array;
 eastFlux:Float32Array;southFlux:Float32Array;
 oceanHeatAnomaly:Float32Array;
};
const clamp=(v:number,a:number,b:number)=>Math.max(a,Math.min(b,v));
const bell=(x:number,c:number,w:number)=>Math.exp(-(((x-c)/w)**2));
/** Relative sea-level pressure index; no invented hPa calibration. */
export function pressureBelt(latitude:number,declination=0){
 const a=Math.abs(latitude-.5*declination);
 return clamp(-.85*bell(a,0,13)+.9*bell(a,30,13)-.75*bell(a,60,12)+.65*bell(a,90,14),-1,1);
}
export function diagnosticWind(latitude:number,declination=0,override?:Latitudes["wind"]){
 if(override==="west"||override==="east")return {east:override==="west"?1:-1,south:0};
 const a=Math.abs(latitude-.5*declination),calm=Math.min(1,a/9),polar=Math.max(.15,Math.cos(latitude*Math.PI/180));
 const east=(-.75+1.65*bell(a,45,16))*calm*polar;
 const south=.42*clamp((pressureBelt(latitude+1,declination)-pressureBelt(latitude-1,declination))*7,-1,1);
 return {east,south};
}
/** Subtropical gyres and weaker opposing subpolar gyres. A streamfunction
 * on shared vertices produces balanced discrete face fluxes. It is zero
 * at land boundaries and poles; ocean flux cannot pass through continents
 * or cross into inland lakes. Longitude wraps only for a whole world.
 * Values are dimensionless, not current speeds or physical transports. */
export function modelCirculation(g:CirculationGrid,phase:number|null=null,tilt=DEFAULT_AXIAL_TILT):CirculationField{
 const {width:w,height:h,land,world,latitudes}=g,n=w*h;
 if(!Number.isInteger(w)||!Number.isInteger(h)||w<2||h<2||n>65536||land.length!==n||!Number.isFinite(latitudes.north)||!Number.isFinite(latitudes.south)||latitudes.north<=latitudes.south||latitudes.north>90||latitudes.south< -90)throw Error("Invalid circulation raster.");
 if(phase!==null&&(!Number.isInteger(phase)||phase<0||phase>=SEASON_PHASES)||!Number.isFinite(tilt)||tilt<0||tilt>45)throw Error("Invalid circulation season.");
 const d=phase===null?0:solarDeclination(phase,tilt);
 const pressure=new Float32Array(n),windEast=new Float32Array(n),windSouth=new Float32Array(n);
 const currentEast=new Float32Array(n),currentSouth=new Float32Array(n),eastFlux=new Float32Array(n),southFlux=new Float32Array(n);
 const oceanHeatAnomaly=new Float32Array(n),base=new Float32Array(n);
 const ocean=Uint8Array.from(land,v=>v?0:1);
 const distance=waterDistanceCells({width:w,height:h,land:ocean,world});
 const psi=new Float32Array((w+1)*(h+1)),stride=w+1;
 const index=(x:number,y:number)=>y<0||y>=h||(!world&&(x<0||x>=w))?-1:y*w+((x%w+w)%w);
 for(let y=1;y<h;y++){
  const la=latAt(latitudes,y/h);
  const a=Math.abs(la-.12*d);
  const gyre=Math.tanh(la/7)*(bell(a,32,19)-.46*bell(a,66,12));
  for(let x=world?0:1;x<w;x++){
   const cells=[index(x-1,y-1),index(x,y-1),index(x-1,y),index(x,y)];
   if(cells.some(i=>i<0||land[i]))continue;
   const nearest=Math.min(...cells.map(i=>distance[i]<0?5:distance[i]));
   psi[y*stride+x]=gyre*Math.min(1,nearest/5);
  }
  if(world)psi[y*stride+w]=psi[y*stride];
 }
 let peak=0;
 for(let y=0;y<h;y++){
  const la=latAt(latitudes,(y+.5)/h),wind=diagnosticWind(la,d,latitudes.wind);
  for(let x=0;x<w;x++){
   const i=y*w+x,p=y*stride+x;
   pressure[i]=pressureBelt(la,d);windEast[i]=wind.east;windSouth[i]=wind.south;
   if(land[i])continue;
   // Outward-facing east and south edges; neighboring cells share these
   // exact fluxes. Explicit coastline vertices make blocked edges zero.
   eastFlux[i]=psi[p+stride+1]-psi[p+1];
   southFlux[i]=psi[p+stride]-psi[p+stride+1];
   // Compute cell-center directions after all faces have been populated.
   base[i]=27-29*(Math.abs(la)/90)**1.5+(phase===null?0:3*Math.sin(la*Math.PI/180)*d/23.44);
   peak=Math.max(peak,Math.abs(eastFlux[i]),Math.abs(southFlux[i]));
  }
 }
 for(let y=0;y<h;y++)for(let x=0;x<w;x++){
  const i=y*w+x;if(land[i])continue;
  const west=index(x-1,y),north=index(x,y-1);
  currentEast[i]=(eastFlux[i]+(west<0?0:eastFlux[west]))/2;
  currentSouth[i]=(southFlux[i]+(north<0?0:southFlux[north]))/2;
 }
 // A bounded upwind heat-transport illustration relative to a latitude
 // baseline. All mixing follows ocean faces; this is not calibrated SST.
 if(peak>1e-8){
  let heat=Float32Array.from(base),next=new Float32Array(n);
  const scale=.35/(4*peak);
  for(let step=0;step<24;step++){
   for(let y=0;y<h;y++)for(let x=0;x<w;x++){
    const i=y*w+x;if(land[i])continue;
    const wst=index(x-1,y),est=index(x+1,y),nth=index(x,y-1),sth=index(x,y+1);
    let change=0;
    const mix=(j:number,f:number)=>{if(j>=0&&!land[j]&&f>0)change+=f*(heat[j]-heat[i]);};
    mix(wst,wst<0?0:eastFlux[wst]);mix(est,-eastFlux[i]);
    mix(nth,nth<0?0:southFlux[nth]);mix(sth,-southFlux[i]);
    next[i]=heat[i]+scale*change+.055*(base[i]-heat[i]);
   }
   [heat,next]=[next,heat];
  }
  for(let i=0;i<n;i++)if(!land[i])oceanHeatAnomaly[i]=heat[i]-base[i];
 }
 return {pressure,windEast,windSouth,currentEast,currentSouth,eastFlux,southFlux,oceanHeatAnomaly};
}
