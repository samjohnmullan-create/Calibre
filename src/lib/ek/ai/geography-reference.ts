import type { WorldPlan } from "../world-plan";
import type { Pt } from "../geometry";
import { classifyBiome,NATURAL_BIOMES,FANTASY_BIOMES,isHexColor } from "../climate";
import { physicalGrid } from "../world-geography";
import {modelOceanDepths,oceanDepthColor} from "../world-geology";

const SEA="#2f5e89",LAND=[137,159,101];
/** Exact vector coastline, lake and river positions, with a modelled terrain fill.
 * The fill is approximate and intentionally not a photo-realistic art model. */
export function renderPhysicalMap(plan:WorldPlan,width:number,height:number,world:boolean):HTMLCanvasElement {
 if(!plan.landmasses?.length)throw Error("The plan has no coastlines.");
 if(!Number.isInteger(width)||!Number.isInteger(height)||width<2||height<2||width>4096||height>4096||width*height>9_000_000)throw Error("Unsupported physical map size.");
 const g=physicalGrid(plan,width/height,world,plan.elevation.detail?256:128);
 const raster=document.createElement("canvas");raster.width=g.width;raster.height=g.height;
 const ctx=raster.getContext("2d");if(!ctx)throw Error("Could not render physical geography.");
 const pixels=ctx.createImageData(g.width,g.height),palette=new Map<string,number[]>();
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
  pixels.data.set([...rgb,255],i*4);
 }
 ctx.putImageData(pixels,0,0);
 const canvas=document.createElement("canvas");canvas.width=width;canvas.height=height;
 const out=canvas.getContext("2d");if(!out)throw Error("Could not render physical map.");
 const append=(pts:Pt[],closed=false)=>{pts.forEach(([x,y],i)=>i?out.lineTo(x*width,y*height):out.moveTo(x*width,y*height));if(closed)out.closePath();};
 const path=(pts:Pt[],closed=false)=>{out.beginPath();append(pts,closed);};
 const signedArea=(ring:Pt[])=>ring.reduce((n,p,i)=>{const q=ring[(i+1)%ring.length];return n+p[0]*q[1]-q[0]*p[1];},0);
 out.fillStyle=SEA;out.fillRect(0,0,width,height);
 const ocean=modelOceanDepths(plan,width/height,world);
 if(ocean){
  const water=document.createElement("canvas");water.width=ocean.width;water.height=ocean.height;
  const waterCtx=water.getContext("2d");if(!waterCtx)throw Error("Could not render ocean depths.");
  const image=waterCtx.createImageData(ocean.width,ocean.height);
  for(let i=0;i<ocean.depthM.length;i++)image.data.set([...oceanDepthColor(ocean.depthM[i]),255],4*i);
  waterCtx.putImageData(image,0,0);out.imageSmoothingEnabled=true;out.drawImage(water,0,0,width,height);
 }
 out.save();out.beginPath();
 for(const ring of plan.landmasses)append(signedArea(ring)<0?[...ring].reverse():ring,true);
 out.clip();
 out.imageSmoothingEnabled=true;out.drawImage(raster,0,0,width,height);
 // Authored biome tints take precedence over the coarse natural climate colour.
 for(const zone of plan.biomes){
  const color=plan.customBiomes?.find(b=>b.id===zone.kind)?.color??[...NATURAL_BIOMES,...FANTASY_BIOMES].find(b=>b.id===zone.kind)?.color;
  if(!color||!isHexColor(color))continue;
  out.save();out.globalAlpha=zone.fantasy ? .85 : .38;out.fillStyle=color;path(zone.pts,true);out.fill();out.restore();
 }
 out.fillStyle=SEA;out.strokeStyle=SEA;out.lineJoin="round";out.lineCap="round";
 for(const lake of plan.lakes){path(lake.pts,true);out.fill();}
 out.lineWidth=Math.max(1.5,Math.min(width,height)/220);
 for(const river of plan.rivers){path(river.pts);out.stroke();}
 out.restore();
 return canvas;
}
export async function geographyReferenceFile(plan:WorldPlan,aspect:number,world:boolean):Promise<File> {
 const width=Math.round(1024*Math.min(1,aspect)),height=Math.round(1024*Math.min(1,1/aspect));
 const canvas=renderPhysicalMap(plan,width,height,world);
 const blob=await new Promise<Blob|null>(resolve=>canvas.toBlob(resolve,"image/png"));
 if(!blob)throw Error("Could not encode map reference.");
 return new File([blob],"physical-geography.png",{type:"image/png"});
}
