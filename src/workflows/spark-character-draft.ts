import type { DurableCharacterRef } from "@/lib/ek/ai/durable-character-draft.server";

export async function sparkCharacterDraftWorkflow(ref: DurableCharacterRef) {
  "use workflow";
  await performDraft(ref);
}
async function performDraft(ref: DurableCharacterRef) {
  "use step";
  console.info("Spark character draft step", ref.id);
  const {executeDurableCharacterDraft} = await import("@/lib/ek/ai/durable-character-draft.server");
  await executeDurableCharacterDraft(ref);
}
// Provider calls may already have been billed. A failed attempt is recovered
// through the private queue and coin ledger, not blindly replayed.
performDraft.maxRetries = 0;
