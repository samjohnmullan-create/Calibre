import { createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/api/draft-species")({
  staticData: { sitemap: false },
  server: { handlers: { POST: async ({ request }) => request.headers.get("X-Calibre-Draft")==="offspring" ? (await import("@/lib/ek/ai/offspring-draft-request.server")).handleOffspringDraftRequest(request) : (await import("@/lib/ek/ai/species-draft-request.server")).handleSpeciesDraftRequest(request) } },
});
