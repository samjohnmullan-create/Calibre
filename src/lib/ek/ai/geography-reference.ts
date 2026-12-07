import type { WorldPlan } from "../world-plan";
import type { Pt } from "../geometry";
import { classifyBiome } from "../climate";
import { physicalGrid } from "../world-geography";

/** Render the physical geography before asking any image model to style it. */
export async function geographyReferenceFile(plan:WorldPlan,aspect:number,world:boolean):Promise<File> {
  if(!plan.landmasses?.length)throw Error("The plan has no coastlines.");
  const g=physicalGrid(plan,aspect,world);
  const raster=document.createElement("canvas");raster.width=g.width;raster.height=g.height;
  const ctx=raster.getContext("2d");if(!ctx)throw Error("Could not render physical geography.");
  const pixels=ctx.createImageData(g.width,g.height);
  const palette=new Map<string,number[]>();
  for(let i=0;i<g.land.length;i++){
    let rgb=[47,94,137];
    if(g.land[i]){
      const colour=classifyBiome(g.temperature[i],g.rain[i],g.heightM[i]).color;
      if(!palette.has(colour))palette.set(colour,[1,3,5].map(n=>parseInt(colour.slice(n,n+2),16)));
      rgb=palette.get(colour)??[137,159,101];
      const shade=Math.max(.72,Math.min(1.15,1+(g.heightM[i]-(g.heightM[Math.max(0,i-g.width)]??g.heightM[i]))/5000));
      rgb=rgb.map(c=>Math.round(c*shade));
    }
    pixels.data.set([...rgb,255],i*4);
  }
  ctx.putImageData(pixels,0,0);
  const canvas=document.createElement("canvas");canvas.width=Math.round(1024*Math.min(1,aspect));canvas.height=Math.round(1024*Math.min(1,1/aspect));
  const out=canvas.getContext("2d");if(!out)throw Error("Could not render map reference.");
  out.imageSmoothingEnabled=false;out.drawImage(raster,0,0,canvas.width,canvas.height);
  const path=(pts:Pt[],closed=false)=>{out.beginPath();pts.forEach(([x,y],i)=>i?out.lineTo(x*canvas.width,y*canvas.height):out.moveTo(x*canvas.width,y*canvas.height));if(closed)out.closePath();};
  out.lineJoin="round";out.lineCap="round";out.fillStyle="#2f5e89";out.strokeStyle="#2f5e89";
  for(const lake of plan.lakes){path(lake.pts,true);out.fill();}
  out.lineWidth=2.5;
  for(const river of plan.rivers){path(river.pts);out.stroke();}
  const blob=await new Promise<Blob|null>(resolve=>canvas.toBlob(resolve,"image/png"));
  if(!blob)throw Error("Could not encode map reference.");
  return new File([blob],"physical-geography.png",{type:"image/png"});
}
