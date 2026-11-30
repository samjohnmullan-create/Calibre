import { supabase } from "@/integrations/supabase/client";
import type { SpeciesDraftModel, ValidatedSpeciesDraft } from "@/lib/ek/species-draft";

type DraftResult = { ok: true; draft: ValidatedSpeciesDraft; elapsedMs: number } | { ok: false; error: string };

export async function requestSpeciesDraft(input: {
  projectId: string; brief: string; model: SpeciesDraftModel; groupCount: number;
}): Promise<DraftResult> {
  const { data: { session } } = await supabase.auth.getSession();
  if (!session) return { ok: false, error: "Sign in again before generating a draft." };
  const res = await fetch("/api/draft-species", {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: "Bearer " + session.access_token },
    body: JSON.stringify(input),
  });
  if (!res.ok || !res.body || !res.headers.get("Content-Type")?.includes("application/x-ndjson")) {
    const parsed = await res.json().catch(() => null);
    return { ok: false, error: typeof parsed?.error === "string" ? parsed.error : `Calibre could not start this draft (HTTP ${res.status}).` };
  }
  const reader = res.body.pipeThrough(new TextDecoderStream()).getReader();
  let buffer = "";
  try {
    for (;;) {
      const part = await reader.read();
      if (part.done) break;
      buffer += part.value;
      let newline = buffer.indexOf("\n");
      while (newline !== -1) {
        const line = buffer.slice(0, newline);
        buffer = buffer.slice(newline + 1);
        if (line) {
          const event = JSON.parse(line);
          if (event.type === "result") return event.result as DraftResult;
        }
        newline = buffer.indexOf("\n");
      }
    }
  } finally {
    await reader.cancel().catch(() => {});
  }
  return { ok: false, error: "The connection closed before the model returned its draft. Try again." };
}
