import polygonClipping from "polygon-clipping";
import type {Pt} from "./geometry";
import {polygonArea} from "./landmass";
import {loreBoundary} from "./lore-drafts";
/** A named biome proposal is one editable area in the existing workflow.
 * Intersect it with the final coast, retaining its largest contiguous part.
 * Do not fabricate a rectangle or silently turn disjoint islands into one polygon.
 * The full underlying plan is retained. Existing authored map features are unchanged. */
export function clipBiomeProposalToLand(zone:Pt[],land:Pt[][]):Pt[]|null{
 if(!loreBoundary("biome",zone,400))return null;
 try{
  const close=(p:Pt[])=>[...p,p[0]];
  const pieces:Pt[][]=[];
  for(const ring of land){
   if(!loreBoundary("region",ring,400))continue;
   const clipped=polygonClipping.intersection([close(zone)],[close(ring)]);
   for(const poly of clipped){
    // The map feature format cannot represent holes; skip such a component.
    if(poly.length!==1)continue;
    const outline=loreBoundary("biome",poly[0],400);
    if(outline)pieces.push(outline);
   }
  }
  return pieces.sort((a,b)=>polygonArea(b)-polygonArea(a))[0]??null;
 }catch{return null;}
}
