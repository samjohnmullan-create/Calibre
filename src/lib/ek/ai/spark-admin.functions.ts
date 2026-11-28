import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

export const sparkCatalogue = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { data: admin, error } = await context.supabase.rpc("has_role", { _user_id: context.userId, _role: "admin" });
    if (error || !admin) throw new Error("Administrator access required.");
    const key = process.env.OPENROUTER_API_KEY?.trim();
    if (!key) return { connected: false, models: [], error: "OpenRouter key is not configured on the server." };
    try {
      const headers = { Authorization: "Bearer " + key };
      const [account, catalogue] = await Promise.all([
        fetch("https://openrouter.ai/api/v1/key", { headers, signal: AbortSignal.timeout(15000) }),
        fetch("https://openrouter.ai/api/v1/models", { headers, signal: AbortSignal.timeout(15000) }),
      ]);
      if (!account.ok || !catalogue.ok) return { connected: false, models: [], error: "OpenRouter connection check failed (" + account.status + "/" + catalogue.status + ")." };
      const body = await catalogue.json() as { data?: Array<{ id: string; name: string; pricing?: { prompt?: string; completion?: string }; architecture?: { input_modalities?: string[]; output_modalities?: string[] } }> };
      return { connected: true, error: "", models: (body.data ?? []).filter(m => typeof m.id === "string").map(m => ({ id: m.id, name: m.name || m.id, input: m.architecture?.input_modalities ?? [], output: m.architecture?.output_modalities ?? [], prompt: m.pricing?.prompt ?? "", completion: m.pricing?.completion ?? "" })) };
    } catch { return { connected: false, models: [], error: "OpenRouter could not be reached." }; }
  });
