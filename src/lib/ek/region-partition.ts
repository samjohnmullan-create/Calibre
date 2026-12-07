import {pointInPolygon,type Pt} from "./geometry";
import {polygonArea} from "./landmass";
import {loreBoundary} from "./lore-drafts";
import type {Drainage,PlanningGrid} from "./geography-planning";
import {cellPoint} from "./geography-planning";

const EPS=1e-9;
const minus=(a:Pt,b:Pt):Pt=>[a[0]-b[0],a[1]-b[1]];
const cross=(a:Pt,b:Pt)=>a[0]*b[1]-a[1]*b[0];
const equal=(a:Pt,b:Pt)=>Math.hypot(a[0]-b[0],a[1]-b[1])<EPS;
const lerp=(a:Pt,b:Pt,t:number):Pt=>[a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t];
type Hit={path:number;edge:number;p:Pt};

/** Extend only the terminal tangents. Preserve every nonduplicate internal vertex. */
export function extendNaturalBoundary(points:Pt[]):Pt[]{
 if(points.length<2||points.length>80||points.some(p=>p.some(v=>!Number.isFinite(v)||v<0||v>1)))return [];
 const path=points.filter((p,i)=>i===0||!equal(p,points[i-1]));
 if(path.length<2)return [];
 const a=path[0],b=path[1],c=path[path.length-2],d=path[path.length-1];
 const da=minus(a,b),db=minus(d,c),la=Math.hypot(...da),lb=Math.hypot(...db);
 return [[a[0]+2*da[0]/la,a[1]+2*da[1]/la],...path,[d[0]+2*db[0]/lb,d[1]+2*db[1]/lb]];
}
/** Cut a single simple ring along a non-self-intersecting path crossing its boundary
 * exactly twice. Both children share the identical curved cut. Ambiguous coast
 * tangencies, collinear overlaps and paths leaving the parent are rejected. */
export function splitAlongPolyline(poly:Pt[],path:Pt[]):[Pt[],Pt[]]|null{
 if(poly.length<3||poly.length>400||path.length<2||path.length>82||path.some(p=>p.some(v=>!Number.isFinite(v))))return null;
 if(pointInPolygon(path[0],poly)||pointInPolygon(path[path.length-1],poly))return null;
 const hits:Hit[]=[];
 for(let i=0;i<path.length-1;i++){
  const a=path[i],b=path[i+1],r=minus(b,a);if(equal(a,b))continue;
  for(let j=0;j<poly.length;j++){
   const c=poly[j],d=poly[(j+1)%poly.length],s=minus(d,c),q=minus(c,a),den=cross(r,s);
   if(Math.abs(den)<EPS){
    if(Math.abs(cross(q,r))<EPS&&Math.max(Math.min(a[0],b[0]),Math.min(c[0],d[0]))<=Math.min(Math.max(a[0],b[0]),Math.max(c[0],d[0]))+EPS&&Math.max(Math.min(a[1],b[1]),Math.min(c[1],d[1]))<=Math.min(Math.max(a[1],b[1]),Math.max(c[1],d[1]))+EPS)return null;
    continue;
   }
   let t=cross(q,s)/den,u=cross(q,r)/den;
   if(t< -EPS||t>1+EPS||u< -EPS||u>1+EPS)continue;
   t=Math.max(0,Math.min(1,t));u=Math.max(0,Math.min(1,u));
   let edge=j+u;if(edge>=poly.length-EPS)edge=0;
   if(Math.abs(edge-Math.round(edge))<EPS)edge=Math.round(edge)%poly.length;
   const p=lerp(c,d,u);
   if(!hits.some(h=>Math.abs(h.path-(i+t))<EPS&&equal(h.p,p)))hits.push({path:i+t,edge,p});
  }
 }
 hits.sort((a,b)=>a.path-b.path);
 if(hits.length!==2||equal(hits[0].p,hits[1].p))return null;
 const [first,last]=hits;
 const inner=path.filter((_,i)=>i>first.path+EPS&&i<last.path-EPS);
 const cut=[first.p,...inner,last.p];
 if(cut.some((p,i)=>i>0&&equal(p,cut[i-1])))return null;
 if(inner.some(p=>!pointInPolygon(p,poly))||cut.slice(1).some((p,i)=>!pointInPolygon(lerp(cut[i],p,.5),poly)))return null;
 const arc=(a:Hit,b:Hit)=>{
  const out:Pt[]=[a.p];let end=b.edge;if(end<=a.edge+EPS)end+=poly.length;
  for(let i=Math.floor(a.edge)+1;i<end-EPS;i++){
   const pt=poly[i%poly.length];if(!equal(out[out.length-1],pt))out.push(pt);
  }
  if(!equal(out[out.length-1],b.p))out.push(b.p);
  return out;
 };
 const a=[...arc(first,last),...inner.slice().reverse()],b=[...arc(last,first),...inner];
 const A=loreBoundary("region",a,400),B=loreBoundary("region",b,400);
 if(!A||!B||Math.abs(polygonArea(A)+polygonArea(B)-polygonArea(poly))>1e-7)return null;
 return [A,B];
}
export type BasinSample={point:Pt;basin:number};
/** Bounded deterministic sample of cells draining to valid water or map-edge outlets.
 * Unresolved inland sinks are not treated as confirmed watersheds. */
export function watershedSamples(grid:PlanningGrid,drainage:Drainage):BasinSample[]{
 const stride=Math.max(1,Math.ceil(grid.land.length/1200)),samples:BasinSample[]=[];
 for(let i=0;i<grid.land.length;i+=stride){
  const root=drainage.basin[i];
  if(!grid.land[i]||root<0)continue;
  const edge=!grid.world&&(root%grid.width===0||root%grid.width===grid.width-1||root<grid.width||root>=grid.width*(grid.height-1));
  if(!drainage.coastal[root]&&!edge)continue;
  samples.push({point:cellPoint(grid,i),basin:root});
 }
 return samples;
}
/** Fraction of sampled cells on the minority side of a divided meaningful basin.
 * A bounded heuristic, not an exact vector watershed delineation. */
export function watershedFragmentation(samples:readonly BasinSample[],child:Pt[]):number{
 const counts=new Map<number,[number,number]>();
 for(const s of samples){const v=counts.get(s.basin)??[0,0];v[pointInPolygon(s.point,child)?0:1]++;counts.set(s.basin,v);}
 let divided=0,total=0;
 for(const [a,b] of counts.values()){if(a+b<3)continue;divided+=Math.min(a,b);total+=a+b;}
 return total?divided/total:0;
}
