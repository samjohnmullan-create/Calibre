import type {Pt} from "./geometry";
import {simplifySphericalRing} from "./spherical-crust";
/** Compact coordinate prompts are placement guides only; saved vectors
 * remain authoritative in the physical model and image references. */
export function coastlinePromptRings(rings:Pt[][]){
 if(rings.every(r=>r.length<=160)&&rings.reduce((n,r)=>n+r.length,0)<=2400)return rings;
 return rings.map(r=>{
  let result=r;
  for(const eps of [.002,.004,.007,.012,.02]){
   if(result.length<=100)break;
   const candidate=simplifySphericalRing(r,eps);if(candidate.length>=3)result=candidate;
  }
  if(result.length>160){const step=Math.ceil(result.length/160);const sampled=result.filter((_,i)=>i%step===0);if(sampled.length>=3)result=sampled;}
  return result.map(([x,y]):Pt=>[Math.round(x*10000)/10000,Math.round(y*10000)/10000]);
 });
}
