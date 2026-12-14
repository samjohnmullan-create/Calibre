import type {Pt} from "./geometry";
import {boundaryWithin,loreBoundary} from "./lore-drafts";
import {plannedLandMask} from "./world-geography";
import {sphericalComponents,traceSphericalMask,simplifySphericalRing} from "./spherical-crust";

/** Conservative polygon extraction. A raster boundary can straddle the
 * vector coastline. Try the original component, then a small inward erosion.
 * Never fill an unrepresented hole or claim cells assigned to another group. */
export function maskComponents(cells:Uint8Array|Uint16Array,value:number,w:number,h:number){
 const mask=Uint8Array.from(cells,v=>Number(v===value));
 const {labels,parts}=sphericalComponents(mask,w,h,false);
 const groups=parts.map(()=>[] as number[]);
 for(let i=0;i<labels.length;i++)if(labels[i]>=0)groups[labels[i]].push(i);
 return parts.sort((a,b)=>b.n-a.n).map(p=>({size:p.n,indices:groups[p.id]}));
}
export function componentPolygon(indices:readonly number[],w:number,h:number,coasts:Pt[][],maxVertices:number){
 let mask=new Uint8Array(w*h);for(const i of indices)mask[i]=1;
 const original=mask.slice();
 for(let erosion=0;erosion<=2;erosion++){
  let rings:Pt[][]=[];
  try{rings=traceSphericalMask(mask,w,h);}catch{return null;}
  if(rings.length===1){
   for(const eps of [.0001,.0006,.0012,.002,.003,.004,.006,.008,.012,.018]){
    const candidate=loreBoundary("region",simplifySphericalRing(rings[0],eps),maxVertices);
    if(!candidate||!coasts.some(c=>boundaryWithin(candidate,c)))continue;
    const traced=plannedLandMask({landmasses:[candidate],lakes:[]},w,h);
    let inside=0,extra=0;
    for(let i=0;i<traced.length;i++)if(traced[i]){if(original[i])inside++;else extra++;}
    // Boundary points must stay inside one original mainland; never
    // consume a neighbouring categorical region or fill a hole.
    if(extra===0&&inside>=Math.max(3,indices.length*.6))return {geometry:candidate,inside};
   }
  }
  const next=mask.slice();
  for(let i=0;i<mask.length;i++)if(mask[i]){
   const x=i%w,y=Math.floor(i/w);
   if(x===0||x===w-1||y===0||y===h-1||!mask[i-1]||!mask[i+1]||!mask[i-w]||!mask[i+w])next[i]=0;
  }
  mask=next;
 }
 return null;
}
