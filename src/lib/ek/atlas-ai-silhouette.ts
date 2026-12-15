import {z} from "zod";
import {polarDirection,polarSettingsSchema,type PolarSettings} from "./polar-settings";
import {landBalanceSchema,worldLandBalanceTarget,type LandBalance} from "./world-land-balance";
import {silhouetteLoreText,coastlineRoleText,type CoastlineLoreEntry} from "./atlas-silhouette-lore";
import {traceCoastlineStudy} from "./coastline-study";
import {assertNotEarthSilhouette,assertOriginalImageCoastline} from "./atlas-earth-screen";

export const silhouetteImageSettingsSchema=z.object({
 count:z.number().int().min(1).max(24),balance:landBalanceSchema,poles:polarSettingsSchema,
 composition:z.enum(["organic","central","asymmetric","hemispheres"]),islands:z.enum(["lore","sparse","archipelago"]),
});
export type SilhouetteImageSettings=z.infer<typeof silhouetteImageSettingsSchema>;
export const silhouetteImageRequestSchema=z.object({projectId:z.string().uuid(),focusEntryId:z.string().uuid().nullable(),brief:z.string().max(1000),settings:silhouetteImageSettingsSchema});

export function aiSilhouettePrompt(settings:SilhouetteImageSettings,lore:readonly CoastlineLoreEntry[],brief:string){
 const target=worldLandBalanceTarget(settings.balance);
 const arrangement={organic:"Unequal, irregularly arranged continents",central:"One dominant central continental mainland with smaller offset landmasses",asymmetric:"Asymmetric continental groups and ocean basins",hemispheres:"Two unequal hemispheric groups with meaningful land in the interior longitudes"}[settings.composition];
 return [
  "Generate ONE original fictional planet's continental silhouette as a black-and-white IMAGE. The supplied blank frame is only a projection guide, NOT a coastline. Invent the shapes yourself from the geographic lore.",
  "Keep the 3:2 outer frame unchanged. Its central white 2:1 rectangle, from 12.5% to 87.5% of frame height, is the entire equirectangular world. Keep both neutral grey padding bands blank. Inside the world, use pure black #000000 permanent land and pure white #FFFFFF ocean, opaque pixels only. North pole is the map's top edge, south pole its bottom edge. Left/right edges join; keep an open-ocean seam except continuous polar land.",
  "Approximately "+settings.count+" non-polar major continents, PLUS each selected permanent land pole as a separate polar cap. Do not count either pole or secondary islands toward the requested mainland count. "+arrangement+". Broad connected irregular silhouettes, bays, peninsulas, varied sizes. "+(settings.islands==="sparse"?"Few secondary islands.":settings.islands==="archipelago"?"Some secondary island chains.":"Follow the lore for islands."),
  target?"Target "+Math.round(target.aim*100)+"% land; acceptable "+Math.round(target.min*100)+"–"+Math.round(target.max*100)+"% of the map rectangle.":"Use the land/ocean balance specified by the lore.",
  polarDirection(settings.poles),
  "Do not reproduce Earth or recognizable real continents. Avoid generic Earth-shaped arrangements, repeated oval islands, corner clusters or a grid. No inland lakes, rivers, mountains, ice, regions, settlements, towns, buildings, labels, borders, grids, texture, shading, typography or final artwork. This stage is continental shape only.",
  brief.trim()?"Author's coastline direction: "+brief.trim().slice(0,700):"",
  lore.length?"Named landmass roles: "+coastlineRoleText(lore):"",
  lore.length?"World and continent lore only: "+silhouetteLoreText(lore).slice(0,3000):"",
  "Return the single framed silhouette image."
 ].filter(Boolean).join("\n");
}
/** Empty reference gives GPT Image only a frame, never a precomputed land shape. */
export function blankSilhouetteFrame(){
 const width=768,height=512,rgba=new Uint8ClampedArray(width*height*4);
 for(let y=0;y<height;y++){
  const v=y>=64&&y<448?255:224;
  for(let x=0;x<width;x++)rgba.set([v,v,v,255],(y*width+x)*4);
 }
 return {width,height,rgba};
}
/** Detect only clearly neutral, uniform framing bands. White ocean is not
 * padding. Work in the original raster before reducing it to tracing size.
 * Some providers shift the rectangle or leave a grey strip within a 2:1 result.
 * Removing verified framing normalizes the projection; it never cuts land.
 */
function neutralFrameRows(rgba:Uint8ClampedArray,w:number,h:number,reverse=false){
 const limit=Math.floor(h*.24);let n=0;
 for(;n<limit;n++){
  const y=reverse?h-1-n:n;let neutral=0,min=255,max=0;
  for(let x=0;x<w;x++){
   const i=(y*w+x)*4,r=rgba[i],g=rgba[i+1],b=rgba[i+2],v=(r+g+b)/3;
   if(rgba[i+3]>=240&&v>=175&&v<=242&&Math.max(r,g,b)-Math.min(r,g,b)<=18)neutral++;
   min=Math.min(min,v);max=Math.max(max,v);
  }
  if(neutral<w*.985||max-min>30)break;
 }
 // Never infer the frame of an entirely grey or ambiguous image.
 return n>=2&&n<limit?n:0;
}
export function cropSilhouetteFrame(rgba:Uint8ClampedArray,w:number,h:number){
 if(rgba.length!==w*h*4||w<64||h<32||w*h>4194304)throw Error("The silhouette image has invalid dimensions.");
 const ratio=w/h,full=Math.abs(ratio-2)<=.025,padded=Math.abs(ratio-1.5)<=.025;
 if(!full&&!padded)throw Error("GPT Image returned an unexpected projection. Use a 2:1 world in the supplied 3:2 frame.");
 const expectedH=full?h:Math.round(w/2),expectedTop=full?0:Math.floor((h-expectedH)/2);
 let top=expectedTop,bottom=expectedTop+expectedH;
 const northPad=neutralFrameRows(rgba,w,h),southPad=neutralFrameRows(rgba,w,h,true);
 const visibleH=h-northPad-southPad,visibleRatio=w/visibleH;
 // Accept moderate framing drift only when the visible map is still near
 // 2:1 and every removed row is explicitly identified as neutral padding.
 if((northPad||southPad)&&(!padded||northPad>0&&southPad>0)&&visibleRatio>=1.8&&visibleRatio<=2.2){
  top=northPad;bottom=h-southPad;
 }
 // Check all excluded pixels, including the original nominal frame, for
 // land or opaque marks. Never silently crop off a real continent.
 if(top>0||bottom<h){
  let total=0,bad=0,dark=0;
  for(let y=0;y<h;y++)if(y<top||y>=bottom)for(let x=0;x<w;x++){
   const i=(y*w+x)*4,r=rgba[i],g=rgba[i+1],b=rgba[i+2];total++;
   if(Math.max(r,g,b)<128&&rgba[i+3]>=240)dark++;
   if(rgba[i+3]<240||Math.min(r,g,b)<175||Math.max(r,g,b)-Math.min(r,g,b)>35)bad++;
  }
  if(dark||bad/Math.max(1,total)>.05)throw Error("The silhouette extends into the framing bands; its polar regions cannot be cropped safely. Save the image and correct its frame before tracing again.");
 }
 const mapH=bottom-top,width=512,height=256,out=new Uint8ClampedArray(width*height*4);
 for(let y=0;y<height;y++)for(let x=0;x<width;x++){
  const ix=Math.min(w-1,Math.floor((x+.5)*w/width)),iy=top+Math.min(mapH-1,Math.floor((y+.5)*mapH/height));
  out.set(rgba.subarray((iy*w+ix)*4,(iy*w+ix)*4+4),(y*width+x)*4);
 }
 return {width,height,rgba:out,frameAdjusted:top!==expectedTop||mapH!==expectedH};
}
export function traceOriginalSilhouette(rgba:Uint8ClampedArray,w:number,h:number,poles:PolarSettings,balance:LandBalance){
 const raw=Uint8Array.from({length:w*h},(_,i)=>Number((rgba[i*4]+rgba[i*4+1]+rgba[i*4+2])/3<128&&rgba[i*4+3]>=240));
 assertNotEarthSilhouette(raw,w,h);
 const traced=traceCoastlineStudy(rgba,w,h,poles,balance);
 assertOriginalImageCoastline(traced.approved);
 return traced;
}
