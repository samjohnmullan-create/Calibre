import type {WorldPlan} from "./world-plan";
import {plannedLandMask} from "./world-geography";
import {visualCoastDistances} from "./atlas-environment-style";

/** Appearance only: exact authored polygons remain authoritative for lore,
 * climate queries and map overlays. Ocean/lake edges do not trigger a fade. */
export type BiomeBlendField={labels:Uint8Array;kinds:string[];distance:Uint8Array;bands:Float32Array};
const clamp=(v:number)=>Math.max(0,Math.min(1,v));
const smooth=(v:number)=>{v=clamp(v);return v*v*(3-2*v);};
export function biomeBlendField(plan:Pick<WorldPlan,"biomes">,dry:Uint8Array,w:number,h:number,fantasy:boolean,wrap=true):BiomeBlendField{
 if(dry.length!==w*h||w*h>1048576||w<2||h<2)throw Error("Invalid biome blend raster.");
 const labels=new Uint8Array(dry.length),distance=new Uint8Array(dry.length),kinds=[""];
 for(const z of plan.biomes.filter(z=>z.fantasy===fantasy)){
  let id=kinds.indexOf(z.kind,1);
  if(id<0){id=kinds.length;if(id>=255)break;kinds.push(z.kind);}
  const mask=plannedLandMask({landmasses:[z.pts],lakes:[]},w,h);
  // First-zone priority; adjacent polygons of one biome have no seam.
  for(let i=0;i<labels.length;i++)if(dry[i]&&mask[i]&&!labels[i])labels[i]=id;
 }
 const bands=new Float32Array(kinds.length),counts=new Uint32Array(kinds.length);
 if(kinds.length===1)return {labels,kinds,distance,bands};
 const cap=Math.max(1.5,Math.max(w,h)*.025);
 for(let i=0;i<labels.length;i++)if(dry[i])counts[labels[i]]++;
 bands[0]=cap;
 for(let j=1;j<bands.length;j++)bands[j]=Math.max(.6,Math.min(cap,Math.sqrt(counts[j])*.19));
 const q=new Int32Array(labels.length),limit=Math.min(254,Math.ceil(cap*1.5)+2);
 let tail=0;
 const neighbors=(i:number,visit:(j:number)=>void)=>{
  const x=i%w;
  if(x>0)visit(i-1);else if(wrap)visit(i+w-1);
  if(x<w-1)visit(i+1);else if(wrap)visit(i-w+1);
  if(i>=w)visit(i-w);
  if(i+w<labels.length)visit(i+w);
 };
 // Seed only transitions between two dry-land materials.
 for(let i=0;i<labels.length;i++)if(dry[i]){
  let edge=false;neighbors(i,j=>{if(dry[j]&&labels[j]!==labels[i])edge=true;});
  if(edge){distance[i]=1;q[tail++]=i;}
 }
 for(let k=0;k<tail;k++){
  const i=q[k],d=distance[i];if(d>=limit)continue;
  neighbors(i,j=>{if(dry[j]&&labels[j]===labels[i]&&!distance[j]){distance[j]=d+1;q[tail++]=j;}});
 }
 // Adapt the fade to the actual interior so small zones retain their core.
 const maxDepth=new Uint8Array(kinds.length),hasCore=new Uint8Array(kinds.length);
 for(let i=0;i<labels.length;i++)if(labels[i]){
  const id=labels[i];if(!distance[i])hasCore[id]=1;else maxDepth[id]=Math.max(maxDepth[id],distance[i]);
 }
 for(let j=1;j<bands.length;j++)if(!hasCore[j]&&maxDepth[j])bands[j]=Math.max(.5,Math.min(bands[j],(maxDepth[j]-.5)*.75));
 return {labels,kinds,distance,bands};
}
export function biomeColorWeight(field:BiomeBlendField,i:number,variation=0){
 const label=field.labels[i];if(!label)return 0;
 const d=field.distance[i];if(!d)return 1;
 const band=field.bands[label]*Math.max(.65,Math.min(1.35,1+variation*.35));
 return smooth((d-.5)/band);
}
export function biomeTransitionNoise(x:number,y:number,w:number,h:number,seed:number){
 const a=(x+.5)*2*Math.PI/w,b=(y+.5)*Math.PI/h,p=(seed%997)/997*2*Math.PI;
 return .58*Math.sin(13*a+7*b+p)*Math.cos(5*a-11*b)+.42*Math.sin(37*a-19*b+p)*Math.cos(23*a+13*b);
}

/** Optional saved-artwork refinement: a bounded chroma overlay. The browser
 * preserves original luminance (relief and detail) and applies it only at
 * internal biome borders. No AI call or canonical geometry changes. */
export function biomeArtworkEdgeOverlay(plan:WorldPlan,pixels:Uint8ClampedArray,w:number,h:number){
 if(pixels.length!==w*h*4)throw Error("Invalid biome artwork raster.");
 const dry=plannedLandMask(plan,w,h),normal=biomeBlendField(plan,dry,w,h,false),fantasy=biomeBlendField(plan,dry,w,h,true);
 const coast=visualCoastDistances(dry,w,h,0),eligible=new Uint8Array(dry.length),rgba=new Uint8ClampedArray(pixels.length);
 const cap=Math.max(2,Math.round(w*.018)),seed=plan.coastlineSeed??plan.geology?.seed??2718;
 // Exclude marine blue/cyan and pale snow/rock, but not purple vegetation.
 for(let i=0;i<dry.length;i++)if(dry[i]&&(coast[i]>2||coast[i]===-1)&&pixels[4*i+3]>=250){
  const r=pixels[4*i],g=pixels[4*i+1],b=pixels[4*i+2],range=Math.max(r,g,b)-Math.min(r,g,b);
  if(!(g>=r+5&&b>=r+14&&b>=g-24)&&!(range<25&&Math.min(r,g,b)>125))eligible[i]=1;
 }
 // Protect planned watercourses as well as their colours.
 for(const river of plan.rivers)for(let j=1;j<river.pts.length;j++){
  const a=river.pts[j-1],b=river.pts[j],steps=Math.max(1,Math.ceil(Math.hypot((b[0]-a[0])*w,(b[1]-a[1])*h)*2));
  for(let k=0;k<=steps;k++){
   const x=Math.min(w-1,Math.max(0,Math.floor((a[0]+(b[0]-a[0])*k/steps)*w))),y=Math.min(h-1,Math.max(0,Math.floor((a[1]+(b[1]-a[1])*k/steps)*h)));
   for(let dy=-1;dy<=1;dy++)for(let dx=-1;dx<=1;dx++)if(y+dy>=0&&y+dy<h)eligible[(y+dy)*w+(x+dx+w)%w]=0;
  }
 }
 // Masked summed-area colour averages. Longitude wraps at the globe seam.
 const stride=w+1,size=stride*(h+1),sums=Array.from({length:4},()=>new Uint32Array(size));
 for(let y=0;y<h;y++){
  const row=[0,0,0,0];
  for(let x=0;x<w;x++){
   const i=y*w+x,p=(y+1)*stride+x+1;
   if(eligible[i]){row[0]++;for(let c=0;c<3;c++)row[c+1]+=pixels[4*i+c];}
   for(let c=0;c<4;c++)sums[c][p]=sums[c][p-stride]+row[c];
  }
 }
 const rect=(c:number,x0:number,y0:number,x1:number,y1:number)=>{const s=sums[c];return s[y1*stride+x1]-s[y0*stride+x1]-s[y1*stride+x0]+s[y0*stride+x0];};
 const area=(c:number,x0:number,y0:number,x1:number,y1:number)=>{
  if(x0<0)return rect(c,0,y0,x1,y1)+rect(c,w+x0,y0,w,y1);
  if(x1>w)return rect(c,x0,y0,w,y1)+rect(c,0,y0,x1-w,y1);
  return rect(c,x0,y0,x1,y1);
 };
 let changed=0;
 for(let i=0;i<dry.length;i++)if(eligible[i]&&(normal.distance[i]||fantasy.distance[i])){
  const x=i%w,y=Math.floor(i/w),variation=biomeTransitionNoise(x,y,w,h,seed);
  const influence=(field:BiomeBlendField)=>{
   const d=field.distance[i];if(!d)return 0;
   const band=Math.max(1,Math.min(cap,field.bands[field.labels[i]]))*(1+variation*.25);
   return 1-smooth((d-.5)/band);
  };
  const strength=Math.max(influence(normal),influence(fantasy));if(strength<=.015)continue;
  const radius=Math.max(1,Math.min(Math.floor((w-1)/2),Math.round(cap*(.8+variation*.2)))),x0=x-radius,x1=x+radius+1,y0=Math.max(0,y-radius),y1=Math.min(h,y+radius+1);
  const n=area(0,x0,y0,x1,y1);if(n<3)continue;
  const k=4*i;
  for(let c=0;c<3;c++)rgba[k+c]=Math.round(area(c+1,x0,y0,x1,y1)/n);
  rgba[k+3]=Math.round(strength*255);changed++;
 }
 return {rgba,changed};
}
