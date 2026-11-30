import { createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/api/draft-species")({
  staticData: { sitemap: false },
  server: { handlers: { POST: async ({ request }) => (await import("@/lib/ek/ai/species-draft-request.server")).handleSpeciesDraftRequest(request) } },
});
