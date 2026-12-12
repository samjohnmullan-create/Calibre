import {z} from "zod";
import {type Pt} from "./geometry";
import {polygonArea,smoothMask} from "./landmass";
import {traceSphericalMask,simplifySphericalRing,sphericalComponents,sphericalLandmassCounts} from "./spherical-crust";
import {loreBoundary} from "./lore-drafts";
import {ringsMeet} from "./world-geology";
import {plannedLandMask} from "./world-geography";
import {landBalanceDirection,worldLandBalanceTarget,landBalanceSchema,type LandBalance} from "./world-land-balance";
import {polarDirection,polarSettingsSchema,type PolarSettings} from "./polar-settings";
import {approvedCoastlinesSchema,MAX_APPROVED_COASTLINE_RINGS,MAX_APPROVED_COASTLINE_VERTICES,MAX_APPROVED_COASTLINE_TOTAL,type ApprovedCoastlines} from "./approved-coastlines";
export const coastlineStudyRequestSchema=z.object({brief:z.string().max(2000),context:z.string().max(1900),count:z.number().int().min(1).max(99),balance:landBalanceSchema,composition:z.string().max(200),poles:polarSettingsSchema});
export function coastlineStudyPrompt(input:{brief:string;context:string;count:number;balance:LandBalance;composition:string;poles:PolarSettings}){
 return ["Create a pure BLACK AND WHITE land mask of an original fictional planet, not Earth. Exactly one seamless rectangular 2:1 equirectangular globe texture, north pole along top, south pole along bottom, equator halfway down. PURE BLACK (#000000) is permanent land. PURE WHITE (#ffffff) is ocean. No other colors, grayscale shading, textures, labels, borders, decorations, ice, mountains, rivers, inland lakes or grid.",
  "Create approximately "+input.count+" non-polar major continental landmasses, plus separately selected polar land caps. Do not include the poles or minor islands in the mainland count. Follow authored geography. Make broad connected continents with deep bays, irregular peninsulas and unequal sizes. Small islands are secondary. Avoid equally sized islands, rows, ovals, regular gutters and clusters in corners. Never reproduce any real planet.",
  landBalanceDirection(input.balance),
  "Layout: "+input.composition.slice(0,200)+".",
  polarDirection(input.poles),
  "The outermost row of each pole is all land or all water; left and right edges meet. Keep the seam in open ocean except at continuous polar land. Do not add an image border.",
  "World direction: "+input.brief.slice(0,450),
  "Authored geography: "+input.context.slice(0,500)
 ].join("\n");
}
export function coastlineStats(rings:Pt[][]){
 const areas=rings.map(polygonArea).sort((a,b)=>b-a),total=areas.reduce((a,b)=>a+b,0);
 return {coverage:total,largestShare:total?areas[0]/total:0,landmasses:rings.length};
}
/** Approved outlines are authoritative; never rescale to meet a land target. */
export function assertApprovedCoastlines(value:ApprovedCoastlines,balance:LandBalance){
 const rings=value.rings;
 if(rings.some(r=>!loreBoundary("region",r,MAX_APPROVED_COASTLINE_VERTICES))||rings.some((r,i)=>rings.slice(i+1).some(q=>ringsMeet(r,q))))throw Error("The coastline contains intersecting or invalid outlines.");
 const w=256,h=128,mask=plannedLandMask({landmasses:rings,lakes:[]},w,h);
 const fraction=mask.reduce((n,v)=>n+v,0)/mask.length,target=worldLandBalanceTarget(balance);
 if(fraction<.02||fraction>.95)throw Error("The coastline has insufficient land or ocean.");
 if(target&&(fraction<target.min||fraction>target.max))throw Error("The coastline is outside the selected land/sea range. Generate another silhouette or adjust the land/sea setting.");
 let seam=0;for(let y=0;y<h;y++)if(mask[y*w]!==mask[y*w+w-1])seam++;
 if(seam>h*.025)throw Error("The two globe edges do not join. Choose another silhouette.");
 for(const pole of ["north","south"] as const){
  const row=pole==="north"?0:h-1,share=mask.slice(row*w,(row+1)*w).reduce((a,b)=>a+b,0)/w,mode=value.poles[pole];
  if(share>.025&&share<.975)throw Error("The "+pole+" pole has inconsistent land and water around its longitude seam.");
  if(mode==="land"&&share<.975)throw Error("The "+pole+" pole must be continuous land.");
  if((mode==="ice"||mode==="ocean")&&share>.025)throw Error("The "+pole+" pole must be ocean, not permanent land.");
 }
 return fraction;
}
/** Area overlap alone is a poor coast-quality measure. Compare coastline
 * pixels bidirectionally within one pixel of the original trace raster.
 * The projection frame is excluded; poles and seam are checked separately. */
export function coastlineFidelity(source:Uint8Array,traced:Uint8Array,w:number,h:number){
 if(source.length!==w*h||traced.length!==w*h)throw Error("Invalid coastline comparison.");
 let intersection=0,union=0;
 const edge=(mask:Uint8Array)=>{
  const out=new Uint8Array(mask.length);
  for(let y=0;y<h;y++)for(let x=0;x<w;x++){
   const i=y*w+x;if(!mask[i])continue;
   if(x>0&&!mask[i-1]||x<w-1&&!mask[i+1]||y>0&&!mask[i-w]||y<h-1&&!mask[i+w])out[i]=1;
  }
  return out;
 };
 const a=edge(source),b=edge(traced);
 const match=(from:Uint8Array,to:Uint8Array)=>{
  let n=0,ok=0;
  for(let i=0;i<from.length;i++)if(from[i]){
   n++;const x=i%w,y=Math.floor(i/w);let near=false;
   for(let dy=-1;dy<=1&&!near;dy++)for(let dx=-1;dx<=1&&!near;dx++){
    const xx=x+dx,yy=y+dy;if(xx>=0&&xx<w&&yy>=0&&yy<h&&to[yy*w+xx])near=true;
   }
   if(near)ok++;
  }
  return n?ok/n:0;
 };
 for(let i=0;i<source.length;i++){if(source[i]&&traced[i])intersection++;if(source[i]||traced[i])union++;}
 return {overlap:intersection/Math.max(1,union),edgeAlignment:Math.min(match(a,b),match(b,a))};
}
export const MIN_COAST_AREA_ALIGNMENT=.975,MIN_COAST_EDGE_ALIGNMENT=.95;
/** Trace the original thresholded mask first. A light-filter fallback is
 * allowed only if its result still matches the original, unfiltered mask.
 * Never trade coastline fidelity for a lower vertex count. */
export function traceCoastlineStudy(rgba:Uint8ClampedArray,w:number,h:number,poles:PolarSettings,balance:LandBalance){
 if(w<32||h<16||w*h>1048576||rgba.length!==w*h*4||Math.abs(w/h-2)>.04)throw Error("Use a 2:1 globe silhouette.");
 const raw=new Uint8Array(w*h);let gray=0;
 for(let i=0;i<raw.length;i++){
  const r=rgba[4*i],g=rgba[4*i+1],b=rgba[4*i+2],a=rgba[4*i+3],max=Math.max(r,g,b),min=Math.min(r,g,b),v=(r+g+b)/3;
  if(a<240||max-min>45||(v>55&&v<200))gray++;
  raw[i]=v<128&&a>=240?1:0;
 }
 if(gray/raw.length>.12)throw Error("The provider returned shaded or coloured artwork instead of a simple coastline silhouette.");
 const tolerances=[.12,.25,.38,.5,.65,.85].map(px=>px/h);
 let failure="The outlines could not be vectorised within the detailed tracing budget.",bestOverlap=0,bestEdge=0,validated=false;
 // Retain even single-pixel islands when they fit the vector budget. Only
 // discard specks if a subsequent candidate still passes BOTH fidelity checks.
 for(const [mask,minIsland] of [[raw,1],[raw,2],[raw,4],[smoothMask(raw,w,h),4]] as const){
  const cc=sphericalComponents(mask,w,h,false),clean=mask.map((v,i)=>v&&cc.parts[cc.labels[i]].n>=minIsland?1:0);
  let candidates:Pt[][];
  try{candidates=traceSphericalMask(clean,w,h);}catch{continue;}
  if(!candidates.length||candidates.length>MAX_APPROVED_COASTLINE_RINGS){if(!validated)failure="The image contains "+candidates.length+" separate outlines; the editable limit is "+MAX_APPROVED_COASTLINE_RINGS+". This includes small islands, not just major continents.";continue;}
  for(const tolerance of tolerances){
   const rings:Pt[][]=[];
   for(const ring of candidates){
    // Large continents and tiny islands need different simplification.
    // A tiny island must not invalidate all otherwise usable outlines.
    let valid:Pt[]|undefined;
    for(const eps of [tolerance,Math.min(tolerance,.12/h),0]){
     valid=loreBoundary("region",simplifySphericalRing(ring,eps),MAX_APPROVED_COASTLINE_VERTICES);
     if(valid)break;
    }
    if(!valid)break;
    rings.push(valid);
   }
   if(rings.length!==candidates.length||rings.reduce((n,r)=>n+r.length,0)>MAX_APPROVED_COASTLINE_TOTAL)continue;
   const check=approvedCoastlinesSchema.safeParse({version:1,rings,poles});
   if(!check.success)continue;
   try{assertApprovedCoastlines(check.data,balance);}catch(e){if(!validated&&e instanceof Error)failure=e.message;continue;}
   validated=true;
   const traced=plannedLandMask({landmasses:rings,lakes:[]},w,h),quality=coastlineFidelity(raw,traced,w,h);
   if(quality.overlap>bestOverlap||quality.overlap===bestOverlap&&quality.edgeAlignment>bestEdge){bestOverlap=quality.overlap;bestEdge=quality.edgeAlignment;}
   if(quality.overlap<MIN_COAST_AREA_ALIGNMENT||quality.edgeAlignment<MIN_COAST_EDGE_ALIGNMENT)continue;
   const {polarCount,nonPolarCount}=sphericalLandmassCounts(traced,w,h);
   return {approved:check.data,...coastlineStats(rings),polarCount,nonPolarCount,...quality,vertices:rings.reduce((n,r)=>n+r.length,0)};
  }
 }
 if(validated)failure="The closest editable outline matched "+(bestOverlap*100).toFixed(1)+"% of the land and "+(bestEdge*100).toFixed(1)+"% of the coastline. Required: 97.5% land and 95% coastline.";
 throw Error(failure+" No coastline has been approved. Save the original image and retry tracing for free.");
}
