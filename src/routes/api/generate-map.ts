import { createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/api/generate-map")({
  staticData: { sitemap: false },
  server: {
    handlers: {
      POST: async ({ request }) => {
        const { handleMapArtworkRequest } = await import("@/lib/ek/ai/map-artwork-request.server");
        return handleMapArtworkRequest(request);
      },
    },
  },
});
