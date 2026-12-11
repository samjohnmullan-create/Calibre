import {visualCoastDistances,type ArtRGB,type AtlasEnvironmentStyle} from "./atlas-environment-style";
import type {WorldPlan} from "./world-plan";

export const SHORE_NONE=0,SHORE_SAND=1,SHORE_ROCK=2,SHORE_ESTUARY=3;
type ShoreMaterial=0|1|2|3;
const clamp=(n:number)=>Math.max(0,Math.min(1,n));
const mix=(a:ArtRGB,b:ArtRGB,t:number):ArtRGB=>[0,1,2].map(i=>a[i]+(b[i]-a[i])*clamp(t)) as ArtRGB;

/** These masks are only visual cues. A map-scale strip exaggerates the
 * physical width of a beach for legibility; it is not an authored beach,
 * measured coastal slope, sediment survey or new topological feature. */
export function coastalMaterialFields(plan:Pick<WorldPlan,"rivers">,mainland:Uint8Array,w:number,h:number){
 const inland=visualCoastDistances(mainland,w,h,0);
 const mouths=new Float32Array(w*h);
 // Only existing river endpoints close to the ocean qualify. Lake shores
 // are not ocean coast because the distance field uses permanent land.
 const radius=Math.max(2,Math.round(w*.009)),reach=Math.max(2,Math.round(w*.007));
 for(const river of plan.rivers){
  for(const p of [river.pts[0],river.pts[river.pts.length-1]]){
   if(!p)continue;
   const x=Math.min(w-1,Math.max(0,Math.floor(p[0]*w))),y=Math.min(h-1,Math.max(0,Math.floor(p[1]*h))),i=y*w+x;
   if(inland[i]<0||inland[i]>reach)continue;
   // Do not treat an endpoint in a lake as a coastal river mouth. An
   // endpoint on the sea boundary is valid, but not an offshore endpoint
   // far from land.
   if(!mainland[i]){
    let nearby=false;
    for(let dy=-1;dy<=1;dy++)for(let dx=-1;dx<=1;dx++){const yy=y+dy;if(yy>=0&&yy<h&&mainland[yy*w+(x+dx+w)%w])nearby=true;}
    if(!nearby)continue;
   }
   for(let dy=-radius;dy<=radius;dy++)for(let dx=-radius;dx<=radius;dx++){
    const yy=y+dy;if(yy<0||yy>=h)continue;
    const j=yy*w+(x+dx+w)%w;
    if(!mainland[j]||inland[j]<=0||inland[j]>reach)continue;
    const influence=clamp(1-Math.hypot(dx,dy)/(radius+1));
    mouths[j]=Math.max(mouths[j],influence);
   }
  }
 }
 return {inland,mouths};
}
export function coastalBandWidth(width:number,mode:"natural"|"visible",variation:number){
 // At least one reference pixel on appropriate low shores; the visible
 // mode is deliberately cartographic, not kilometres of actual sand.
 const scale=width/1024,span=mode==="visible"?5.2:1.8;
 return Math.max(1,(span+variation*1.25)*scale);
}
export function coastalMaterialColor(input:{
 base:ArtRGB;distance:number;width:number;altitude:number;relief:number;
 temperature:number;rain:number;biome:string;variation:number;mouth:number;
 protectedBiome?:boolean;settings:AtlasEnvironmentStyle;
}):{color:ArtRGB;material:ShoreMaterial;strength:number}{
 const {base,distance,width,altitude,relief,temperature,rain,biome,variation,mouth,protectedBiome,settings}=input;
 const mode=settings.coastalMaterials??"visible";
 const none={color:base,material:SHORE_NONE as ShoreMaterial,strength:0};
 if(mode==="off"||distance<1||protectedBiome||biome==="ice"||biome==="tundra"||temperature<2)return none;
 const band=coastalBandWidth(width,mode,variation);
 if(distance>band+.5)return none;
 // Use the local dry-land relief as a proxy for steepness; sea-level
 // samples are excluded by the caller. Keep high or steep shores rocky.
 const steep=Math.max(clamp((altitude-180)/530),clamp((relief-140)/450));
 const inset=mode==="visible"?Math.max(1,2*width/1024):1;
 const inlandFade=clamp(1-Math.max(0,distance-inset)/Math.max(1,band-inset+1));
 const emphasis=mode==="visible"?1:.70;
 const v=clamp(.5+variation*.5);
 if(steep>.62){
  const color=mix([117,119,114],[191,176,151],v);
  const strength=inlandFade*.73*emphasis;
  return {color:mix(base,color,strength),material:SHORE_ROCK,strength};
 }
 // A wet low-lying river mouth may read as silt or marsh rather than
 // white sand. This colours only existing land, never creates a delta.
 if(mouth>.25&&altitude<230&&rain>500&&steep<.40){
  const color=mix([125,137,89],[183,167,112],v);
  const strength=inlandFade*emphasis*clamp(.55+mouth*.35);
  return {color:mix(base,color,strength),material:SHORE_ESTUARY,strength};
 }
 // Regional patchiness avoids a uniform outlined halo: warm lowland
 // beaches are most visible, cooler scrub and higher shores less so.
 const warm=clamp((temperature-5)/19);
 const arid=biome==="desert";
 const suitable=clamp(.66+.24*warm+.27*variation-steep*.55);
 if(suitable<.46||variation<-.72)return none;
 let sand:ArtRGB=mix([221,192,139],[246,232,190],warm);
 if(arid){
  const pale=mix([220,185,121],[243,218,166],v);
  const red=mix([182,94,56],[222,157,97],v);
  const redShare=settings.aridTerrain==="neutral"?0:settings.aridTerrain==="red"?.85:clamp((v-.35)/.35)*.85;
  sand=mix(pale,red,redShare);
 }
 const strength=inlandFade*emphasis*clamp(.84+suitable*.18);
 return {color:mix(base,sand,strength),material:SHORE_SAND,strength};
}
