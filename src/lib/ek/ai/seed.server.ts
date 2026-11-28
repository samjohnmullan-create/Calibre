import { createOpenAI } from "@ai-sdk/openai";
import { createOpenAICompatible } from "@ai-sdk/openai-compatible";
import { NoObjectGeneratedError, Output, streamText } from "ai";
import { z } from "zod";
import { createLovableAiGatewayRunIdFetch } from "./run-id.server";

export const seedSchema = z.object({
  name: z.string(),
  summary: z.string(),
  properties: z.array(z.object({ key: z.string(), value: z.string() })),
  rationale: z.string(),
});
export type SeedSuggestion = z.infer<typeof seedSchema>;

export class GatewayError extends Error { constructor(public status: number, message: string) { super(message); } }

export async function suggestSeed(input: { prompt: string; imageDataUrl: string | null; model?: string; effort?: "low" | "medium" }): Promise<SeedSuggestion> {
  return runStructured(seedSchema,
    "You are a worldbuilding assistant for a fictional map. Propose ONE new place that fits the surrounding world, the visible terrain in the map crop, and the existing names' linguistic style. " +
    "Never reuse an existing name. Summary: 1-3 evocative sentences. Properties: fill the requested property keys with short plausible values (use an empty string if unknowable). Rationale: one sentence on why it fits what you see.",
    input.prompt, input.imageDataUrl, input.model, input.effort);
}

/** One structured (schema-validated) Lovable AI call with an optional image. */
export async function runStructured<T extends z.ZodTypeAny>(schema: T, instructions: string, text: string, imageDataUrl: string | null, model = "openai/gpt-6-astra", effort: "low" | "medium" = "low"): Promise<z.infer<T>> {
  const apiKey = process.env.LOVABLE_API_KEY;
  if (!apiKey) throw new GatewayError(401, "AI is not configured for this app.");
  const runIdFetch = createLovableAiGatewayRunIdFetch();
  const provider = createOpenAI({
    baseURL: "https://ai.gateway.lovable.dev/v1", apiKey,
    headers: { "Lovable-API-Key": apiKey, "X-Lovable-AIG-SDK": "vercel-ai-sdk" },
    fetch: runIdFetch.fetch,
  });
  const content: Array<{ type: "text"; text: string } | { type: "image"; image: string }> = [{ type: "text", text }];
  if (imageDataUrl) content.push({ type: "image", image: imageDataUrl });
  // Gemini is served on Chat Completions only; OpenAI models use Responses.
  const chatModel = model.startsWith("google/")
    ? createOpenAICompatible({ name: "lovable", baseURL: "https://ai.gateway.lovable.dev/v1", apiKey, supportsStructuredOutputs: true,
        headers: { "Lovable-API-Key": apiKey, "X-Lovable-AIG-SDK": "vercel-ai-sdk" }, fetch: runIdFetch.fetch }).chatModel(model)
    : provider.responses(model);
  const result = streamText({
    model: chatModel,
    instructions,
    messages: [{ role: "user", content }],
    output: Output.object({ schema }),
    maxRetries: 0,
    providerOptions: { openai: { forceReasoning: true, reasoningEffort: effort, reasoningSummary: "auto", store: false, include: ["reasoning.encrypted_content"] } },
  });
  try {
    return (await result.output) as z.infer<T>;
  } catch (e) {
    if (NoObjectGeneratedError.isInstance(e)) throw new GatewayError(500, "The AI returned an unusable answer. Try again.");
    const status = (e as { statusCode?: number }).statusCode ?? 500;
    console.error("seed AI error", e);
    if (status === 402) throw new GatewayError(402, "Spark is temporarily unavailable. Please try again later.");
    if (status === 429) throw new GatewayError(429, "The AI is busy right now. Wait a moment and try again.");
    if (status === 403) throw new GatewayError(403, "AI access is blocked for this workspace.");
    throw new GatewayError(status, "The AI request failed.");
  }
}
