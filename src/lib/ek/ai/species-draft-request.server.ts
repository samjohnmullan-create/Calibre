import { speciesDraftInput } from "@/lib/ek/species-draft";
import { charged } from "./coins.server";
import { generateSpeciesDraft } from "./species-draft.server";
import { clientFromRequest } from "./user-client.server";

export async function handleSpeciesDraftRequest(request: Request): Promise<Response> {
  const caller = await clientFromRequest(request).catch(() => null);
  if (!caller) return Response.json({ error: "Sign in again before generating a draft." }, { status: 401 });
  const input = speciesDraftInput.safeParse(await request.json().catch(() => null));
  if (!input.success) return Response.json({ error: "Check the brief, model, and group count." }, { status: 400 });
  const { projectId, brief, model, groupCount } = input.data;
  const { data: allowed, error } = await caller.supabase.rpc("can_edit_project", { _project: projectId });
  if (error || !allowed) return Response.json({ error: "Only project owners and editors can draft a species." }, { status: 403 });
  const key = process.env.OPENROUTER_API_KEY?.trim();
  if (!key) return Response.json({ error: "The Calibre server has no OpenRouter API key configured." }, { status: 503 });

  const abort = new AbortController();
  const stop = () => abort.abort();
  const encoder = new TextEncoder();
  let heartbeat: ReturnType<typeof setInterval> | undefined;
  let closed = false;
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      const send = (event: object) => {
        if (!closed) controller.enqueue(encoder.encode(JSON.stringify(event) + "\n"));
      };
      if (request.signal.aborted) stop();
      request.signal.addEventListener("abort", stop, { once: true });
      send({ type: "progress" });
      heartbeat = setInterval(() => send({ type: "progress" }), 5000);
      void (async () => {
        try {
          const result = await charged(caller.userId, "write", async () => {
            const startedAt = Date.now();
            try {
              const draft = await generateSpeciesDraft(key, model, brief, groupCount, abort.signal);
              abort.signal.throwIfAborted();
              return { ok: true as const, draft, elapsedMs: Date.now() - startedAt };
            } catch (error) {
              return { ok: false as const, error: error instanceof Error ? error.message : "Could not draft this species." };
            }
          });
          send({ type: "result", result });
        } catch {
          send({ type: "result", result: { ok: false, error: "Calibre could not check Spark usage. Please try again." } });
        } finally {
          clearInterval(heartbeat);
          request.signal.removeEventListener("abort", stop);
          if (!closed) { closed = true; controller.close(); }
        }
      })();
    },
    cancel() {
      closed = true;
      clearInterval(heartbeat);
      stop();
    },
  });
  return new Response(stream, { headers: {
    "Content-Type": "application/x-ndjson; charset=utf-8",
    "Cache-Control": "no-store, no-transform",
    "X-Accel-Buffering": "no",
  } });
}
