import {z} from "zod";
export const MAX_NAMED_SITES=400;
const id=z.string().uuid(),point=z.tuple([z.number().min(0).max(1),z.number().min(0).max(1)]);
const year=z.number().int().min(-1000000000).max(1000000000).nullable();
export const namedSiteSchema=z.object({
 entryId:id,name:z.string().min(1).max(120),continentId:id.nullable(),type:z.enum(["settlement","landmark"]),
 environment:z.enum(["surface","subsurface"]),point:point.nullable(),
 basis:z.string().regex(/^[a-f0-9]{16}$/).optional(),
 method:z.enum(["authored","terrain","manual","unresolved"]),reason:z.string().min(1).max(240),
 from:year,to:year
}).refine(s=>(s.method==="unresolved")===(s.point===null)&&(!s.point||!!s.continentId)&&(s.from===null||s.to===null||s.from<=s.to),"Invalid named site or chronology.");
export type NamedSite=z.infer<typeof namedSiteSchema>;
export const namedSitesSchema=z.object({realmId:id,items:z.array(namedSiteSchema).max(MAX_NAMED_SITES),approved:z.boolean()}).refine(s=>new Set(s.items.map(i=>i.entryId)).size===s.items.length,"Duplicate named site identities.");
export type NamedSites=z.infer<typeof namedSitesSchema>;
export const namedSitesExportSchema=namedSitesSchema.refine(s=>s.approved,"Review named sites before exporting.");
