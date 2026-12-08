import {z} from "zod";
import {polarSettingsSchema} from "./polar-settings";
const coordinate=z.number().min(0).max(1);
export const approvedCoastlinesSchema=z.object({
 version:z.literal(1),rings:z.array(z.array(z.tuple([coordinate,coordinate])).min(3).max(64)).min(1).max(60),poles:polarSettingsSchema,
});
export type ApprovedCoastlines=z.infer<typeof approvedCoastlinesSchema>;
