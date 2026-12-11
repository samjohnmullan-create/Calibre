import {z} from "zod";
export const MAX_NAMED_ROUTES=160,MAX_ROUTE_STOPS=24,MAX_NAMED_ROUTE_VERTICES=3500;
const id=z.string().uuid(),point=z.tuple([z.number().min(0).max(1),z.number().min(0).max(1)]);
const year=z.number().int().min(-1000000000).max(1000000000).nullable();
export const namedRouteSchema=z.object({
 entryId:id,name:z.string().min(1).max(120),basis:z.string().regex(/^[a-f0-9]{16}$/),
 mode:z.enum(["land","sea","deferred"]),stopIds:z.array(id).max(MAX_ROUTE_STOPS),
 geometry:z.array(point).min(2).max(500).nullable(),stopIndices:z.array(z.number().int().min(0).max(499)).max(MAX_ROUTE_STOPS),
 km:z.number().positive().nullable(),days:z.number().positive().nullable(),
 from:year,to:year,reason:z.string().min(1).max(320)
}).superRefine((r,c)=>{
 const valid=new Set(r.stopIds).size===r.stopIds.length&&(r.from===null||r.to===null||r.from<=r.to);
 const path=r.geometry;
 if(!valid||(path?(r.mode==="deferred"||r.stopIds.length<2||r.stopIndices.length!==r.stopIds.length||r.stopIndices[0]!==0||r.stopIndices.at(-1)!==path.length-1||r.stopIndices.some((v,i)=>i>0&&v<=r.stopIndices[i-1])||r.km===null||r.days===null):(r.stopIndices.length!==0||r.km!==null||r.days!==null)))c.addIssue({code:"custom",message:"Invalid named route geometry, stops or dates."});
});
export type NamedRoute=z.infer<typeof namedRouteSchema>;
export const namedRoutesSchema=z.object({realmId:id,items:z.array(namedRouteSchema).max(MAX_NAMED_ROUTES),approved:z.boolean()}).refine(r=>new Set(r.items.map(i=>i.entryId)).size===r.items.length&&r.items.reduce((n,i)=>n+(i.geometry?.length??0),0)<=MAX_NAMED_ROUTE_VERTICES,"Duplicate route identities or route geometry budget exceeded.");
export type NamedRoutes=z.infer<typeof namedRoutesSchema>;
export const namedRoutesExportSchema=namedRoutesSchema.refine(r=>r.approved,"Review named routes before export.");
