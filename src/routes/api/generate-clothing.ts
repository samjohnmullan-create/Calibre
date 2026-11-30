import { createFileRoute } from "@tanstack/react-router";
export const Route = createFileRoute("/api/generate-clothing")({
  staticData: { sitemap: false },
  server: { handlers: { POST: async ({request}) => (await import("@/lib/ek/ai/clothing-request.server")).handleClothingRequest(request) } },
});
