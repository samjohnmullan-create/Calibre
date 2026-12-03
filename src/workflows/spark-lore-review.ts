import type { DurableLoreRef } from "@/lib/ek/ai/durable-lore-review.server";

export async function sparkLoreReviewWorkflow(ref: DurableLoreRef) {
  "use workflow";
  await performReview(ref);
}
async function performReview(ref: DurableLoreRef) {
  "use step";
  console.info("Spark review step", ref.id);
  const { executeDurableLoreReview } = await import("@/lib/ek/ai/durable-lore-review.server");
  await executeDurableLoreReview(ref);
}
// Paid providers do not have a reliable idempotency key. Never automatically repeat
// an ambiguous generation. The DB attempt expires and its charge is reconciled.
performReview.maxRetries = 0;
