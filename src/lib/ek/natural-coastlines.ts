import type {Pt} from "./geometry";
import {sphericalMask,traceSphericalMask,simplifySphericalRing,sphericalComponents} from "./spherical-crust";
import {plannedLandMask} from "./world-geography";
import {approvedCoastlinesSchema,MAX_APPROVED_COASTLINE_RINGS,PROCEDURAL_COASTLINE_VERTICES,PROCEDURAL_COASTLINE_TOTAL} from "./approved-coastlines";
import {assertApprovedCoastlines,coastlineStats} from "./coastline-study";
import {loreBoundary} from "./lore-drafts";
import type {ProceduralCoastlineSettings} from "./procedural-coastlines";
const W=384,H=192;
export function generateNaturalCoastlines(settings:ProceduralCoastlineSettings){
 if(!Number.isInteger(settings.seed)||settings.seed<0||settings.seed>4294967295)throw Error("Use a valid unsigned 32-bit seed.");
 if(!Number.isInteger(settings.count)||settings.count<1||settings.count>24)throw Error("Choose 1–24 requested major continents.");
 if(settings.balance==="lore"||settings.poles.north==="lore"||settings.poles.south==="lore")throw Error("Choose an explicit land/sea balance and both pole types for natural geography.");
 if(settings.count<Number(settings.poles.north==="land")+Number(settings.poles.south==="land"))throw Error("Land poles count as continents. Increase the requested count or change a pole.");
 let best:ReturnType<typeof candidate>|undefined,bestScore=Infinity;
 // A handful of bounded candidates. Exact count is a preference for
 // continuous geography; rejecting all but a forced count causes packing artifacts.
 for(let i=0;i<5;i++){
  const seed=(settings.seed+Math.imul(i,2654435761))>>>0;
  try{
   const result=candidate({...settings,seed},settings.seed);
   const score=Math.abs(result.majorCount-settings.count)+Math.max(0,.18-result.largestShare)*8+(1-result.overlap)*4;
   if(score<bestScore){best=result;bestScore=score;}
   if(Math.abs(result.majorCount-settings.count)<=1&&result.overlap>=.94&&result.largestShare>=.18)return result;
   if(i>=1&&best&&best.overlap>=.94&&best.largestShare>=.23&&Math.abs(best.majorCount-settings.count)<=2)return best;
  }catch{/* Invalid topology, insufficient area or poor trace are not approved. */}
 }
 if(best)return best;
 throw Error("No faithful natural coastline fit these settings. Try another seed or use a less extreme land/sea balance.");
}
function candidate(settings:ProceduralCoastlineSettings,requestedSeed:number){
 const sample=sphericalMask(settings,W,H);
 const raw=traceSphericalMask(sample.mask,W,H);
 if(!raw.length||raw.length>MAX_APPROVED_COASTLINE_RINGS)throw Error("Too many disconnected coastline fragments.");
 for(const base of [.0018,.0028,.0045,.007]){
  const rings:Pt[][]=[];
  for(const ring of raw){
   let accepted:Pt[]|undefined;
   for(let e=base;e<=.024;e*=1.25){
    const r=simplifySphericalRing(ring,e);
    if(r.length>PROCEDURAL_COASTLINE_VERTICES)continue;
    accepted=loreBoundary("region",r,PROCEDURAL_COASTLINE_VERTICES);
    if(accepted)break;
   }
   if(!accepted)break;
   rings.push(accepted);
  }
  if(rings.length!==raw.length||rings.reduce((a,b)=>a+b.length,0)>PROCEDURAL_COASTLINE_TOTAL)continue;
  const parsed=approvedCoastlinesSchema.safeParse({version:1,rings,poles:settings.poles,proceduralSeed:requestedSeed});
  if(!parsed.success)continue;
  try{assertApprovedCoastlines(parsed.data,settings.balance);}catch{continue;}
  const trace=plannedLandMask({landmasses:rings,lakes:[]},W,H);
  let intersection=0,union=0;
  for(let i=0;i<trace.length;i++){if(trace[i]&&sample.mask[i])intersection++;if(trace[i]||sample.mask[i])union++;}
  if(!union||intersection/union<.92)continue;
  const cc=sphericalComponents(trace,W,H),coverage=trace.reduce((a,b)=>a+b,0)/trace.length;
  const majorCount=cc.parts.filter(p=>p.n>=trace.length*Math.max(.012,coverage/(settings.count*5))).length;
  const largest=cc.parts.reduce((a,b)=>Math.max(a,b.n),0);
  return {approved:parsed.data,...coastlineStats(rings),coverage,majorCount,secondaryCount:cc.parts.length-majorCount,largestShare:largest/(trace.length*coverage||1),overlap:intersection/union,method:"heightfield" as const};
 }
 throw Error("The heightfield could not be traced faithfully.");
}
