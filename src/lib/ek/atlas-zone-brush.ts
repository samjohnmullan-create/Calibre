import polygonClipping from 'polygon-clipping';
import {bbox,type Pt} from './geometry';
import {polygonArea} from './atlas-render-blueprint';
export type ZoneBrushStroke={points:Pt[];width:number};
type Poly=Pt[][];
type Multi=Poly[];
const close=(p:Pt[]):Pt[]=>[...p,p[0]];
const open=(p:Pt[]):Pt[]=>p.slice(0,-1);
const box=(x0:number,y0:number,x1:number,y1:number):Poly=>[close([[x0,y0],[x1,y0],[x1,y1],[x0,y1]])];
/** Convert round, physical-aspect brush strokes into the existing registered
 * simple polygon format. Union overlapping marks; never fill an unpainted hole. */
export function zoneBrushRings(strokes:readonly ZoneBrushStroke[],w:number,h:number):Pt[][]{
 if(!(w>0&&h>0)||!strokes.length)return [];
 const pieces:Poly[]=[];
 for(const {points,width} of strokes){
  if(!points.length||!Number.isFinite(width)||width<=0)continue;
  const r=width*Math.min(w,h)/2;
  for(let i=0;i<points.length;i++){
   const p=points[i];
   pieces.push([close(Array.from({length:16},(_,j):Pt=>[p[0]+Math.cos(j*Math.PI/8)*r/w,p[1]+Math.sin(j*Math.PI/8)*r/h]))]);
   if(!i)continue;
   const a=points[i-1],dx=(p[0]-a[0])*w,dy=(p[1]-a[1])*h,len=Math.hypot(dx,dy);if(!len)continue;
   const x=-dy*r/(len*w),y=dx*r/(len*h);
   pieces.push([close([[a[0]+x,a[1]+y],[p[0]+x,p[1]+y],[p[0]-x,p[1]-y],[a[0]-x,a[1]-y]])]);
  }
 }
 if(!pieces.length)return [];
 let groups:Multi[]=pieces.map(p=>[p]);
 while(groups.length>1){const next:Multi[]=[];for(let i=0;i<groups.length;i+=32){const g=groups.slice(i,i+32);next.push(g.length===1?g[0]:polygonClipping.union(g[0],...g.slice(1)));}groups=next;}
 const clipped=polygonClipping.intersection(groups[0],box(0,0,1,1));
 function decompose(p:Poly,depth=0):Pt[][]{
  const ring=open(p[0]);if(p.length===1&&ring.length<=128)return polygonArea(ring)>1e-12?[ring]:[];
  if(depth>=10)throw Error('Painted zone is too complex. Save smaller groups of strokes.');
  const b=bbox(ring),hole=p.length>1?bbox(open(p[1])):b;
  const x=(hole.x0+hole.x1)/2,y=(hole.y0+hole.y1)/2;
  const vertical=b.x1-b.x0>=b.y1-b.y0;
  const halves=vertical?[box(b.x0,b.y0,x,b.y1),box(x,b.y0,b.x1,b.y1)]:[box(b.x0,b.y0,b.x1,y),box(b.x0,y,b.x1,b.y1)];
  return halves.flatMap(half=>polygonClipping.intersection(p,half).flatMap(q=>decompose(q,depth+1)));
 }
 const rings=clipped.flatMap(p=>decompose(p));
 if(rings.length>40)throw Error('Painted zone has too many separate pieces. Save fewer strokes at a time.');
 return rings;
}
