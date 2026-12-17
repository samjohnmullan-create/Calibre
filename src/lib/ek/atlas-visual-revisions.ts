import {z} from "zod";
import type {MapRow} from "./api";
export const MAX_VISUAL_REVISIONS=20;
const uuid=z.string().uuid();
// Record only the identity, location and visual fingerprint of each approved
// public placement. No lore text or image links go into map history.
const coordinate=z.number().min(0).max(1);
export const artworkSitesSchema=z.array(z.object({
  key:uuid,entryId:uuid,point:z.tuple([coordinate,coordinate]),digest:z.string().max(64)
}).strict()).max(5000);
export type ArtworkSites=z.infer<typeof artworkSitesSchema>;
const revisionSchema=z.object({id:uuid,path:z.string().max(500),createdAt:z.string().datetime(),kind:z.enum(["blend","regenerated","lore","terrain"]),terrain:z.record(uuid,z.string().max(128)).optional(),sites:artworkSitesSchema.optional(),width:z.number().int().positive().max(8192),height:z.number().int().positive().max(8192),children:z.array(uuid).max(80),childBasis:z.record(uuid,z.string().max(1200)).optional()}).strict();
export const visualHistorySchema=z.object({version:z.literal(1),basis:z.string().min(1).max(500),active:uuid.nullable(),originalSites:artworkSitesSchema.optional(),revisions:z.array(revisionSchema).max(MAX_VISUAL_REVISIONS)}).strict().superRefine((v,c)=>{
 if(v.revisions.some(r=>r.childBasis&&Object.keys(r.childBasis).some(id=>!r.children.includes(id))))c.addIssue({code:z.ZodIssueCode.custom,message:"Unregistered child artwork basis"});
 if(new Set(v.revisions.map(r=>r.id)).size!==v.revisions.length||v.active&&!v.revisions.some(r=>r.id===v.active))c.addIssue({code:z.ZodIssueCode.custom,message:"Invalid revision history"});
});
export type VisualRevision=z.infer<typeof revisionSchema>;
export type VisualHistory=z.infer<typeof visualHistorySchema>;
type VisualMap=Pick<MapRow,"id"|"project_id"|"image_path"|"width"|"height"|"visual_artwork">;
export function visualHistory(m:VisualMap):VisualHistory|null{
 const p=visualHistorySchema.safeParse(m.visual_artwork);
 if(!p.success||p.data.basis!==m.image_path||!m.width||!m.height)return null;
 const prefix=m.project_id+"/maps/"+m.id+"/visual-";
 if(p.data.revisions.some(r=>![".webp",".png"].some(ext=>r.path===prefix+r.id+ext)||Math.abs(Math.log((r.width/r.height)/(m.width!/m.height!)))>.01||(m.width===m.height!*2&&r.width!==r.height*2)))return null;
 return p.data;
}
export function activeVisual(m:VisualMap){const h=visualHistory(m);return h?.revisions.find(r=>r.id===h.active)??null;}
export function displayArtworkPath(m:VisualMap){return activeVisual(m)?.path??m.image_path;}
/** Exact source revision and placement used for a reviewed composite. */
export function childArtworkFingerprint(m:Pick<MapRow,"id"|"project_id"|"image_path"|"width"|"height"|"visual_artwork"|"transform"|"style_ref"|"calibration_status">){
 return JSON.stringify([displayArtworkPath(m),m.transform,m.style_ref,m.calibration_status]);
}
export function appendVisual(m:VisualMap,revision:VisualRevision):VisualHistory{
 if(!m.image_path)throw Error("The map has no original artwork.");
 const prior=visualHistory(m);
 if(m.visual_artwork!=null&&!prior)throw Error("The artwork history belongs to an older base map or is invalid. Keep it for review; replace the base only through map import.");
 if((prior?.revisions.length??0)>=MAX_VISUAL_REVISIONS)throw Error("The visual revision history is full; retain the existing revisions.");
 const previous=prior?.revisions.find(r=>r.id===prior.active);
 const terrain=previous?.terrain;
 if(!revision.childBasis&&previous?.childBasis)revision={...revision,childBasis:Object.fromEntries(Object.entries(previous.childBasis).filter(([id])=>revision.children.includes(id)))};
 if(!revision.terrain&&terrain)revision={...revision,terrain};
 const sites=prior?.active?prior.revisions.find(r=>r.id===prior.active)?.sites:prior?.originalSites;
 if(revision.sites===undefined&&sites)revision={...revision,sites};
 const next=visualHistorySchema.parse({...prior,version:1,basis:m.image_path,active:revision.id,revisions:[...(prior?.revisions??[]),revision]});
 if(!visualHistory({...m,visual_artwork:next}))throw Error("The new image has an invalid map path or proportions.");
 return next;
}
export function selectVisual(m:VisualMap,id:string|null):VisualHistory{
 const h=visualHistory(m);if(!h||id!==null&&!h.revisions.some(r=>r.id===id))throw Error("That visual revision is no longer available.");
 return {...h,active:id};
}

/** Remember the reviewed markers already pictured in an imported image or a newly generated crop. */
export function recordArtworkSites(m:VisualMap,sites:ArtworkSites):VisualHistory {
  const prior=visualHistory(m);
  if (!m.image_path || (m.visual_artwork!=null && !prior)) throw Error("The artwork history needs review.");
  const h:VisualHistory=prior??{version:1,basis:m.image_path,active:null,revisions:[]};
  return visualHistorySchema.parse(h.active
    ? {...h,revisions:h.revisions.map(r=>r.id===h.active?{...r,sites}:r)}
    : {...h,originalSites:sites});
}
