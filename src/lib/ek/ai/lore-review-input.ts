import { z } from "zod";
import {REVIEW_AREAS} from "@/lib/ek/review-extras";
import { loreReviewModelSchema, loreReviewScopeSchema } from "@/lib/ek/lore-review";
export const projectInput = z.object({ projectId: z.string().uuid() });
export const reviewInput = projectInput.extend({
  entryId: z.string().uuid(),
  name: z.string().max(300),
  type: z.string().max(80),
  summary: z.string().max(4000),
  text: z.string().max(120000),
  properties: z.array(z.object({ key: z.string().max(200), value: z.string().max(20000) })).max(600),
  model: loreReviewModelSchema.default("auto"),
  scope: loreReviewScopeSchema.default("facts"),
  suggestMissing: z.boolean().default(true),
  reviewAll: z.boolean().default(false),
  reviewArea:z.enum(REVIEW_AREAS).default("all"),
  snapshot: z.string().regex(/^[0-9a-f]{64}$/),
}).refine((data) => JSON.stringify(data).length <= 181000, "This entry exceeds the review context limit. Review it in sections.");

