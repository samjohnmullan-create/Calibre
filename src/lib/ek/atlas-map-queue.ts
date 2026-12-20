import {z} from "zod";
import {worldPlanInputSchema} from "./world-plan";
export const atlasWorldArtworkModels=["tencent/hy-image-v3.5-preview","bytedance-seed/seedream-5-5"] as const;
export const atlasWorldArtworkModelSchema=z.enum(atlasWorldArtworkModels);
export type AtlasWorldArtworkModel=z.infer<typeof atlasWorldArtworkModelSchema>;
export const atlasMapSizes=["2048x1024","4096x2048","1536x1024","1024x1024","1024x1536","3072x2048","2048x2048","2048x3072"] as const;
export const atlasMapBaseMetaSchema=z.object({
 size:z.enum(atlasMapSizes),styleRef:z.string().min(1).max(128),brief:z.string().max(2000),
 regionDensity:z.enum(["off","sparse","moderate","dense"]),focusEntryId:z.string().uuid().nullable(),
 label:z.string().min(1).max(120),artworkModel:atlasWorldArtworkModelSchema.optional(),
});
export const atlasMapQueueMetaSchema=atlasMapBaseMetaSchema.extend({plan:worldPlanInputSchema.refine(p=>!!p.landmasses?.length&&!p.sourceImagePath,"A new planned world is required.")});
export type AtlasMapBaseMeta=z.infer<typeof atlasMapBaseMetaSchema>;
export type AtlasMapQueueMeta=z.infer<typeof atlasMapQueueMetaSchema>;
export const editInfoSchema=z.object({
 mapId:z.string().uuid(),kind:z.enum(["draw-land","region","settlement"]),
 fingerprint:z.string().regex(/^[0-9a-f]{64}$/),model:z.string().max(100),
 quality:z.enum(["draft","balanced","ultra"]),crop:z.object({x0:z.number(),y0:z.number(),x1:z.number(),y1:z.number()}).optional(),
});
export type EditInfo=z.infer<typeof editInfoSchema>;
export type AtlasMapJob={edit?:EditInfo;id:string;createdAt:string;status:"running"|"completed"|"failed"|"expired";error:string|null;name:string;phase?:"planning"|"rendering"};
export type AtlasMapQueue={enabled:boolean;fullWorldEnabled?:boolean;jobs:AtlasMapJob[]};
export const atlasMapJobsKey=(owner:string|null,projectId:string)=>["spark-atlas-map-jobs",owner,projectId] as const;
export const ATLAS_MAX_RESULT=18*1024*1024;

// The deployed JSONB queue contract is 180,000 bytes. Reserve space for
// PostgreSQL JSONB separators and expanded number formatting.
export function atlasQueueMetadataFits(meta:unknown){return new TextEncoder().encode(JSON.stringify(meta)).length<=150000;}
