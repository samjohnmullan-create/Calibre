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
      const [account, catalogue, images] = await Promise.all([
        fetch("https://openrouter.ai/api/v1/key", { headers, signal: AbortSignal.timeout(15000) }),
        fetch("https://openrouter.ai/api/v1/models?output_modalities=all", { headers, signal: AbortSignal.timeout(15000) }),
        fetch("https://openrouter.ai/api/v1/images/models", { headers, signal: AbortSignal.timeout(15000) }).catch(() => null),
      ]);
      if (!account.ok || !catalogue.ok) return { connected: false, models: [], error: "OpenRouter connection check failed (" + account.status + "/" + catalogue.status + ")." };
      const body = await catalogue.json() as { data?: Array<{ id: string; name: string; pricing?: { prompt?: string; completion?: string }; architecture?: { input_modalities?: string[]; output_modalities?: string[] } }> };
      const imageBody = images?.ok ? await images.json().catch(() => null) as typeof body : null;
      const merged = new Map((body.data ?? []).map(m => [m.id, m]));
      for (const m of imageBody?.data ?? []) {
        const previous = merged.get(m.id);
        merged.set(m.id, { ...previous, ...m, pricing: m.pricing ?? previous?.pricing, architecture: { input_modalities: [...new Set([...(previous?.architecture?.input_modalities ?? []), ...(m.architecture?.input_modalities ?? [])])], output_modalities: [...new Set([...(previous?.architecture?.output_modalities ?? []), ...(m.architecture?.output_modalities ?? []), "image"])] } });
      }
      return { connected: true, error: imageBody ? "" : "Dedicated image catalogue unavailable; showing general models.", models: [...merged.values()].filter(m => typeof m.id === "string").map(m => ({ id: m.id, name: m.name || m.id, input: m.architecture?.input_modalities ?? [], output: m.architecture?.output_modalities ?? [], prompt: m.pricing?.prompt ?? "", completion: m.pricing?.completion ?? "" })) };
    } catch { return { connected: false, models: [], error: "OpenRouter could not be reached." }; }
  });
