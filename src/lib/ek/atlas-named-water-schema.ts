import {z} from "zod";
export const MAX_NAMED_WATERS=160;
export const waterKindSchema=z.enum(["lake","river"]);
export type WaterKind=z.infer<typeof waterKindSchema>;
const year=z.number().int().min(-1000000000).max(1000000000).nullable();
const key=z.string().regex(/^[a-f0-9]{16}$/);
export const namedWaterShapeSchema=z.object({index:z.number().int().min(0).max(39),key});
export const namedWaterItemSchema=z.object({
 entryId:z.string().uuid(),name:z.string().min(1).max(120),kind:waterKindSchema,basis:key,multipart:z.boolean(),
 shapes:z.array(namedWaterShapeSchema).max(20),
 method:z.enum(["proposed","manual","unresolved","deferred"]),reason:z.string().min(1).max(320),from:year,to:year
}).superRefine((r,c)=>{
 const validCount=r.shapes.length===0||(r.multipart?r.kind==="lake"&&r.shapes.length>=2:r.shapes.length===1);
 if(!validCount||new Set(r.shapes.map(s=>s.index)).size!==r.shapes.length||new Set(r.shapes.map(s=>s.key)).size!==r.shapes.length||
    (r.shapes.length>0)!==["proposed","manual"].includes(r.method)||r.from!==null&&r.to!==null&&r.from>r.to)
  c.addIssue({code:"custom",message:"Invalid named water assignment or chronology."});
});
export type NamedWaterItem=z.infer<typeof namedWaterItemSchema>;
export const namedWaterSchema=z.object({realmId:z.string().uuid(),items:z.array(namedWaterItemSchema).max(MAX_NAMED_WATERS),approved:z.boolean()}).superRefine((r,c)=>{
 const claims=r.items.flatMap(i=>i.shapes.map(s=>i.kind+":"+s.index));
 const keys=r.items.flatMap(i=>i.shapes.map(s=>i.kind+":"+s.key));
 if(new Set(r.items.map(i=>i.entryId)).size!==r.items.length||new Set(claims).size!==claims.length||new Set(keys).size!==keys.length)
  c.addIssue({code:"custom",message:"Each accepted water shape may have only one reviewed lore identity."});
});
export type NamedWater=z.infer<typeof namedWaterSchema>;
export const namedWaterExportSchema=namedWaterSchema.refine(r=>r.approved,"Review named waters before export.");
