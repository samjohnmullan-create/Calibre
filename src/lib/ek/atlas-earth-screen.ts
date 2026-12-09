import type {ApprovedCoastlines} from "./approved-coastlines";
import {plannedLandMask} from "./world-geography";
/** Coarse public-domain Natural Earth low-resolution land, dissolved from
 * country geometries and sampled at 5° cell centres. It is a rejection
 * reference ONLY; never include it in an image prompt or generation guide.
 * https://www.naturalearthdata.com/about/terms-of-use/ */
export const EARTH_W=72,EARTH_H=36;
const rows=[
"000000000000000000",
"00001f1f0000000000",
"000833ff0180000000",
"001eb87f00022ffc80",
"9fffd67801f3ffffff",
"1fffda2007fffffffe",
"0c7f870012ffffff18",
"003fff8037ffffff90",
"000ffe001fffffff80",
"001ffc003acdfffc80",
"001ff80030fdfff400",
"0007f0003e9ffff000",
"000790007ffdfff000",
"000100007fef3fe000",
"0000c0007ffe198000",
"000000007ff810c000",
"00000f007ffc000800",
"00000fc003f800b000",
"00000fe003f000a100",
"00000ff801f0006080",
"000007f001f0000280",
"000003f003f4000f80",
"000003f001e4001fc0",
"000003c001e0001fe0",
"000003c000c00019c0",
"0000078000000000c0",
"000006000000000042",
"000006000000000000",
"000004000000000000",
"000000000000000000",
"000000000000000000",
"0000020000030fff80",
"000001007ffffffffc",
"0ffff803fffffffff8",
"07ffff7ffffffffff8",
"ffffffffffffffffff",
];
export function earthLandMask(){
 return Uint8Array.from({length:EARTH_W*EARTH_H},(_,i)=>{
  const x=i%EARTH_W,y=Math.floor(i/EARTH_W);
  return (parseInt(rows[y][Math.floor(x/4)],16)>>(3-x%4))&1;
 });
}
export const EARTH_REJECTION_OVERLAP=.70;
/** Land IoU over the nonpolar map, tested across every longitude shift,
 * east/west and north/south mirroring, and modest latitude displacement.
 * A high score rejects obvious copies, not every possible resemblance.
 * Ignore polar caps, because legitimate invented polar continents are common. */
export function earthSilhouetteOverlap(mask:Uint8Array,width:number,height:number){
 if(mask.length!==width*height||width<32||height<16)throw Error("Invalid Earth-screen raster.");
 const candidate=new Uint8Array(EARTH_W*EARTH_H);
 for(let y=0;y<EARTH_H;y++)for(let x=0;x<EARTH_W;x++)candidate[y*EARTH_W+x]=mask[Math.floor((y+.5)*height/EARTH_H)*width+Math.floor((x+.5)*width/EARTH_W)]?1:0;
 const earth=earthLandMask();
 let best=0;
 for(const flip of [false,true])for(const mirror of [false,true])for(let dy=-2;dy<=2;dy++)for(let dx=0;dx<EARTH_W;dx++){
  let intersection=0,union=0;
  for(let y=4;y<EARTH_H-4;y++){
   const ry=flip?EARTH_H-1-y-dy:y+dy;
   for(let x=0;x<EARTH_W;x++){
    const tx=(x+dx)%EARTH_W,rx=mirror?EARTH_W-1-tx:tx,a=candidate[y*EARTH_W+x],b=earth[ry*EARTH_W+rx];
    if(a&&b)intersection++;
    if(a||b)union++;
   }
  }
  const score=intersection/Math.max(1,union);if(score>best)best=score;
  if(best>=.999)return best;
 }
 return best;
}
export function assertNotEarthSilhouette(mask:Uint8Array,width:number,height:number){
 const overlap=earthSilhouetteOverlap(mask,width,height);
 if(overlap>=EARTH_REJECTION_OVERLAP)throw Error("This silhouette resembles Earth's existing continents ("+Math.round(overlap*100)+"% land-shape overlap). Generate a genuinely original silhouette with a different world direction.");
 return overlap;
}
export function assertOriginalImageCoastline(coast:ApprovedCoastlines){
 if(coast.proceduralSeed!==undefined)return;
 const mask=plannedLandMask({landmasses:coast.rings,lakes:[]},EARTH_W,EARTH_H);
 assertNotEarthSilhouette(mask,EARTH_W,EARTH_H);
}
