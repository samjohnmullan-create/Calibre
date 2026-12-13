import { createFileRoute } from "@tanstack/react-router";
import { AtlasV2Workspace } from "@/components/ek/atlas/AtlasV2Workspace";
import { PageLoadError, PageNotFound } from "@/components/ek/PageLoading";

export const Route = createFileRoute("/_authenticated/p/$projectId/atlas/v2")({
  validateSearch: (search: Record<string, unknown>): { mapId?: string } => ({
    ...(typeof search.mapId === "string" ? { mapId: search.mapId } : {}),
  }),
  errorComponent: PageLoadError,
  notFoundComponent: PageNotFound,
  staticData: { sitemap: false },
  head: () => ({
    meta: [
      { title: "Atlas V2 — Forge & Ink" },
      { name: "description", content: "Compile reviewable map placements from canonical lore." },
    ],
  }),
  component: AtlasV2Route,
});
function AtlasV2Route() {
  const { projectId } = Route.useParams(),
    { mapId } = Route.useSearch();
  return <AtlasV2Workspace projectId={projectId} mapId={mapId} />;
}
