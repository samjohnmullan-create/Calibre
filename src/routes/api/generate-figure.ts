import { createFileRoute } from "@tanstack/react-router";
export const Route = createFileRoute("/api/generate-figure")({
  staticData: { sitemap: false },
  server: { handlers: { POST: async ({request}) => {
    try { return await (await import("@/lib/ek/ai/figure-request.server")).handleFigureRequest(request); }
    catch (error) {
      console.error("[Spark figure] handler failed to load", error instanceof Error ? error.name : "unknown");
      return new Response("Figure generation is temporarily unavailable (server handler).", {status:503,headers:{"Content-Type":"text/plain; charset=utf-8","Cache-Control":"no-store","X-Image-Replay":"disabled"}});
    }
  } } },
});
