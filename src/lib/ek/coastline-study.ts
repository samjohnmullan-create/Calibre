import {z} from "zod";
import {type Pt} from "./geometry";
import {polygonArea,smoothMask} from "./landmass";
import {traceSphericalMask,simplifySphericalRing,sphericalComponents} from "./spherical-crust";
import {loreBoundary} from "./lore-drafts";
import {ringsMeet} from "./world-geology";
import {plannedLandMask} from "./world-geography";
import {landBalanceDirection,worldLandBalanceTarget,landBalanceSchema,type LandBalance} from "./world-land-balance";
import {polarDirection,polarSettingsSchema,type PolarSettings} from "./polar-settings";
import {approvedCoastlinesSchema,MAX_APPROVED_COASTLINE_VERTICES,type ApprovedCoastlines} from "./approved-coastlines";
export const coastlineStudyRequestSchema=z.object({brief:z.string().max(2000),context:z.string().max(1900),count:z.number().int().min(1).max(99),balance:landBalanceSchema,composition:z.string().max(200),poles:polarSettingsSchema});
export function coastlineStudyPrompt(input:{brief:string;context:string;count:number;balance:LandBalance;composition:string;poles:PolarSettings}){
 return ["Create a pure BLACK AND WHITE land mask of an original fictional planet, not Earth. Exactly one seamless rectangular 2:1 equirectangular globe texture, north pole along top, south pole along bottom, equator halfway down. PURE BLACK (#000000) is permanent land. PURE WHITE (#ffffff) is ocean. No other colors, grayscale shading, textures, labels, borders, decorations, ice, mountains, rivers, inland lakes or grid.",
  "Create approximately "+input.count+" major continental landmasses, including any polar continent, with authored geography taking precedence. Make broad connected continents with deep bays, irregular peninsulas and unequal sizes. Small islands are secondary. Avoid equally sized islands, rows, ovals, regular gutters and clusters in corners. Never reproduce any real planet.",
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
/** Convert an opaque black/white image into bounded editable polygons.
 * Inland holes and many disconnected tiny specks are deliberately not retained.
 * The overlap check prevents silently accepting a substantially changed outline. */
export function traceCoastlineStudy(rgba:Uint8ClampedArray,w:number,h:number,poles:PolarSettings,balance:LandBalance){
 if(w<32||h<16||w*h>1048576||rgba.length!==w*h*4||Math.abs(w/h-2)>.04)throw Error("Use a 2:1 globe silhouette.");
 const raw=new Uint8Array(w*h);let gray=0;
 for(let i=0;i<raw.length;i++){
  const r=rgba[4*i],g=rgba[4*i+1],b=rgba[4*i+2],a=rgba[4*i+3],max=Math.max(r,g,b),min=Math.min(r,g,b),v=(r+g+b)/3;
  if(a<240||max-min>45||(v>55&&v<200))gray++;
  raw[i]=v<128&&a>=240?1:0;
 }
 if(gray/raw.length>.12)throw Error("The provider returned shaded or coloured artwork instead of a simple coastline silhouette.");
 const mask=smoothMask(raw,w,h),cc=sphericalComponents(mask,w,h,false),clean=mask.map((v,i)=>v&&cc.parts[cc.labels[i]].n>=Math.max(4,w*h*.00012)?1:0);
 const candidates=traceSphericalMask(clean,w,h);
 if(candidates.length>60)throw Error("The image contains too many disconnected land fragments. Use a simpler silhouette.");
 let rings:Pt[][]|undefined;
 for(const tolerance of [.0015,.0023,.0035,.0055,.008]){
  const traced:Pt[][]=[];
  for(const ring of candidates){
   let valid:Pt[]|undefined;
   for(let e=tolerance;e<.025;e*=1.3){
    const r=simplifySphericalRing(ring,e);
    if(r.length>MAX_APPROVED_COASTLINE_VERTICES)continue;
    valid=loreBoundary("region",r,MAX_APPROVED_COASTLINE_VERTICES);if(valid)break;
   }
   if(!valid)break;traced.push(valid);
  }
  if(traced.length!==candidates.length||traced.reduce((n,r)=>n+r.length,0)>2400)continue;
  const check=approvedCoastlinesSchema.safeParse({version:1,rings:traced,poles});if(!check.success)continue;
  try{assertApprovedCoastlines(check.data,balance);rings=traced;break;}catch{/* Try another bounded simplification; never accept invalid geometry. */}
 }
 if(!rings)throw Error("A coastline could not be traced into a valid outline for the selected land balance and poles. Choose another silhouette.");
 const result=approvedCoastlinesSchema.parse({version:1,rings,poles});
 assertApprovedCoastlines(result,balance);
 const traced=plannedLandMask({landmasses:rings,lakes:[]},w,h);
 let intersection=0,union=0;
 for(let i=0;i<mask.length;i++){if(mask[i]&&traced[i])intersection++;if(mask[i]||traced[i])union++;}
 if(!union||intersection/union<.90)throw Error("The traced coastline differs too much from the image. Avoid inland holes or intricate tiny fragments in this experimental mode.");
 return {approved:result,...coastlineStats(rings),overlap:intersection/union};
}
