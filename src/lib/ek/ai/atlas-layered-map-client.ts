import type {WorldPlan} from "../world-plan";
import type {Pt} from "../geometry";
import type {AtlasEnvironmentStyle} from "../atlas-environment-style";
import {layeredStyleRef,type LayeredRaster} from "../atlas-layered-render";
import {artworkFinishWeights,artworkDetailLuminance,applyArtworkDetailStrip} from "../atlas-artwork-finish";
function rasterize(plan:WorldPlan,styleRef:string,texture?:Uint8ClampedArray,environment?:AtlasEnvironmentStyle):Promise<LayeredRaster>{
 return new Promise((resolve,reject)=>{
  let worker:Worker;try{worker=new Worker(new URL("../atlas-layered-render.worker.ts",import.meta.url),{type:"module"});}catch{reject(Error("Could not start the terrain renderer."));return;}
  const finish=()=>{clearTimeout(timer);worker.terminate();};
  const timer=setTimeout(()=>{finish();reject(Error("Layered terrain exceeded the preview limit."));},45000);
  worker.onmessage=e=>{finish();if(e.data?.ok)resolve(e.data.result);else reject(Error(e.data?.error??"Layered terrain failed."));};
  worker.onerror=()=>{finish();reject(Error("Layered terrain renderer failed."));};
  worker.postMessage({plan,styleRef,texture,environment});
 });
}
/** Final composite: water -> masked land/biome/relief -> exact shore ink,
 * lakes and river courses. The artist can never move the canonical mask. */
export async function renderLayeredMap(plan:WorldPlan,width:number,height:number,styleRef:string,texture?:HTMLImageElement,environment?:AtlasEnvironmentStyle,finishArtwork=false):Promise<HTMLCanvasElement>{
 if(!plan.landmasses?.length||!Number.isInteger(width)||!Number.isInteger(height)||width<2||height<2||width>4096||height>2048||width!==2*height)throw Error("A 2:1 globe with approved geography is required.");
 let texturePixels:Uint8ClampedArray|undefined;
 if(texture){const c=document.createElement("canvas");c.width=1024;c.height=512;const ctx=c.getContext("2d");if(ctx){ctx.drawImage(texture,0,0,1024,512);texturePixels=ctx.getImageData(0,0,1024,512).data;}}
 const raster=await rasterize(plan,styleRef,finishArtwork?undefined:texturePixels,environment);
 const canvas=document.createElement("canvas");canvas.width=width;canvas.height=height;const ctx=canvas.getContext("2d");if(!ctx)throw Error("Could not composite world layers.");
 const image=(pixels:Uint8ClampedArray)=>{const c=document.createElement("canvas");c.width=raster.width;c.height=raster.height;const g=c.getContext("2d");if(!g)throw Error("Could not prepare terrain layer.");const d=g.createImageData(c.width,c.height);d.data.set(pixels);g.putImageData(d,0,0);return c;};
 const append=(pts:Pt[],close:boolean)=>{for(let i=0;i<pts.length;i++){const [x,y]=pts[i];if(i)ctx.lineTo(x*width,y*height);else ctx.moveTo(x*width,y*height);}if(close)ctx.closePath();};
 const path=(pts:Pt[],close:boolean)=>{ctx.beginPath();append(pts,close);};
 const style=layeredStyleRef(styleRef),paper=style==="builtin:parchment"||style==="builtin:sketch",water=paper?"#9bb8b8":"#376d90";
 ctx.imageSmoothingEnabled=true;ctx.drawImage(image(raster.water),0,0,width,height);
 ctx.save();ctx.beginPath();for(const ring of plan.landmasses)append(ring,true);ctx.clip("evenodd");
 ctx.fillStyle=paper?"#d5c398":"#98a875";ctx.fillRect(0,0,width,height);ctx.drawImage(image(raster.land),0,0,width,height);
 ctx.fillStyle=water;ctx.strokeStyle=water;ctx.lineCap="round";ctx.lineJoin="round";
 for(const lake of plan.lakes){path(lake.pts,true);ctx.fill();}
 ctx.restore();
 if(finishArtwork&&texture&&texturePixels){
  if(Math.abs(texture.naturalWidth/texture.naturalHeight-2)>.02)throw Error("The saved artwork is not a full 2:1 globe.");
  // Build a bounded classification mask at reference scale; transfer
  // actual native-pixel light and shade, not an enlarged AI preview.
  const weights=artworkFinishWeights(raster,texturePixels,plan.polarSettings);
  const small=document.createElement("canvas");small.width=256;small.height=128;
  const sm=small.getContext("2d");if(!sm)throw Error("Could not prepare the artwork detail guide.");
  sm.imageSmoothingQuality="high";sm.drawImage(texture,0,0,256,128);
  const low=artworkDetailLuminance(sm.getImageData(0,0,256,128).data);
  const strip=document.createElement("canvas");strip.width=width;strip.height=64;
  const sc=strip.getContext("2d",{willReadFrequently:true});if(!sc)throw Error("Could not prepare artwork detail strips.");
  for(let y=0;y<height;y+=64){
   const rows=Math.min(64,height-y);sc.clearRect(0,0,width,64);
   sc.drawImage(texture,0,-y,width,height);
   const dst=ctx.getImageData(0,y,width,rows),src=sc.getImageData(0,0,width,rows);
   applyArtworkDetailStrip(dst.data,src.data,width,height,y,weights,raster.width,raster.height,low,256,128);
   ctx.putImageData(dst,0,y);
   // Yield between chunks rather than blocking mobile interaction.
   await new Promise<void>(resolve=>setTimeout(resolve,0));
  }
 }
 // Render canonical rivers last so texture cannot obscure the network.
 ctx.save();ctx.beginPath();for(const ring of plan.landmasses)append(ring,true);ctx.clip("evenodd");
 ctx.strokeStyle=water;ctx.lineCap="round";ctx.lineJoin="round";ctx.lineWidth=Math.max(.9,height/480);
 for(const river of plan.rivers){path(river.pts,false);ctx.stroke();}
 ctx.restore();
 if(paper||style==="builtin:modern"||style==="builtin:topographic"){
  ctx.strokeStyle=paper?"rgba(77,59,37,.67)":"rgba(31,60,58,.62)";ctx.lineWidth=Math.max(.7,height/920);ctx.lineJoin="round";
  // Never draw projection-frame edges as coastlines.
  for(const ring of plan.landmasses){ctx.beginPath();for(let i=0;i<ring.length;i++){const a=ring[i],b=ring[(i+1)%ring.length];if((a[0]===b[0]&&(a[0]===0||a[0]===1))||(a[1]===b[1]&&(a[1]===0||a[1]===1)))continue;ctx.moveTo(a[0]*width,a[1]*height);ctx.lineTo(b[0]*width,b[1]*height);}ctx.stroke();}
 }
 return canvas;
}
