import {isWater} from "./landmass";
/** The legacy detector also recognizes muted parchment seas. Its third
 * colour rule overlaps olive, sage and green forest colours. For maps
 * with a substantial clearly blue/cyan ocean palette, use the marine
 * colour rules only; don't count ordinary vegetation as water. The
 * decision uses image colours, never the expected land mask or overlap. */
export function artworkLandMask(rgba:Uint8ClampedArray|number[],w:number,h:number){
 if(w<1||h<1||rgba.length!==w*h*4)throw Error("Invalid artwork raster.");
 const blue=new Uint8Array(w*h);let blueCount=0,opaque=0;
 for(let i=0;i<blue.length;i++){
  const k=i*4,r=rgba[k],g=rgba[k+1],b=rgba[k+2];if(rgba[k+3]<128)continue;
  opaque++;
  if((b>r+18&&b+10>=g)||(g>r+18&&b>r+18&&b>=g-24)){blue[i]=1;blueCount++;}
 }
 const naturalOcean=blueCount>=Math.max(1,opaque*.15);
 return Uint8Array.from(blue,(marine,i)=>{
  const k=i*4;if(rgba[k+3]<128)return 0;
  return Number(!(naturalOcean?marine:isWater(rgba[k],rgba[k+1],rgba[k+2])));
 });
}
