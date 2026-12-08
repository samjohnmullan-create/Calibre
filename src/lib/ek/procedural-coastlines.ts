import {bbox,pointInPolygon,type Pt} from "./geometry";
import {polygonArea} from "./landmass";
import {assertApprovedCoastlines,coastlineStats} from "./coastline-study";
import {approvedCoastlinesSchema} from "./approved-coastlines";
import {worldLandBalanceTarget,type LandBalance} from "./world-land-balance";
import type {PolarSettings} from "./polar-settings";
import type {WorldGeology} from "./world-plan";

export const MAX_PROCEDURAL_CONTINENTS=24;
export type ProceduralCoastlineSettings={
 seed:number;count:number;balance:LandBalance;poles:PolarSettings;
 composition:"organic"|"central"|"asymmetric"|"hemispheres";islands:WorldGeology["islandDensity"];
};
type Random=()=>number;
type Layout={major:Pt[][];secondary:Pt[][]};
const TAU=2*Math.PI;
function random(seed:number):Random{let n=seed>>>0;return ()=>{n=(n+0x6D2B79F5)|0;let t=Math.imul(n^n>>>15,1|n);t=t+Math.imul(t^t>>>7,61|t)^t;return ((t^t>>>14)>>>0)/4294967296;};}
const mean=(r:Pt[]):Pt=>[r.reduce((n,p)=>n+p[0],0)/r.length,r.reduce((n,p)=>n+p[1],0)/r.length];
const clamp=(v:number,a:number,b:number)=>Math.max(a,Math.min(b,v));
const cross=(a:Pt,b:Pt,c:Pt)=>(b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0]);
/** Cheap packing test. The final result always passes the shared stricter
 * topology, coverage and pole validation before it can be approved. */
function meet(a:Pt[],b:Pt[]){
 const aa=bbox(a),bb=bbox(b);if(aa.x1<bb.x0||bb.x1<aa.x0||aa.y1<bb.y0||bb.y1<aa.y0)return false;
 if(pointInPolygon(a[0],b)||pointInPolygon(b[0],a))return true;
 return a.some((p,i)=>b.some((r,j)=>{const q=a[(i+1)%a.length],s=b[(j+1)%b.length];return cross(p,q,r)*cross(p,q,s)<0&&cross(r,s,p)*cross(r,s,q)<0;}));
}
/** The pole itself is one point on a sphere. A land pole is represented by
 * one continuous cap, with matching coast height at x=0 and x=1. */
function cap(depth:number,south:boolean,rng:Random,available:number):Pt[]{
 const p=rng()*TAU,q=rng()*TAU,amplitude=Math.min(depth*.55,available/3);
 const r:Pt[]=[[0,south?1:0],[1,south?1:0]];
 const coast=(x:number)=>depth+amplitude*(.51*Math.sin(x*TAU+p)+.27*Math.sin(x*TAU*2+q)+.145*Math.sin(x*TAU*4+p)+.075*Math.sin(x*TAU*8+q));
 for(let i=48;i>=0;i--){const x=i/48,y=coast(i===48?0:x);r.push([x,south?1-y:y]);}
 return r;
}
/** Unequal, connected, star-shaped continents with independent multiscale
 * coastline perturbations, elongated axes and tilt in 2:1 map proportions.
 * This is generative vector geography, not a tectonic simulation. */
function form(rng:Random):Pt[]{
 const p=Array.from({length:6},()=>rng()*TAU),ratio=1.1+rng()*1.7,tilt=(rng()-.5)*2.3;
 return Array.from({length:60},(_,i):Pt=>{
  const t=i*TAU/60,r=1+.24*Math.sin(2*t+p[0])+.23*Math.sin(3*t+p[1])+.15*Math.sin(5*t+p[2])+.085*Math.sin(7*t+p[3])+.05*Math.sin(11*t+p[4])+.026*Math.sin(17*t+p[5]);
  const x=Math.cos(t)*r*Math.sqrt(ratio),y=Math.sin(t)*r/Math.sqrt(ratio);
  return [(x*Math.cos(tilt)-y*Math.sin(tilt))/2,x*Math.sin(tilt)+y*Math.cos(tilt)];
 });
}
function fit(ring:Pt[],target:number,w:number,h:number):Pt[]|null{
 const scale=Math.sqrt(target/polygonArea(ring));let r=ring.map(([x,y]):Pt=>[x*scale,y*scale]),b=bbox(r);
 const lo=(b.y1-b.y0)/h,hi=w/(b.x1-b.x0);if(lo>hi)return null;
 const k=clamp(1,lo,hi);r=r.map(([x,y]):Pt=>[x*k,y/k]);b=bbox(r);
 return r.map(([x,y])=>[x-(b.x0+b.x1)/2,y-(b.y0+b.y1)/2]);
}
function shares(n:number,composition:ProceduralCoastlineSettings["composition"],rng:Random){
 const exponent=composition==="central"?1.6:composition==="hemispheres" ? .85:composition==="asymmetric"?1.4:1.15;
 const v=Array.from({length:n},(_,i)=>(1+.2*rng())/(i+1)**exponent),sum=v.reduce((s,x)=>s+x,0);
 return v.map(x=>x/sum);
}
/** Ordinary ocean-rich layouts use independent organic outlines, not slots
 * or region subdivisions. Minor islands are best-effort and never counted
 * toward the requested major continent count. */
function local(target:number,n:number,lo:number,hi:number,polar:Pt[][],composition:ProceduralCoastlineSettings["composition"],islands:ProceduralCoastlineSettings["islands"],rng:Random):Layout|null{
 const gap=.012,minorCount=islands==="sparse"?0:islands==="archipelago"?Math.min(10,n+2):Math.min(3,Math.max(1,Math.round(n/3)));
 const minor=minorCount?target*(islands==="archipelago" ? .045:.018):0;
 for(let attempt=0;attempt<16;attempt++){
  const sizes=shares(n,composition,rng).map(w=>w*(target-minor));
  for(let i=0;i<minorCount;i++)sizes.push(minor/minorCount*(1+(.5-i/Math.max(1,minorCount-1))*.5));
  const placed=polar.slice(),major:Pt[][]=[],secondary:Pt[][]=[];let failed=false;
  for(let i=0;i<sizes.length;i++){
   let found:Pt[]|null=null;
   for(let trial=0;trial<80;trial++){
    const r=fit(form(rng),sizes[i],1-2*gap,hi-lo);if(!r)continue;
    const b=bbox(r),x0=gap-b.x0,x1=1-gap-b.x1,y0=lo-b.y0,y1=hi-b.y1;
    if(x0>x1||y0>y1)continue;
    let x=x0+rng()*(x1-x0),y=y0+rng()*(y1-y0);
    if(i===0&&composition==="central"){x=clamp(.5+(rng()-.5)*.16,x0,x1);y=clamp(.5+(rng()-.5)*.18,y0,y1);}
    else if(i<2&&composition==="hemispheres")y=clamp(i===0 ? .25 : .73,y0,y1);
    if(i>=n&&major.length){const p=mean(major[Math.floor(rng()*major.length)]),t=rng()*TAU,d=.04+rng()*.24;x=clamp(p[0]+Math.cos(t)*d/2,x0,x1);y=clamp(p[1]+Math.sin(t)*d,y0,y1);}
    const ring=r.map((p):Pt=>[p[0]+x,p[1]+y]),expanded=ring.map((p):Pt=>[x+1.04*(p[0]-x),y+1.04*(p[1]-y)]);
    if(placed.some(q=>meet(q,expanded)))continue;
    found=ring;break;
   }
   if(!found){if(i<n){failed=true;break;}continue;}
   placed.push(found);(i<n?major:secondary).push(found);
  }
  if(!failed)return {major,secondary};
 }
 return null;
}
// Clip a convex cell against a half-plane in the physical map coordinate
// system. Dense worlds use weighted irregular cells, not rectangular packing.
function cut(poly:Pt[],A:number,B:number,C:number):Pt[]{
 const out:Pt[]=[];
 for(let i=0;i<poly.length;i++){
  const a=poly[i],b=poly[(i+1)%poly.length],da=A*a[0]+B*a[1]-C,db=A*b[0]+B*b[1]-C;
  if(da<=0)out.push(a);
  if((da<0&&db>0)||(da>0&&db<0)){const t=da/(da-db);out.push([a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t]);}
 }
 return out;
}
function cells(sites:Pt[],weights:number[],lo:number,hi:number):Pt[][]{
 return sites.map(([x,y],i)=>{
  let poly:Pt[]=[[.012,lo],[.988,lo],[.988,hi],[.012,hi]];
  for(let j=0;j<sites.length&&poly.length;j++){
   if(i===j)continue;
   const [u,v]=sites[j],A=8*(u-x),B=2*(v-y),C=4*(u*u-x*x)+v*v-y*y+weights[i]-weights[j];poly=cut(poly,A,B,C);
  }
  return poly;
 });
}
function cellShape(cell:Pt[],rng:Random):Pt[]{
 const c=mean(cell),ph=Array.from({length:4},()=>rng()*TAU),angles=Array.from({length:48},(_,i)=>i*TAU/48);
 for(const p of cell){const t=(Math.atan2(p[1]-c[1],2*(p[0]-c[0]))+TAU)%TAU;if(angles.length<64&&angles.every(a=>Math.abs(a-t)>.012))angles.push(t);}
 angles.sort((a,b)=>a-b);
 return angles.map((t):Pt=>{
  const dx=Math.cos(t)/2,dy=Math.sin(t);let reach=Infinity;
  for(let j=0;j<cell.length;j++){
   const a=cell[j],b=cell[(j+1)%cell.length],nx=b[1]-a[1],ny=a[0]-b[0],den=nx*dx+ny*dy;
   if(den>1e-10)reach=Math.min(reach,(nx*(a[0]-c[0])+ny*(a[1]-c[1]))/den);
  }
  const k=.925+.033*Math.sin(3*t+ph[0])+.025*Math.sin(5*t+ph[1])+.012*Math.sin(9*t+ph[2])+.008*Math.sin(13*t+ph[3]);
  return [c[0]+dx*reach*k,c[1]+dy*reach*k];
 });
}
/** High land coverage is achieved by fitting inside disjoint, weighted
 * irregular cells; perturb coastlines INWARD to leave actual ocean corridors.
 * It does not split a previously accepted continent. */
function dense(target:number,n:number,lo:number,hi:number,composition:ProceduralCoastlineSettings["composition"],rng:Random):Layout|null{
 for(let attempt=0;attempt<12;attempt++){
  const sites:Pt[]=[];
  for(let i=0;i<n;i++){
   let best:Pt=[.5,(lo+hi)/2],dist=-Infinity;
   for(let j=0;j<96;j++){
    const p:Pt=[.03+rng()*.94,lo+(hi-lo)*(.05+.9*rng())];
    const d=sites.length?Math.min(...sites.map(s=>Math.hypot(2*(s[0]-p[0]),s[1]-p[1]))):composition==="central"?1-Math.hypot(2*(p[0]-.5),p[1]-(lo+hi)/2):rng();
    if(d>dist){dist=d;best=p;}
   }
   sites.push(best);
  }
  const weights=Array<number>(n).fill(0),proportions=shares(n,composition,rng),total=.976*(hi-lo);let cs=cells(sites,weights,lo,hi);
  for(let t=0;t<100;t++){
   const error=cs.map((p,i)=>total*proportions[i]-polygonArea(p));
   if(Math.max(...error.map(Math.abs))<.001)break;
   for(let i=0;i<n;i++)weights[i]+=error[i]*1.2;
   cs=cells(sites,weights,lo,hi);
  }
  if(cs.some(p=>p.length<3||polygonArea(p)<.0005))continue;
  const shapes=cs.map(p=>cellShape(p,rng)),max=shapes.reduce((s,r)=>s+polygonArea(r),0);
  if(max<target||!Number.isFinite(max))continue;
  const k=Math.sqrt(target/max);
  return {major:shapes.map(r=>{const c=mean(r);return r.map((p):Pt=>[c[0]+(p[0]-c[0])*k,c[1]+(p[1]-c[1])*k]);}),secondary:[]};
 }
 return null;
}
export function generateProceduralCoastlines(settings:ProceduralCoastlineSettings){
 const {count,poles,balance,composition,islands}=settings;
 if(!Number.isInteger(count)||count<1||count>MAX_PROCEDURAL_CONTINENTS)throw Error("Procedural layouts support 1–24 major continents. Choose an explicit continent count.");
 if(!Number.isInteger(settings.seed)||settings.seed<0||settings.seed>4294967295)throw Error("Use a valid unsigned 32-bit seed.");
 if(poles.north==="lore"||poles.south==="lore")throw Error("Choose an explicit north and south pole type for procedural geography.");
 const target=worldLandBalanceTarget(balance);
 if(!target)throw Error("Choose an explicit land/sea balance for procedural geography.");
 const capCount=Number(poles.north==="land")+Number(poles.south==="land"),n=count-capCount;
 if(n<0)throw Error("Each land pole counts as a continent. Increase the continent count or change a pole to ocean.");
 const rng=random(settings.seed);
 // Leave a small land budget margin below the target for later inland lakes.
 // Dense worlds are generated at the target, not by accepting an undersized layout.
 for(let retry=0;retry<4;retry++){
  const fill=target.aim,depth=n===0?fill/capCount:Math.min(.11,fill*.22/Math.max(1,capCount)),polar:Pt[][]=[];
  const available=1-depth*capCount;
  if(poles.north==="land")polar.push(cap(depth,false,rng,available));
  if(poles.south==="land")polar.push(cap(depth,true,rng,available));
  const north=polar.find(r=>r[0][1]===0),south=polar.find(r=>r[0][1]===1);
  const lo=north?bbox(north).y1+.008:.012,hi=south?bbox(south).y0-.008:.988,rest=fill-polar.reduce((a,r)=>a+polygonArea(r),0);
  let method:"organic"|"dense"|"polar"="organic",layout:Layout|null;
  if(!n){layout={major:[],secondary:[]};method="polar";}
  else if(rest<=0||hi<=lo)continue;
  else {layout=fill<=.48?local(rest,n,lo,hi,polar,composition,islands,rng):null;if(!layout){layout=dense(rest,n,lo,hi,composition,rng);method="dense";}}
  if(!layout)continue;
  const rings=[...polar,...layout.major,...layout.secondary].map(r=>r.map(([x,y]):Pt=>[Math.round(x*1000000)/1000000,Math.round(y*1000000)/1000000]));
  try{
   const approved=approvedCoastlinesSchema.parse({version:1,rings,poles,proceduralSeed:settings.seed});
   const coverage=assertApprovedCoastlines(approved,balance),stats=coastlineStats(rings);
   if(Math.abs(coverage-fill)>.035||polar.length+layout.major.length!==count)continue;
   return {approved,...stats,majorCount:count,secondaryCount:layout.secondary.length,method};
  }catch{/* The caller receives only a fully validated coastline. */}
 }
 throw Error("No valid procedural layout fit these settings. Try another seed or change the continent count and polar settings.");
}
