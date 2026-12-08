import {bbox,pointInPolygon,type Pt} from "./geometry";
import {polygonArea} from "./landmass";
import type {WorldPlan} from "./world-plan";
const lerp=(a:Pt,b:Pt,t:number):Pt=>[a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t];
const round=(v:number)=>Math.round(v*1000000)/1000000;
function random(seed:number){let state=seed>>>0;return ()=>{state=(Math.imul(state,1664525)+1013904223)>>>0;return state/4294967296;};}
function distance(p:Pt,a:Pt,b:Pt){
 const dx=b[0]-a[0],dy=b[1]-a[1],t=Math.max(0,Math.min(1,((p[0]-a[0])*dx+(p[1]-a[1])*dy)/(dx*dx+dy*dy||1)));
 return Math.hypot(p[0]-a[0]-t*dx,p[1]-a[1]-t*dy);
}
function edgeDistance(p:Pt,ring:Pt[]){return ring.reduce((n,a,i)=>Math.min(n,distance(p,a,ring[(i+1)%ring.length])),Infinity);}
export type CoastProtection={point:Pt;inside:boolean;shore:boolean};
/** Protect actual feature points and sampled paths, not giant bounding boxes
 * that freeze an entire coast because a biome or ridge covers an interior. */
export function coastProtection(plan:WorldPlan,ring:Pt[]):CoastProtection[]{
 const b=bbox(ring),span=Math.min(b.x1-b.x0,b.y1-b.y0),near=Math.max(.0001,span*.008);
 const points:Pt[]=plan.elevation.peaks.map(p=>[p.x,p.y]);
 for(const shape of [...plan.rivers,...plan.lakes,...plan.elevation.ridges,...plan.elevation.plateaus]){
  for(let i=0;i<shape.pts.length;i++){
   const a=shape.pts[i];points.push(a);
   if(i)for(const t of [.25,.5,.75])points.push(lerp(shape.pts[i-1],a,t));
  }
 }
 return points.filter(p=>p[0]>=b.x0-near&&p[0]<=b.x1+near&&p[1]>=b.y0-near&&p[1]<=b.y1+near).flatMap(point=>{
  const d=edgeDistance(point,ring),inside=pointInPolygon(point,ring);
  return inside||d<=near?[{point,inside,shore:d<=near}]:[];
 });
}
export function preservesCoastFeatures(ring:Pt[],protectedPoints:CoastProtection[],span:number){
 return protectedPoints.every(p=>p.shore?edgeDistance(p.point,ring)<=Math.max(.0002,span*.012):!p.inside||pointInPolygon(p.point,ring));
}
/** Round sharp corners, then add unequal multiscale coast indentations.
 * A seed is local to the landmass. The input polygon is not mutated.
 * Coastlines remain vectors, never a raster outline or region-derived shape. */
export function organicFittedCoast(ring:Pt[],seed:number,strength:number,maxVertices:number,protectedPoints:CoastProtection[]):Pt[]{
 const n=ring.length;if(n<3||n>=maxVertices||strength<=0)return ring;
 const b=bbox(ring),span=Math.min(b.x1-b.x0,b.y1-b.y0);
 if(span<=0)return ring;
 const rng=random(seed),rounded:Pt[]=[];
 const keep=(p:Pt)=>p.some(v=>v<.006||v>.994)||protectedPoints.some(q=>q.shore&&Math.hypot(q.point[0]-p[0],q.point[1]-p[1])<span*.12);
 // Preserve shore anchors and meridian edges. Replace angular corners with
 // short rounded shoulders elsewhere, within the available vertex budget.
 for(let i=0;i<n;i++){
  const a=ring[(i+n-1)%n],p=ring[i],c=ring[(i+1)%n];
  const t=(.11+.12*rng())*strength;
  if(keep(p)||rounded.length+(n-i)+1>maxVertices)rounded.push(p);
  else rounded.push(lerp(p,a,t),lerp(p,c,t));
 }
 const output:Pt[]=[];
 for(let i=0;i<rounded.length;i++){
  const a=rounded[i],b=rounded[(i+1)%rounded.length],dx=b[0]-a[0],dy=b[1]-a[1],len=Math.hypot(dx,dy);
  output.push(a);
  const remaining=maxVertices-output.length-(rounded.length-i-1);
  if(remaining<1||len<span*.045||keep(a)&&keep(b)||protectedPoints.some(q=>q.shore&&distance(q.point,a,b)<span*.025))continue;
  const count=Math.min(remaining,len>span*.33?3:len>span*.14?2:1);
  const amplitude=Math.min(len*.22,span*.12,.025)*strength;
  const direction=rng()<.5?-1:1;
  for(let j=1;j<=count;j++){
   const t=j/(count+1),offset=amplitude*(j%2?direction:-direction)*(.35+.65*rng())*Math.sin(Math.PI*t);
   output.push([a[0]+dx*t-dy/len*offset,a[1]+dy*t+dx/len*offset]);
  }
 }
 return output.map(([x,y])=>[round(x),round(y)]);
}
export function acceptableCoastArea(candidate:Pt[],original:Pt[]){return Math.abs(polygonArea(candidate)-polygonArea(original))<=polygonArea(original)*.12;}
