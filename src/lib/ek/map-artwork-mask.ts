import {isWater} from "./landmass";
/** Classify strongly marine colours first. On a blue/cyan-water artwork,
 * extend only through adjacent muted marine colours. This retains shaded
 * oceans without treating olive and sage vegetation as water. Neither
 * threshold nor flood traversal uses the approved geography. */
export function artworkLandMask(rgba:Uint8ClampedArray|number[],w:number,h:number){
 if(w<1||h<1||rgba.length!==w*h*4)throw Error("Invalid artwork raster.");
 const blue=new Uint8Array(w*h),weak=new Uint8Array(w*h);let blueCount=0,opaque=0;
 for(let i=0;i<blue.length;i++){
  const k=i*4,r=rgba[k],g=rgba[k+1],b=rgba[k+2];if(rgba[k+3]<128)continue;
  opaque++;
  // Snow, glacier-covered terrain and cool grey rock often have a blue
  // cast. A small RGB difference alone is not strong marine evidence.
  // Stop both ocean seeding and flood growth through these low-chroma
  // surfaces, independently of the approved geographic mask. Saturated
  // turquoise shelves and darker blue water remain marine candidates.
  const lo=Math.min(r,g,b),hi=Math.max(r,g,b),range=hi-lo;
  const snowySurface=lo>=100&&range<=80&&range<=hi*.28&&b>=g-12;
  if(snowySurface)continue;
  if((b>r+18&&b+10>=g)||(g>r+18&&b>r+18&&b>=g-24)){blue[i]=1;blueCount++;}
  if(g>=r+4&&b>=r-12&&b>=g-24)weak[i]=1;
 }
 const naturalOcean=blueCount>=Math.max(1,opaque*.15);
 if(naturalOcean){
  const q=new Int32Array(w*h);let n=0;
  for(let i=0;i<blue.length;i++)if(blue[i])q[n++]=i;
  for(let k=0;k<n;k++){
   const i=q[k],x=i%w,y=Math.floor(i/w);
   for(const j of [x>0?i-1:-1,x<w-1?i+1:-1,y>0?i-w:-1,y<h-1?i+w:-1]){
    if(j>=0&&weak[j]&&!blue[j]){blue[j]=1;q[n++]=j;}
   }
  }
 }
 return Uint8Array.from(blue,(marine,i)=>{
  const k=i*4;if(rgba[k+3]<128)return 0;
  return Number(!(naturalOcean?marine:isWater(rgba[k],rgba[k+1],rgba[k+2])));
 });
}
/** Floating polar ice is not permanent land. Extend recognition slightly
 * beyond the schematic annual ice line for pale, near-neutral pixels
 * within a bounded polar cap. Never erase approved permanent polar land,
 * warm-coloured land, or any nonpolar terrain based on expected geometry. */
export function correctFloatingPolarIce(mask:Uint8Array,pixels:Uint8ClampedArray,w:number,h:number,mainland:Uint8Array,poles:{north:string;south:string},iceAt:(x:number,y:number)=>boolean){
 if(mask.length!==w*h||mainland.length!==mask.length||pixels.length!==mask.length*4)throw Error("Invalid polar artwork raster.");
 for(let i=0;i<mask.length;i++){
  if(mainland[i]||!mask[i])continue;
  const x=(i%w+.5)/w,y=(Math.floor(i/w)+.5)/h,r=pixels[i*4],g=pixels[i*4+1],b=pixels[i*4+2],min=Math.min(r,g,b),range=Math.max(r,g,b)-min;
  const cap=(poles.north==="ice"&&y<.12)||(poles.south==="ice"&&1-y<.12);
  if(iceAt(x,y)&&min>155&&b>=r-10&&range<95||cap&&min>170&&range<60&&b>=r-25)mask[i]=0;
 }
 return mask;
}
