import { useEffect, useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import {
  Map,
  Plus,
  Layers,
  MapPin,
  Loader2,
  Globe,
  Upload,
  Layers3,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { useMaps, useCreateMap } from "@/lib/ek/map-queries";
import { useMyRole } from "@/lib/ek/queries";
import { useSignedUrl } from "@/hooks/use-signed-url";
import { LayerPanel } from "@/components/ek/atlas/LayerPanel";
import { PageLoading, PageLoadError, PageNotFound } from "@/components/ek/PageLoading";
import { CreateMapDialog } from "@/components/ek/atlas/CreateMapDialog";
import { useRealmSummaries } from "@/lib/ek/geographic-realm-data";
import { useSupabase } from "@/integrations/supabase/client";
import { useQuery } from "@tanstack/react-query";
import { readAllPages } from "@/lib/ek/pagination";
import { loadImportSession } from "@/lib/ek/atlas-import-session";

export const Route = createFileRoute("/_authenticated/p/$projectId/atlas/")({
  errorComponent: PageLoadError,
  notFoundComponent: PageNotFound,
  staticData: { sitemap: false },
  component: AtlasIndex,
});

function MapArtwork({ mapId }: { mapId: string }) {
  const url = useSignedUrl("artwork", mapId, 600);
  if (!url)
    return (
      <div className="aspect-video bg-secondary/50 flex items-center justify-center">
        <Map className="h-12 w-12 text-muted-foreground/20" />
      </div>
    );
  return (
    <div className="aspect-video bg-secondary/50 overflow-hidden">
      <img
        src={url}
        alt=""
        loading="lazy"
        className="h-full w-full object-cover"
      />
    </div>
  );
}

function AtlasIndex() {
  const { projectId } = Route.useParams();
  const { data: maps, isLoading, error, refetch } = useMaps(projectId);
  const { data: role } = useMyRole(projectId);
  const createMap = useCreateMap(projectId);
  const canEdit = role === "owner" || role === "editor";
  const [creating, setCreating] = useState(false);
  const [name, setName] = useState("");
  const [panelMapId, setPanelMapId] = useState<string | null>(null);
  const [createOpen, setCreateOpen] = useState(false);
  const db = useSupabase();
  const realmSummaries = useRealmSummaries(projectId);
  const worlds = useQuery({
    queryKey: ["worlds", projectId],
    queryFn: async () => {
      const { data, error } = await db
        .from("worlds")
        .select("id,name")
        .eq("project_id", projectId)
        .order("name");
      if (error) throw error;
      return data ?? [];
    },
  });
  const featureCounts = useQuery({
    queryKey: ["atlas-index-feature-counts", projectId],
    queryFn: async () => {
      const rows = await readAllPages(async (from, size) => {
        const r = await db
          .from("map_features")
          .select("map_id")
          .eq("project_id", projectId)
          .range(from, from + size - 1);
        if (r.error) throw r.error;
        return r.data ?? [];
      });
      const counts: Record<string, number> = {};
      rows.forEach((r) => {
        counts[r.map_id] = (counts[r.map_id] ?? 0) + 1;
      });
      return counts;
    },
  });
  useEffect(() => {
    const pending = loadImportSession(projectId);
    if (!pending) return;
    const map = maps?.find((m) => m.id === pending.mapId);
    if (map && panelMapId !== pending.mapId) setPanelMapId(pending.mapId);
  }, [projectId, maps, panelMapId]);

  const handleCreate = async () => {
    if (!name.trim()) return;
    try {
      await createMap.mutateAsync({ name: name.trim() });
      setName("");
      setCreating(false);
    } catch {
      // Error handled by mutation
    }
  };

  if (isLoading) return <PageLoading label="Loading your maps…" />;
  if (error)
    return (
      <PageLoadError
        message="The Atlas couldn't load your maps."
        onRetry={() => refetch()}
      />
    );

  return (
    <div className="space-y-8 animate-fade-in">
      <div className="flex items-start justify-between">
        <div>
          <h1 className="text-3xl font-bold tracking-tight flex items-center gap-3">
            <Map className="h-8 w-8 text-primary" />
            The Atlas
          </h1>
          <p className="text-muted-foreground mt-2">
            Interactive maps of your world — continents, regions, and points of
            interest.
          </p>
        </div>
        {canEdit && (
          <div className="flex flex-wrap gap-2">
            <Button variant="secondary" asChild>
              <Link to="/p/$projectId/atlas/v2" params={{ projectId }} search={{}}>
                <Layers3 className="mr-1.5 h-4 w-4" />
                Atlas V2
              </Link>
            </Button>
            <Button variant="outline" asChild>
              <Link
                to="/p/$projectId/atlas/import"
                params={{ projectId }}
                search={{}}
              >
                <Upload className="mr-1.5 h-4 w-4" />
                Import map
              </Link>
            </Button>
            <Button onClick={() => setCreateOpen(true)}>
              <Plus className="mr-1.5 h-4 w-4" />
              Create map
            </Button>
          </div>
        )}
      </div>
      {canEdit && (
        <CreateMapDialog
          projectId={projectId}
          open={createOpen}
          onOpenChange={setCreateOpen}
          realms={realmSummaries.data ?? []}
          worlds={worlds.data ?? []}
          disabled={realmSummaries.isPending || worlds.isPending}
        />
      )}

      {creating && (
        <Card className="border-primary/30">
          <CardHeader className="pb-3">
            <CardTitle className="text-lg">New map</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="flex gap-3 items-end">
              <div className="flex-1 space-y-1.5">
                <Label htmlFor="map-name">Map name</Label>
                <Input
                  id="map-name"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="e.g. The Known World"
                  onKeyDown={(e) => e.key === "Enter" && handleCreate()}
                  autoFocus
                />
              </div>
              <Button
                onClick={handleCreate}
                disabled={!name.trim() || createMap.isPending}
              >
                {createMap.isPending && (
                  <Loader2 className="mr-1.5 h-4 w-4 animate-spin" />
                )}
                Create
              </Button>
              <Button variant="ghost" onClick={() => setCreating(false)}>
                Cancel
              </Button>
            </div>
          </CardContent>
        </Card>
      )}

      {panelMapId && (
        <LayerPanel
          projectId={projectId}
          mapId={panelMapId}
          onClose={() => setPanelMapId(null)}
        />
      )}

      {!maps?.length ? (
        <Card className="border-dashed">
          <CardContent className="flex flex-col items-center justify-center py-16 text-center">
            <Globe className="h-16 w-16 text-muted-foreground/20 mb-4" />
            <h3 className="text-lg font-semibold mb-2">No maps yet</h3>
            <p className="text-sm text-muted-foreground max-w-md mb-6">
              Create your first map to start charting your world. Upload
              artwork, draw regions, and place points of interest.
            </p>
            {canEdit && (
              <Button onClick={() => setCreating(true)}>
                <Plus className="mr-1.5 h-4 w-4" />
                Create your first map
              </Button>
            )}
          </CardContent>
        </Card>
      ) : (
        <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
          {maps.map((map) => (
            <Card
              key={map.id}
              className="group overflow-hidden transition-all hover:shadow-lg hover:border-primary/30"
            >
              <Link
                to="/p/$projectId/atlas/$mapId"
                params={{ projectId, mapId: map.id }}
                search={{}}
              >
                <MapArtwork mapId={map.id} />
                <CardHeader className="pb-2">
                  <CardTitle className="text-lg group-hover:text-primary transition-colors">
                    {map.name}
                  </CardTitle>
                  {map.description && (
                    <CardDescription className="line-clamp-2">
                      {map.description}
                    </CardDescription>
                  )}
                </CardHeader>
                <CardContent className="pt-0">
                  <div className="flex items-center gap-4 text-xs text-muted-foreground">
                    <span className="flex items-center gap-1">
                      <MapPin className="h-3 w-3" />
                      {featureCounts.data?.[map.id] ?? 0} features
                    </span>
                    <span>{map.type}</span>
                    {map.map_kind === "named_geography" && (
                      <span>Lore-geography map</span>
                    )}
                    {map.lore_entry_id && <span>Lore-linked</span>}
                    {map.world_id && (
                      <span>
                        {worlds.data?.find((w) => w.id === map.world_id)?.name ??
                          "Shared world"}
                      </span>
                    )}
                    {map.zoom_min !== 1 || map.zoom_max !== 8 ? (
                      <span>
                        {map.zoom_min}–{map.zoom_max}× zoom
                      </span>
                    ) : null}
                  </div>
                </CardContent>
              </Link>
              {canEdit && (
                <div className="px-6 pb-4">
                  <Button
                    variant="ghost"
                    size="sm"
                    className="text-xs text-muted-foreground"
                    onClick={(e) => {
                      e.preventDefault();
                      setPanelMapId(panelMapId === map.id ? null : map.id);
                    }}
                  >
                    <Layers className="mr-1 h-3 w-3" />
                    Layers
                  </Button>
                </div>
              )}
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
