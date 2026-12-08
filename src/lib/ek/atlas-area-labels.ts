import {bbox,centroid,pointInPolygon,type Pt} from "./geometry";
export type AreaLabelCandidate={id:string;name:string;geometry:Pt[];proposal:boolean;selected:boolean};
export type AreaLabelPlacement={point:Pt;fontSize:number};
type Box={x0:number;y0:number;x1:number;y1:number};
const overlap=(a:Box,b:Box)=>a.x0<b.x1&&a.x1>b.x0&&a.y0<b.y1&&a.y1>b.y0;
function clearance(p:Pt,ring:Pt[],w:number,h:number){
 let best=Infinity;
 for(let i=0;i<ring.length;i++){
  const a=ring[i],b=ring[(i+1)%ring.length],dx=(b[0]-a[0])*w,dy=(b[1]-a[1])*h,x=(p[0]-a[0])*w,y=(p[1]-a[1])*h,t=Math.max(0,Math.min(1,(x*dx+y*dy)/(dx*dx+dy*dy||1)));
  best=Math.min(best,Math.hypot(x-t*dx,y-t*dy));
 }
 return best;
}
/** Screen-space label fitting. Prefer authored names to numbered drafts;
 * select a point inside a concave shape rather than averaging vertices.
 * Keep the selected feature legible, even if too small to fit a normal label. */
export function placeAtlasAreaLabels(candidates:AreaLabelCandidate[],w:number,h:number){
 const result=new Map<string,AreaLabelPlacement>();
 if(!(w>0&&h>0))return result;
 const occupied:Box[]=[];
 const ordered=candidates.filter(c=>c.name&&c.geometry.length>=3).map(c=>({c,b:bbox(c.geometry)})).sort((a,b)=>Number(b.c.selected)-Number(a.c.selected)||Number(a.c.proposal)-Number(b.c.proposal)||((b.b.x1-b.b.x0)*(b.b.y1-b.b.y0)-(a.b.x1-a.b.x0)*(a.b.y1-a.b.y0))||a.c.id.localeCompare(b.c.id)).slice(0,150);
 for(const {c,b} of ordered){
  const fontSize=c.selected?14:c.proposal?11:12,tw=Math.max(18,Array.from(c.name).length*fontSize*.61)+6,th=fontSize+5;
  if(!c.selected&&((b.x1-b.x0)*w<tw||(b.y1-b.y0)*h<th))continue;
  const points:Pt[]=[centroid(c.geometry),[(b.x0+b.x1)/2,(b.y0+b.y1)/2]];
  for(let y=1;y<8;y++)for(let x=1;x<8;x++)points.push([b.x0+(b.x1-b.x0)*x/8,b.y0+(b.y1-b.y0)*y/8]);
  const ranked=points.filter(p=>pointInPolygon(p,c.geometry)).map(p=>({p,clear:clearance(p,c.geometry,w,h)})).sort((a,b)=>b.clear-a.clear);
  for(const {p} of ranked){
   const box={x0:p[0]*w-tw/2,y0:p[1]*h-th/2,x1:p[0]*w+tw/2,y1:p[1]*h+th/2};
   if(!c.selected){
    if(occupied.some(r=>overlap(r,box)))continue;
    const corners:Pt[]=[[box.x0/w,box.y0/h],[box.x1/w,box.y0/h],[box.x1/w,box.y1/h],[box.x0/w,box.y1/h]];
    if(!corners.every(q=>pointInPolygon(q,c.geometry)))continue;
   }
   occupied.push(box);result.set(c.id,{point:p,fontSize});break;
  }
 }
 return result;
}
