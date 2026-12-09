import polygonClipping from "polygon-clipping";
import {bbox,type Pt} from "./geometry";
import {polygonArea} from "./landmass";
import {boundaryWithin,loreBoundary} from "./lore-drafts";
import {MAX_APPROVED_COASTLINE_VERTICES} from "./approved-coastlines";

type Poly=Pt[][];
type Multi=Poly[];
const close=(r:Pt[]):Pt[]=>[...r,r[0]];
const open=(r:Pt[]):Pt[]=>r.length>1&&r[0][0]===r.at(-1)![0]&&r[0][1]===r.at(-1)![1]?r.slice(0,-1):r;
const rect=(x0:number,y0:number,x1:number,y1:number):Poly=>[close([[x0,y0],[x1,y0],[x1,y1],[x0,y1]])];
const overlaps=(a:ReturnType<typeof bbox>,b:ReturnType<typeof bbox>)=>a.x0<b.x1&&a.x1>b.x0&&a.y0<b.y1&&a.y1>b.y0;
const area=(m:Multi)=>m.reduce((n,p)=>n+Math.max(0,polygonArea(open(p[0]))-p.slice(1).reduce((a,h)=>a+polygonArea(open(h)),0)),0);

/** Exact intersections can share an edge with the coastline to within
 * floating-point precision. Keep the strict existing test, then measure
 * actual outside area for numerical edge cases only. */
export function regionBoundaryWithin(child:Pt[],parent:Pt[]){
 if(boundaryWithin(child,parent))return true;
 if(!loreBoundary("region",child,MAX_APPROVED_COASTLINE_VERTICES)||!loreBoundary("region",parent,MAX_APPROVED_COASTLINE_VERTICES))return false;
 try{return area(polygonClipping.difference([close(child)],[close(parent)]))<=Math.min(1e-10,polygonArea(child)*1e-8);}catch{return false;}
}

/** Build the exact union of marked pixel rectangles. Horizontal runs are
 * merged vertically to keep clipping inputs compact. No raster erosion,
 * invented bridge, or contour smoothing can reassign another colour. */
function componentRectangles(indices:readonly number[],w:number,h:number){
 const mask=new Uint8Array(w*h);for(const i of indices)mask[i]=1;
 const out:Poly[]=[],active=new Map<string,{x0:number,x1:number,y0:number,y1:number}>();
 for(let y=0;y<=h;y++){
  const next=new Set<string>();
  if(y<h)for(let x=0;x<w;){
   if(!mask[y*w+x]){x++;continue;}
   const start=x;while(x<w&&mask[y*w+x])x++;
   const k=start+":"+x;next.add(k);
   const previous=active.get(k);
   if(previous)previous.y1=y+1;else active.set(k,{x0:start,x1:x,y0:y,y1:y+1});
  }
  for(const [k,r] of active)if(!next.has(k)){out.push(rect(r.x0/w,r.y0/h,r.x1/w,r.y1/h));active.delete(k);}
 }
 return out;
}
function unionRects(rects:Poly[]):Multi{
 if(!rects.length)return [];
 let groups:Multi[]=rects.map(p=>[p]);
 while(groups.length>1){
  const next:Multi[]=[];
  for(let i=0;i<groups.length;i+=64){
   const batch=groups.slice(i,i+64);
   next.push(batch.length===1?batch[0]:polygonClipping.union(batch[0],...batch.slice(1)));
  }
  groups=next;
 }
 return groups[0];
}

/** The editable map format supports simple polygons, not holes. Split
 * only along exact interior clipping lines and keep all valid pieces.
 * If a piece exceeds the per-feature limit, subdivide rather than
 * simplifying it across water or another region. */
function decompose(poly:Poly,depth=0):Pt[][]{
 if(!poly.length)return [];
 const outline=open(poly[0]);
 const candidate=poly.length===1?loreBoundary("region",outline,MAX_APPROVED_COASTLINE_VERTICES):undefined;
 if(candidate)return [candidate];
 if(depth>=6||outline.length<3)return [];
 const b=bbox(outline),hole=poly.length>1?bbox(open(poly[1])):b;
 const x=(hole.x0+hole.x1)/2,y=(hole.y0+hole.y1)/2;
 const axes=b.x1-b.x0>=b.y1-b.y0?[true,false]:[false,true];
 for(const vertical of axes){
  if(vertical?(x<=b.x0||x>=b.x1):(y<=b.y0||y>=b.y1))continue;
  const halves=vertical?[rect(b.x0,b.y0,x,b.y1),rect(x,b.y0,b.x1,b.y1)]:[rect(b.x0,b.y0,b.x1,y),rect(b.x0,y,b.x1,b.y1)];
  const pieces=halves.flatMap(half=>polygonClipping.intersection(poly,half).flatMap(p=>decompose(p,depth+1)));
  if(pieces.length)return pieces;
 }
 return [];
}
export function exactRegionComponent(indices:readonly number[],w:number,h:number,coasts:Pt[][]):Pt[][]{
 if(!indices.length)return [];
 const shapes=unionRects(componentRectangles(indices,w,h)),out:Pt[][]=[];
 for(const shape of shapes){
  const bounds=bbox(open(shape[0]));
  for(const coast of coasts){
   if(!overlaps(bounds,bbox(coast)))continue;
   try{
    const clipped=polygonClipping.intersection(shape,[close(coast)]);
    for(const p of clipped)for(const ring of decompose(p))if(regionBoundaryWithin(ring,coast))out.push(ring);
   }catch{/* Do not invent a boundary if this particular intersection fails. */}
  }
 }
 return out;
}
/** Conservative estimate of Postgres JSONB's textual size, including
 * separator spaces. Count punctuation inside strings too (overestimate). */
export function regionPayloadBytes(value:unknown){
 const json=JSON.stringify(value);
 return new TextEncoder().encode(json).length+(json.match(/[:,]/g)?.length??0);
}
