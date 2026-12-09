import polygonClipping from "polygon-clipping";
import {bbox,type Pt} from "./geometry";
import {polygonArea} from "./landmass";
import {loreBoundary} from "./lore-drafts";
import {MAX_APPROVED_COASTLINE_VERTICES} from "./approved-coastlines";

export const MAX_BIOME_ZONE_VERTICES=400,MAX_BIOME_ZONE_TOTAL=2400;
type Poly=Pt[][];
const close=(r:Pt[]):Pt[]=>[...r,r[0]];
const open=(r:Pt[]):Pt[]=>r.length>1&&r[0][0]===r.at(-1)![0]&&r[0][1]===r.at(-1)![1]?r.slice(0,-1):r;
const rect=(a:number,b:number,c:number,d:number):Poly=>[close([[a,b],[c,b],[c,d],[a,d]])];
const overlaps=(a:ReturnType<typeof bbox>,b:ReturnType<typeof bbox>)=>a.x0<b.x1&&a.x1>b.x0&&a.y0<b.y1&&a.y1>b.y0;
/** Exact polygon intersection, including subtraction of inland water.
 * A lore zone remains a single editable area. If clipping leaves holes
 * or too many vertices, split inside the intersection and retain the
 * largest representable piece, never filling holes or bridging islands. */
export function clipBiomeProposalToDryLand(zone:Pt[],land:Pt[][],lakes:Pt[][]=[]):Pt[]|null{
 const valid=loreBoundary("biome",open(zone),MAX_BIOME_ZONE_VERTICES);if(!valid)return null;
 try{
  const bounds=bbox(valid),pieces:Pt[][]=[];
  const water:Poly[]=[];
  for(const lake of lakes){
   if(!overlaps(bounds,bbox(lake)))continue;
   const ring=loreBoundary("region",open(lake),MAX_APPROVED_COASTLINE_VERTICES);
   if(!ring)return null;
   water.push([close(ring)]);
  }
  function collect(poly:Poly,depth:number){
   if(!poly.length)return;
   const outline=open(poly[0]),candidate=poly.length===1?loreBoundary("biome",outline,MAX_BIOME_ZONE_VERTICES):undefined;
   if(candidate){pieces.push(candidate);return;}
   if(depth>=5||outline.length<3)return;
   const b=bbox(outline),hole=poly.length>1?bbox(open(poly[1])):b;
   const vertical=b.x1-b.x0>=b.y1-b.y0;
   const x=(hole.x0+hole.x1)/2,y=(hole.y0+hole.y1)/2;
   const halves=vertical?[rect(b.x0,b.y0,x,b.y1),rect(x,b.y0,b.x1,b.y1)]:[rect(b.x0,b.y0,b.x1,y),rect(b.x0,y,b.x1,b.y1)];
   for(const half of halves)for(const part of polygonClipping.intersection(poly,half))collect(part,depth+1);
  }
  for(const ring of land){
   if(!overlaps(bounds,bbox(ring))||!loreBoundary("region",ring,MAX_APPROVED_COASTLINE_VERTICES))continue;
   const intersection=polygonClipping.intersection([close(valid)],[close(ring)]);
   if(!intersection.length)continue;
   const dry=water.length?polygonClipping.difference(intersection,...water):intersection;
   for(const piece of dry)collect(piece,0);
  }
  return pieces.sort((a,b)=>polygonArea(b)-polygonArea(a))[0]??null;
 }catch{return null;}
}
export function clipBiomeProposalToLand(zone:Pt[],land:Pt[][]):Pt[]|null{
 return clipBiomeProposalToDryLand(zone,land);
}
