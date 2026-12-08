import {z} from "zod";
import {requestedBiomesSchema,coastlineDetailSchema,islandDensitySchema} from "./world-plan";
import {reliefDetailModeSchema} from "./terrain-detail";
import {landBalanceSchema} from "./world-land-balance";
import {approvedCoastlinesSchema} from "./approved-coastlines";
export const worldPlanningInputSchema=z.object({ projectId: z.string().uuid(), brief: z.string().max(4000), north: z.number(), south: z.number(), spanKm: z.number().nullable(), imageDataUrl: z.string().max(2_500_000).nullable(), requestedBiomes: requestedBiomesSchema, globeTexture: z.boolean().optional(), aspect: z.number().min(.5).max(2).optional(), continentCount: z.number().int().min(1).max(99).default(3), focusEntryId: z.string().uuid().nullable().default(null), coastlineDetail:coastlineDetailSchema.default("exact"), islandDensity:islandDensitySchema.default("lore"), reliefDetail:reliefDetailModeSchema.default("smooth"),landBalance:landBalanceSchema.default("lore"),approvedCoastlines:approvedCoastlinesSchema.optional() });
export type WorldPlanningInput=z.infer<typeof worldPlanningInputSchema>;
