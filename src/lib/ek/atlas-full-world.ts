import {z} from "zod";
import {worldPlanningInputSchema} from "./world-planning-input";
import {atlasMapSizes,atlasMapBaseMetaSchema} from "./atlas-map-queue";
export const fullAtlasWorldInputSchema=worldPlanningInputSchema.omit({imageDataUrl:true,globeTexture:true,aspect:true}).extend({
 id:z.string().uuid(),size:z.enum(atlasMapSizes),brief:z.string().max(2000),spanKm:z.number().positive().nullable(),
 styleRef:atlasMapBaseMetaSchema.shape.styleRef,regionDensity:atlasMapBaseMetaSchema.shape.regionDensity,
 label:atlasMapBaseMetaSchema.shape.label,artworkModel:atlasMapBaseMetaSchema.shape.artworkModel,context:z.string().max(1900),
});
export type FullAtlasWorldInput=z.input<typeof fullAtlasWorldInputSchema>;
