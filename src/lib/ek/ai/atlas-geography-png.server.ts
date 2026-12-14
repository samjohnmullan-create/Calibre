import {deflateSync} from "node:zlib";
import type {WorldPlan} from "../world-plan";
import {physicalGrid,plannedLandMask} from "../world-geography";
import {physicalTerrainPixels,TERRAIN_LAND_RGB,TERRAIN_WATER_RGB} from "../physical-terrain-colors";
import {modelOceanDepths,oceanDepthColor} from "../world-geology";
import {NATURAL_BIOMES,FANTASY_BIOMES,isHexColor} from "../climate";
import {biomeBlendField,biomeColorWeight,biomeTransitionNoise} from "../atlas-biome-blend";
import {polarIceAt,POLAR_ICE_RGB} from "../polar-settings";
const crcTable=Uint32Array.from({length:256},(_,n)=>{let c=n;for(let i=0;i<8;i++)c=(c&1)?0xedb88320^(c>>>1):c>>>1;return c>>>0;});
function chunk(type:string,data:Buffer){
 const tag=Buffer.from(type),length=Buffer.alloc(4),crc=Buffer.alloc(4);length.writeUInt32BE(data.length);
 let c=0xffffffff;for(const bytes of [tag,data])for(const b of bytes)c=crcTable[(c^b)&255]^(c>>>8);
 crc.writeUInt32BE((c^0xffffffff)>>>0);return Buffer.concat([length,tag,data,crc]);
}
export function encodeAtlasPng(width:number,height:number,rgba:Uint8ClampedArray){
 if(!Number.isInteger(width)||!Number.isInteger(height)||width<2||height<2||width*height>1048576||rgba.length!==width*height*4)throw Error("Invalid geography raster.");
 const header=Buffer.alloc(13);header.writeUInt32BE(width,0);header.writeUInt32BE(height,4);header[8]=8;header[9]=6;
 const rows=Buffer.alloc((width*4+1)*height);
 for(let y=0;y<height;y++)rows.set(rgba.subarray(y*width*4,(y+1)*width*4),y*(width*4+1)+1);
 return Buffer.concat([Buffer.from([137,80,78,71,13,10,26,10]),chunk("IHDR",header),chunk("IDAT",deflateSync(rows)),chunk("IEND",Buffer.alloc(0))]);
}
/** Same physical terrain and palette as the browser, with pixel-centre
 * coastline/lake rasterisation and watercourses sampled into the base guide. */
export function atlasGeographyRaster(plan:WorldPlan,aspect:number,world:boolean){
 if(!plan.landmasses?.length||!Number.isFinite(aspect)||aspect<.5||aspect>2)throw Error("Invalid world geography.");
 const width=Math.round(1024*Math.min(1,aspect)),height=Math.round(1024*Math.min(1,1/aspect));
 const g=physicalGrid(plan,aspect,world,plan.elevation.detail?256:128),terrain=physicalTerrainPixels(plan,g,world);
 const mainland=plannedLandMask({landmasses:plan.landmasses,lakes:[]},width,height),land=plannedLandMask(plan,width,height),ocean=modelOceanDepths(plan,aspect,world);
 const rgba=new Uint8ClampedArray(width*height*4);
 for(let y=0;y<height;y++)for(let x=0;x<width;x++){
  const i=y*width+x,tx=Math.min(g.width-1,Math.floor((x+.5)/width*g.width)),ty=Math.min(g.height-1,Math.floor((y+.5)/height*g.height)),t=ty*g.width+tx;
  let color:ArrayLike<number>=TERRAIN_WATER_RGB;
  if(land[i])color=g.land[t]?terrain.subarray(t*4,t*4+3):TERRAIN_LAND_RGB;
  else if(!mainland[i]&&ocean){
   const ox=Math.min(ocean.width-1,Math.floor((x+.5)/width*ocean.width)),oy=Math.min(ocean.height-1,Math.floor((y+.5)/height*ocean.height));
   color=oceanDepthColor(ocean.depthM[oy*ocean.width+ox]);
  }
  if(world&&!mainland[i]&&polarIceAt(plan.polarSettings,(x+.5)/width,(y+.5)/height))color=POLAR_ICE_RGB;
  rgba.set([color[0],color[1],color[2],255],4*i);
 }
 for(const fantasy of [false,true]){
  const field=biomeBlendField(plan,land,width,height,fantasy,world),seed=plan.coastlineSeed??plan.geology?.seed??2718;
  const colors=field.kinds.map(id=>{const c=plan.customBiomes?.find(b=>b.id===id)?.color??[...NATURAL_BIOMES,...FANTASY_BIOMES].find(b=>b.id===id)?.color;return isHexColor(c)?[1,3,5].map(n=>parseInt(c.slice(n,n+2),16)):null;});
  for(let i=0;i<land.length;i++){
   const color=colors[field.labels[i]];if(!land[i]||!color)continue;
   const alpha=(fantasy ? .85 : .38)*biomeColorWeight(field,i,field.distance[i]?biomeTransitionNoise(i%width,Math.floor(i/width),width,height,seed):0);
   for(let c=0;c<3;c++)rgba[4*i+c]=Math.round(rgba[4*i+c]*(1-alpha)+color[c]*alpha);
  }
 }
 for(const river of plan.rivers)for(let j=1;j<river.pts.length;j++){
  const a=river.pts[j-1],b=river.pts[j],dx=(b[0]-a[0])*width,dy=(b[1]-a[1])*height,steps=Math.max(1,Math.ceil(Math.hypot(dx,dy)*2));
  for(let k=0;k<=steps;k++){
   const x=Math.floor(a[0]*width+dx*k/steps),y=Math.floor(a[1]*height+dy*k/steps);
   for(const [ox,oy] of [[0,0],[1,0],[-1,0],[0,1],[0,-1]]){
    const xx=x+ox,yy=y+oy;if(xx<0||yy<0||xx>=width||yy>=height)continue;
    const i=yy*width+xx;if(mainland[i])rgba.set([...TERRAIN_WATER_RGB,255],4*i);
   }
  }
 }
 return {width,height,rgba};
}
export function atlasGeographyPng(plan:WorldPlan,aspect:number,world:boolean){
 const {width,height,rgba}=atlasGeographyRaster(plan,aspect,world);
 return encodeAtlasPng(width,height,rgba);
}
