import { createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/api/spark-maintenance")({
  staticData: { sitemap: false },
  server: {
    handlers: {
      GET: async ({ request }) => {
        const { handleSparkMaintenance } = await import("@/lib/ek/ai/spark-maintenance.server");
        return handleSparkMaintenance(request);
      },
    },
  },
});
