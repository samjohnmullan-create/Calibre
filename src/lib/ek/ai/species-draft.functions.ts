import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { speciesDraftInput } from "@/lib/ek/species-draft";

export const suggestSpeciesDraft = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => speciesDraftInput.parse(input))
  .handler(async ({ data, context }) => {
    const { data: allowed, error } = await context.supabase.rpc("can_edit_project", { _project: data.projectId });
    if (error || !allowed) return { ok: false as const, error: "Only project owners and editors can draft a species." };
    const key = process.env.OPENROUTER_API_KEY?.trim();
    if (!key) return { ok: false as const, error: "OpenRouter is unavailable on this server." };
    const { charged } = await import("./coins.server");
    const { generateSpeciesDraft } = await import("./species-draft.server");
    return charged(context.userId, "write", async () => {
      const startedAt = Date.now();
      try {
        const draft = await generateSpeciesDraft(key, data.model, data.brief, data.groupCount);
        return { ok: true as const, draft, elapsedMs: Date.now() - startedAt };
      } catch (error) {
        return { ok: false as const, error: error instanceof Error ? error.message : "Could not draft this species." };
      }
    });
  });
