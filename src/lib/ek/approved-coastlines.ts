import {z} from "zod";
import {polarSettingsSchema} from "./polar-settings";
const coordinate=z.number().min(0).max(1);
// Image-derived outlines retain fine coastal features.
// Match the existing world-plan and lore-placement capacity. A ring may
// represent a continent, a small island or a portion of a seam-crossing landmass.
export const MAX_APPROVED_COASTLINE_RINGS=100;
export const MAX_APPROVED_COASTLINE_VERTICES=1024;
export const MAX_APPROVED_COASTLINE_TOTAL=6000;
export const PROCEDURAL_COASTLINE_VERTICES=160;
export const PROCEDURAL_COASTLINE_TOTAL=2400;
export const approvedCoastlinesSchema=z.object({
 version:z.literal(1),rings:z.array(z.array(z.tuple([coordinate,coordinate])).min(3).max(MAX_APPROVED_COASTLINE_VERTICES)).min(1).max(MAX_APPROVED_COASTLINE_RINGS),poles:polarSettingsSchema,proceduralSeed:z.number().int().min(0).max(4294967295).optional(),
}).refine(v=>v.rings.reduce((n,r)=>n+r.length,0)<=MAX_APPROVED_COASTLINE_TOTAL,"The approved coastline has too many vertices.");
export type ApprovedCoastlines=z.infer<typeof approvedCoastlinesSchema>;
