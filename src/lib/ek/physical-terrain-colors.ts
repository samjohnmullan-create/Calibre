import type {WorldPlan} from "./world-plan";
import type {PlanningGrid} from "./geography-planning";
import {classifyBiome} from "./climate";
export const TERRAIN_LAND_RGB=[137,159,101] as const;
export const TERRAIN_WATER_RGB=[47,94,137] as const;
/** Shared relief, climate and biome tint calculation for browser and server guides. */
export function physicalTerrainPixels(plan:WorldPlan,g:PlanningGrid,world:boolean){
 const LAND:number[]=[...TERRAIN_LAND_RGB],pixels=new Uint8ClampedArray(g.width*g.height*4),palette=new Map<string,number[]>();
 for(let i=0;i<g.land.length;i++){
  let rgb=LAND;
  if(g.land[i]){
   const color=classifyBiome(g.temperature[i],g.rain[i],g.heightM[i]).color;
   if(!palette.has(color))palette.set(color,[1,3,5].map(n=>parseInt(color.slice(n,n+2),16)));
   rgb=palette.get(color)??LAND;
   const y=Math.floor(i/g.width),x=i%g.width,altitude=g.heightM[i];
   const sample=(xx:number,yy:number)=>{
    if(world)xx=(xx+g.width)%g.width;
    if(xx<0||xx>=g.width||yy<0||yy>=g.height||!g.land[yy*g.width+xx])return altitude;
    return g.heightM[yy*g.width+xx];
   };
   // Relief is lit from the north-west, using the same elevation function as
   // drainage and terrain inspection. Avoid false cliffs at raster water edges.
   const gradient=(sample(x+1,y)-sample(x-1,y)+sample(x,y+1)-sample(x,y-1))/2;
   const shade=plan.elevation.detail?Math.max(.66,Math.min(1.25,1+gradient/950)):Math.max(.72,Math.min(1.15,1+(altitude-(sample(x,y-1)+sample(x-1,y))/2)/4500));
   if(plan.elevation.detail&&altitude>1600){
    const rock=Math.min(.65,(altitude-1600)/4600);
    const stone=g.temperature[i]<-4?[218,224,226]:[155,144,127];
    rgb=rgb.map((c,j)=>Math.round(c*(1-rock)+stone[j]*rock));
   }
   rgb=rgb.map(c=>Math.round(Math.max(0,Math.min(255,c*shade))));
  }
  pixels.set([...rgb,255],i*4);
 }

 return pixels;
}
