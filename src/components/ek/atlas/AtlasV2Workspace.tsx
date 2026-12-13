import { useEffect, useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, useNavigate } from "@tanstack/react-router";
import {
  AlertTriangle,
  ArrowLeft,
  Check,
  CheckCircle2,
  ChevronRight,
  CircleHelp,
  ExternalLink,
  Layers3,
  Loader2,
  Lock,
  Map as MapIcon,
  MapPin,
  RefreshCw,
  Save,
  Search,
  Unlock,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { qk, useMaps, useMyRole, useSignedUrl } from "@/lib/ek/api";
import { readAtlasV2Source } from "@/lib/ek/atlas-v2-data";
import { materializeAtlasV2 } from "@/lib/ek/atlas-v2-materialize";
import {
  applyAtlasV2Overrides,
  atlasV2ApprovedItems,
  atlasV2Counts,
  atlasV2OverridesSchema,
  parseAtlasV2Geometry,
  type AtlasV2ManifestItem,
  type AtlasV2Overrides,
  type AtlasV2Override,
  type AtlasV2Status,
} from "@/lib/ek/atlas-v2-manifest";
import { loreOverlayDefinitions } from "@/lib/ek/atlas-lore-binding-schema";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";
import type { Pt } from "@/lib/ek/geometry";

const statusLabel: Record<AtlasV2Status, string> = {
  placed: "On map",
  candidate: "Candidate",
  unresolved: "Needs placement",
  excluded: "Excluded",
  conflict: "Needs repair",
};
const statusStyle: Record<AtlasV2Status, string> = {
  placed: "border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300",
  candidate: "border-sky-500/30 bg-sky-500/10 text-sky-700 dark:text-sky-300",
  unresolved: "border-amber-500/30 bg-amber-500/10 text-amber-700 dark:text-amber-300",
  excluded: "border-border bg-muted text-muted-foreground",
  conflict: "border-destructive/30 bg-destructive/10 text-destructive",
};
const emptyOverride = (): AtlasV2Override => ({
  geometry: null,
  locked: false,
  approved: false,
  excluded: false,
});
function savedOverrides(key: string): AtlasV2Overrides {
  try {
    const parsed = atlasV2OverridesSchema.safeParse(JSON.parse(localStorage.getItem(key) ?? "{}"));
    return parsed.success ? parsed.data : {};
  } catch {
    return {};
  }
}
function Geometry({ item, onClick }: { item: AtlasV2ManifestItem; onClick?: (p: Pt) => void }) {
  if (!item.geometry) return null;
  const points = item.geometry.map((p) => p.map((v) => v * 100).join(",")).join(" ");
  if (loreOverlayDefinitions[item.kind].shape === "marker")
    return (
      <button
        type="button"
        aria-label={`Select ${item.name}`}
        onClick={
          onClick
            ? (e) => {
                e.stopPropagation();
                onClick(item.geometry![0]);
              }
            : undefined
        }
        className="absolute z-10 grid size-5 -translate-x-1/2 -translate-y-1/2 place-items-center rounded-full border-2 border-white bg-sky-600 text-white shadow-lg transition hover:scale-125"
        style={{ left: `${item.geometry[0][0] * 100}%`, top: `${item.geometry[0][1] * 100}%` }}
      >
        <span className="size-1.5 rounded-full bg-white" />
      </button>
    );
  return (
    <svg
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 h-full w-full"
      viewBox="0 0 100 100"
      preserveAspectRatio="none"
    >
      <polygon
        points={points}
        fill={loreOverlayDefinitions[item.kind].shape === "area" ? "rgba(14,116,144,.18)" : "none"}
        stroke="#0e7490"
        strokeWidth=".45"
        vectorEffect="non-scaling-stroke"
      />
    </svg>
  );
}

export function AtlasV2Workspace({ projectId, mapId }: { projectId: string; mapId?: string }) {
  const navigate = useNavigate(),
    qc = useQueryClient();
  const { data: maps = [], isLoading: mapsLoading } = useMaps(projectId),
    { data: role } = useMyRole(projectId);
  const canEdit = role === "owner" || role === "editor";
  const eligibleMaps = maps.filter((m) => m.realm_id),
    selectedMap = eligibleMaps.find((m) => m.id === mapId) ?? eligibleMaps[0];
  const selectedMapId = selectedMap?.id ?? "",
    realmId = selectedMap?.realm_id ?? "";
  const { data: artUrl } = useSignedUrl(selectedMap?.image_path);
  const source = useQuery({
    queryKey: ["atlas-v2-source", projectId, selectedMapId],
    enabled: !!selectedMapId && !!realmId,
    queryFn: () => readAtlasV2Source(supabase, projectId, selectedMapId, realmId),
  });
  const storageKey = `calibre:atlas-v2:${projectId}:${selectedMapId}`;
  const [overrides, setOverrides] = useState<AtlasV2Overrides>({}),
    [loadedStorageKey, setLoadedStorageKey] = useState("");
  const [filter, setFilter] = useState<"all" | AtlasV2Status>("all"),
    [query, setQuery] = useState(""),
    [selectedId, setSelectedId] = useState<string | null>(null),
    [geometryText, setGeometryText] = useState(""),
    [saving, setSaving] = useState(false);
  useEffect(() => {
    setOverrides(savedOverrides(storageKey));
    setSelectedId(null);
    setLoadedStorageKey(storageKey);
  }, [storageKey]);
  useEffect(() => {
    if (loadedStorageKey === storageKey)
      try {
        localStorage.setItem(storageKey, JSON.stringify(overrides));
      } catch {
        /* Browser storage is optional. */
      }
  }, [overrides, storageKey, loadedStorageKey]);
  const manifest = useMemo(
    () => (source.data ? applyAtlasV2Overrides(source.data.manifest, overrides) : null),
    [source.data, overrides],
  );
  const selected = manifest?.items.find((i) => i.entryId === selectedId) ?? null;
  useEffect(() => {
    setGeometryText(selected?.geometry ? JSON.stringify(selected.geometry) : "");
  }, [selectedId, selected?.geometry]);
  const counts = useMemo(() => atlasV2Counts(manifest?.items ?? []), [manifest]);
  const approved = manifest ? atlasV2ApprovedItems(manifest) : [];
  const visible = useMemo(
    () =>
      manifest?.items.filter(
        (i) =>
          (filter === "all" || i.status === filter) &&
          (!query.trim() ||
            `${i.name} ${i.type}`.toLowerCase().includes(query.trim().toLowerCase())),
      ) ?? [],
    [manifest, filter, query],
  );
  function chooseMap(id: string) {
    void navigate({ to: "/p/$projectId/atlas/v2", params: { projectId }, search: { mapId: id } });
  }
  function change(
    item: AtlasV2ManifestItem,
    patch: Partial<AtlasV2Override>,
    resetGeometry = false,
  ) {
    if (!canEdit || item.source === "existing" || item.status === "conflict") return;
    const old = overrides[item.entryId] ?? {
      ...emptyOverride(),
      geometry: resetGeometry ? null : item.geometry,
      locked: item.locked,
      approved: item.approved,
      excluded: item.status === "excluded",
    };
    setOverrides((current) => ({ ...current, [item.entryId]: { ...old, ...patch } }));
  }
  function pointFromEvent(event: React.MouseEvent<HTMLDivElement>) {
    if (
      !selected ||
      !canEdit ||
      selected.locked ||
      selected.source === "existing" ||
      selected.status === "conflict" ||
      loreOverlayDefinitions[selected.kind].shape !== "marker"
    )
      return;
    const rect = event.currentTarget.getBoundingClientRect(),
      p: Pt = [
        Math.max(0, Math.min(1, (event.clientX - rect.left) / rect.width)),
        Math.max(0, Math.min(1, (event.clientY - rect.top) / rect.height)),
      ];
    change(selected, {
      geometry: [p.map((v) => Number(v.toFixed(5))) as Pt],
      approved: false,
      excluded: false,
    });
  }
  function applyGeometry() {
    if (!selected) return;
    try {
      const geometry = parseAtlasV2Geometry(selected.kind, JSON.parse(geometryText));
      if (!geometry)
        throw Error(
          "Geometry does not match this layer. Use one point for a marker, two or more for a route, or three or more for an area; coordinates must be between 0 and 1.",
        );
      change(selected, { geometry, approved: false, excluded: false });
      toast.success("Draft geometry updated");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Enter a valid JSON coordinate array.");
    }
  }
  async function save() {
    if (!manifest || !selectedMap || !approved.length) return;
    setSaving(true);
    try {
      const result = await materializeAtlasV2(
        supabase,
        projectId,
        selectedMap.id,
        realmId,
        manifest,
      );
      if (result.failed.length)
        toast.warning(
          `${result.failed.length} placement${result.failed.length === 1 ? "" : "s"} still need attention. Nothing was deleted; retry is safe.`,
        );
      const saved = result.saved + result.updated;
      if (saved)
        toast.success(
          `${saved} approved placement${saved === 1 ? "" : "s"} saved${result.alreadyPlaced ? `; ${result.alreadyPlaced} already existed` : ""}.`,
        );
      else if (!result.failed.length) toast.info("No new placements needed saving.");
      await Promise.all([
        source.refetch(),
        qc.invalidateQueries({ queryKey: qk.features(selectedMap.id) }),
        qc.invalidateQueries({ queryKey: qk.layers(projectId) }),
        qc.invalidateQueries({ predicate: (q) => q.queryKey[0] === "entryFeatures" }),
      ]);
    } catch (error) {
      toast.error(
        error instanceof Error ? error.message : "Atlas V2 could not save the approved placements.",
      );
    } finally {
      setSaving(false);
    }
  }
  if (mapsLoading)
    return (
      <div className="workspace-page grid min-h-72 place-items-center">
        <Loader2 className="animate-spin text-primary" />
      </div>
    );
  return (
    <div className="min-h-full bg-background">
      <header className="border-b bg-card/60">
        <div className="mx-auto flex max-w-[1700px] flex-wrap items-center justify-between gap-4 px-4 py-5 md:px-7">
          <div className="flex min-w-0 items-center gap-3">
            <Button variant="ghost" size="icon" asChild>
              <Link
                to="/p/$projectId/atlas"
                params={{ projectId }}
                aria-label="Back to existing Atlas"
              >
                <ArrowLeft />
              </Link>
            </Button>
            <div>
              <div className="flex items-center gap-2">
                <p className="eyebrow">Atlas V2</p>
                <Badge
                  variant="outline"
                  className="border-sky-500/30 text-sky-700 dark:text-sky-300"
                >
                  Lore compiler
                </Badge>
              </div>
              <h1 className="mt-1 font-display text-2xl md:text-3xl">
                Build the map from what is already known.
              </h1>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <label className="sr-only" htmlFor="atlas-v2-map">
              World map
            </label>
            <select
              id="atlas-v2-map"
              className="min-h-11 max-w-72 rounded-md border bg-background px-3 text-sm"
              value={selectedMapId}
              onChange={(e) => chooseMap(e.target.value)}
            >
              {eligibleMaps.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.name}
                </option>
              ))}
            </select>
            {selectedMap && (
              <Button variant="outline" asChild>
                <Link
                  to="/p/$projectId/atlas/$mapId"
                  params={{ projectId, mapId: selectedMap.id }}
                  search={{ focus: undefined }}
                >
                  Open existing Atlas
                  <ExternalLink />
                </Link>
              </Button>
            )}
          </div>
        </div>
      </header>
      {!selectedMap ? (
        <div className="mx-auto max-w-2xl px-5 py-20 text-center">
          <MapIcon className="mx-auto size-10 text-muted-foreground" />
          <h2 className="mt-4 font-display text-2xl">Choose a world map to begin</h2>
          <p className="mt-2 text-sm text-muted-foreground">
            Atlas V2 compiles placements onto an existing map with a world assignment. Your current
            Atlas and maps are unchanged.
          </p>
          <Button className="mt-5" asChild>
            <Link to="/p/$projectId/atlas" params={{ projectId }}>
              Set up a map in Atlas
              <ChevronRight />
            </Link>
          </Button>
        </div>
      ) : (
        <main className="mx-auto max-w-[1700px] px-4 py-5 md:px-7">
          <section className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6">
            {(["placed", "candidate", "unresolved", "conflict", "excluded"] as const).map(
              (status) => (
                <button
                  key={status}
                  onClick={() => setFilter(status)}
                  className={cn(
                    "rounded-xl border bg-card p-3 text-left transition hover:border-primary/50",
                    filter === status && "ring-2 ring-primary/30",
                  )}
                >
                  <p className="text-xs text-muted-foreground">{statusLabel[status]}</p>
                  <p className="mt-1 font-display text-2xl">{counts[status]}</p>
                </button>
              ),
            )}
            <div className="col-span-2 rounded-xl border bg-card p-3 sm:col-span-1">
              <p className="text-xs text-muted-foreground">Approved to save</p>
              <p className="mt-1 font-display text-2xl">{approved.length}</p>
            </div>
          </section>
          <div className="mt-4 grid items-start gap-4 xl:grid-cols-[390px_minmax(0,1fr)]">
            <section className="overflow-hidden rounded-2xl border bg-card">
              <div className="border-b p-3">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <h2 className="font-semibold">Placement manifest</h2>
                    <p className="mt-0.5 text-xs text-muted-foreground">
                      Every eligible public, canonical geographic entry
                    </p>
                  </div>
                  <Button
                    variant="ghost"
                    size="icon"
                    aria-label="Rebuild from current lore"
                    onClick={() => void source.refetch()}
                    disabled={source.isFetching}
                  >
                    <RefreshCw className={source.isFetching ? "animate-spin" : ""} />
                  </Button>
                </div>
                <div className="relative mt-3">
                  <Search className="absolute left-3 top-3 size-4 text-muted-foreground" />
                  <Input
                    className="pl-9"
                    placeholder="Search names or types"
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                  />
                </div>
                <div className="mt-2 flex gap-1 overflow-x-auto pb-1">
                  {(
                    ["all", "unresolved", "candidate", "placed", "conflict", "excluded"] as const
                  ).map((value) => (
                    <Button
                      key={value}
                      size="sm"
                      variant={filter === value ? "secondary" : "ghost"}
                      className="shrink-0"
                      onClick={() => setFilter(value)}
                    >
                      {value === "all" ? "All" : statusLabel[value]}
                    </Button>
                  ))}
                </div>
              </div>
              <div className="max-h-[68vh] min-h-72 overflow-y-auto">
                {source.isLoading ? (
                  <div className="grid min-h-72 place-items-center">
                    <Loader2 className="animate-spin text-primary" />
                  </div>
                ) : source.error ? (
                  <div className="p-5 text-sm text-destructive">{source.error.message}</div>
                ) : visible.length ? (
                  visible.map((item) => (
                    <button
                      key={item.entryId}
                      onClick={() => setSelectedId(item.entryId)}
                      className={cn(
                        "flex w-full items-start gap-3 border-b px-3 py-3 text-left transition hover:bg-accent/60",
                        selectedId === item.entryId && "bg-accent",
                      )}
                    >
                      <span
                        className={cn(
                          "mt-1 size-2 shrink-0 rounded-full",
                          item.status === "placed"
                            ? "bg-emerald-500"
                            : item.status === "candidate"
                              ? "bg-sky-500"
                              : item.status === "conflict"
                                ? "bg-destructive"
                                : item.status === "unresolved"
                                  ? "bg-amber-500"
                                  : "bg-muted-foreground",
                        )}
                      />
                      <span className="min-w-0 flex-1">
                        <span className="flex items-center gap-1.5">
                          <span className="truncate text-sm font-medium">{item.name}</span>
                          {item.locked && (
                            <Lock className="size-3 shrink-0 text-muted-foreground" />
                          )}
                        </span>
                        <span className="mt-1 block text-xs capitalize text-muted-foreground">
                          {item.type} · {loreOverlayDefinitions[item.kind].label}
                        </span>
                        {item.reason && (
                          <span className="mt-1 line-clamp-2 block text-xs text-muted-foreground">
                            {item.reason}
                          </span>
                        )}
                      </span>
                      <ChevronRight className="mt-1 size-4 shrink-0 text-muted-foreground" />
                    </button>
                  ))
                ) : (
                  <p className="p-6 text-sm text-muted-foreground">No entries match this view.</p>
                )}
              </div>
              <div className="border-t bg-muted/20 px-3 py-2 text-xs text-muted-foreground">
                {manifest?.sourceCounts.otherRealm ?? 0} other-world ·{" "}
                {manifest?.sourceCounts.draft ?? 0} non-canonical ·{" "}
                {manifest?.sourceCounts.secret ?? 0} secret records omitted
              </div>
            </section>
            <div className="grid gap-4">
              <section className="overflow-hidden rounded-2xl border bg-card">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b px-4 py-3">
                  <div>
                    <h2 className="font-semibold">{selectedMap.name}</h2>
                    <p className="text-xs text-muted-foreground">
                      Normalized image coordinates · existing artwork and coastlines stay unchanged
                    </p>
                  </div>
                  <Badge variant="outline">{manifest?.items.length ?? 0} manifest records</Badge>
                </div>
                <div
                  className="relative min-h-80 overflow-hidden bg-muted/30 lg:min-h-[480px]"
                  onClick={pointFromEvent}
                  role={
                    selected && loreOverlayDefinitions[selected.kind].shape === "marker"
                      ? "button"
                      : undefined
                  }
                  tabIndex={
                    selected && loreOverlayDefinitions[selected.kind].shape === "marker"
                      ? 0
                      : undefined
                  }
                  aria-label={selected ? `Place ${selected.name} on the map` : undefined}
                >
                  {artUrl ? (
                    <img
                      src={artUrl}
                      alt={`${selectedMap.name} artwork`}
                      className="block h-auto w-full select-none"
                      draggable={false}
                    />
                  ) : (
                    <div className="grid min-h-80 place-items-center text-center text-sm text-muted-foreground lg:min-h-[480px]">
                      <div>
                        <MapIcon className="mx-auto mb-2 size-8" />
                        <p>No artwork on this map.</p>
                        <p>Coordinates can still be reviewed in the inspector.</p>
                      </div>
                    </div>
                  )}
                  {manifest?.items
                    .filter((i) => i.status === "placed" || i.status === "candidate")
                    .map((item) => (
                      <Geometry
                        key={item.entryId}
                        item={item}
                        onClick={() => setSelectedId(item.entryId)}
                      />
                    ))}
                  {selected &&
                    loreOverlayDefinitions[selected.kind].shape === "marker" &&
                    canEdit &&
                    !selected.locked &&
                    selected.source !== "existing" && (
                      <div className="pointer-events-none absolute bottom-3 left-3 rounded-lg border bg-background/95 px-3 py-2 text-xs shadow">
                        <MapPin className="mr-1 inline size-3 text-primary" />
                        Click a position for {selected.name}
                      </div>
                    )}
                </div>
              </section>
              <section className="rounded-2xl border bg-card">
                {selected ? (
                  <div>
                    <div className="flex flex-wrap items-start justify-between gap-3 border-b p-4">
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <h2 className="font-display text-2xl">{selected.name}</h2>
                          <Badge className={statusStyle[selected.status]} variant="outline">
                            {statusLabel[selected.status]}
                          </Badge>
                        </div>
                        <p className="mt-1 text-xs capitalize text-muted-foreground">
                          {selected.type} · {loreOverlayDefinitions[selected.kind].label}
                          {selected.parentId &&
                          manifest?.items.find((i) => i.entryId === selected.parentId)
                            ? ` · inside ${manifest.items.find((i) => i.entryId === selected.parentId)?.name}`
                            : ""}
                        </p>
                      </div>
                      <div className="flex gap-1">
                        {selected.source !== "existing" && selected.status !== "conflict" && (
                          <>
                            <Button
                              variant="ghost"
                              size="icon"
                              aria-label={selected.locked ? "Unlock draft" : "Lock draft"}
                              onClick={() => change(selected, { locked: !selected.locked })}
                            >
                              {selected.locked ? <Unlock /> : <Lock />}
                            </Button>
                            <Button
                              variant="ghost"
                              size="icon"
                              aria-label="Reset draft"
                              onClick={() =>
                                setOverrides((current) => {
                                  const next = { ...current };
                                  delete next[selected.entryId];
                                  return next;
                                })
                              }
                            >
                              <RefreshCw />
                            </Button>
                          </>
                        )}
                      </div>
                    </div>
                    <div className="grid gap-5 p-4 lg:grid-cols-[minmax(0,1fr)_260px]">
                      <div>
                        <h3 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                          Source evidence
                        </h3>
                        <p className="mt-1 text-sm">{selected.evidence}</p>
                        {selected.reason && (
                          <div
                            className={cn(
                              "mt-3 rounded-lg border p-3 text-sm",
                              selected.status === "conflict"
                                ? "border-destructive/30 bg-destructive/5"
                                : "border-amber-500/30 bg-amber-500/5",
                            )}
                          >
                            <AlertTriangle className="mr-1 inline size-4" />
                            {selected.reason}
                          </div>
                        )}
                        <div className="mt-4">
                          <div className="mb-2 flex items-center justify-between">
                            <label
                              htmlFor="geometry"
                              className="text-xs font-semibold uppercase tracking-wide text-muted-foreground"
                            >
                              Draft geometry
                            </label>
                            <span className="text-xs text-muted-foreground">
                              0 = west/north · 1 = east/south
                            </span>
                          </div>
                          <Textarea
                            id="geometry"
                            rows={4}
                            value={geometryText}
                            disabled={
                              !canEdit ||
                              selected.locked ||
                              selected.source === "existing" ||
                              selected.status === "conflict"
                            }
                            onChange={(e) => setGeometryText(e.target.value)}
                            placeholder={
                              loreOverlayDefinitions[selected.kind].shape === "marker"
                                ? "Click the map, or enter [[0.42, 0.31]]"
                                : "Enter normalized JSON coordinates"
                            }
                            className="font-mono text-xs"
                          />
                          {selected.source !== "existing" && selected.status !== "conflict" && (
                            <Button
                              variant="outline"
                              size="sm"
                              className="mt-2"
                              disabled={!canEdit || selected.locked}
                              onClick={applyGeometry}
                            >
                              Apply geometry
                            </Button>
                          )}
                        </div>
                      </div>
                      <div className="space-y-3 rounded-xl bg-muted/30 p-3 text-sm">
                        <div>
                          <p className="text-xs text-muted-foreground">Chronology</p>
                          <p>
                            {selected.from ?? "−∞"} → {selected.to ?? "∞"}
                          </p>
                        </div>
                        <div>
                          <p className="text-xs text-muted-foreground">Placement source</p>
                          <p className="capitalize">{selected.source ?? "Not placed"}</p>
                        </div>
                        <div>
                          <p className="text-xs text-muted-foreground">Manifest fingerprint</p>
                          <p className="font-mono text-xs">{manifest?.hash}</p>
                        </div>
                        {canEdit &&
                          selected.source !== "existing" &&
                          selected.status !== "conflict" && (
                            <div className="space-y-2 pt-2">
                              {selected.status === "excluded" ? (
                                <Button
                                  variant="outline"
                                  className="w-full"
                                  onClick={() => change(selected, { excluded: false })}
                                >
                                  <RefreshCw />
                                  Restore entry
                                </Button>
                              ) : (
                                <>
                                  <Button
                                    className="w-full"
                                    disabled={!selected.geometry}
                                    onClick={() =>
                                      change(selected, {
                                        approved: !selected.approved,
                                        excluded: false,
                                      })
                                    }
                                  >
                                    {selected.approved ? (
                                      <>
                                        <X />
                                        Remove approval
                                      </>
                                    ) : (
                                      <>
                                        <Check />
                                        Approve placement
                                      </>
                                    )}
                                  </Button>
                                  <Button
                                    variant="ghost"
                                    className="w-full"
                                    onClick={() =>
                                      change(selected, { excluded: true, approved: false })
                                    }
                                  >
                                    Exclude from this map
                                  </Button>
                                </>
                              )}
                            </div>
                          )}
                        {selected.source === "existing" && (
                          <Button variant="outline" className="w-full" asChild>
                            <Link
                              to="/p/$projectId/atlas/$mapId"
                              params={{ projectId, mapId: selectedMap.id }}
                              search={{ focus: selected.entryId }}
                            >
                              Edit in existing Atlas
                              <ExternalLink />
                            </Link>
                          </Button>
                        )}
                      </div>
                    </div>
                  </div>
                ) : (
                  <div className="grid min-h-56 place-items-center p-8 text-center">
                    <div>
                      <CircleHelp className="mx-auto size-8 text-muted-foreground" />
                      <h2 className="mt-3 font-semibold">Select a lore entry</h2>
                      <p className="mt-1 max-w-md text-sm text-muted-foreground">
                        Review its evidence, place or repair its draft geometry, then approve it
                        explicitly. Nothing becomes a map feature until you save.
                      </p>
                    </div>
                  </div>
                )}
              </section>
            </div>
          </div>
          <footer className="sticky bottom-3 z-20 mt-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl border bg-background/95 p-3 shadow-xl backdrop-blur">
            <div className="flex items-center gap-2 text-xs text-muted-foreground">
              <Layers3 className="size-4" />
              <span>
                Approvals save as linked map features. Lore, artwork and legacy placements are never
                overwritten.
              </span>
            </div>
            <div className="flex items-center gap-2">
              {approved.length > 0 && (
                <span className="text-sm">
                  <CheckCircle2 className="mr-1 inline size-4 text-emerald-600" />
                  {approved.length} ready
                </span>
              )}
              <Button disabled={!canEdit || !approved.length || saving} onClick={() => void save()}>
                {saving ? <Loader2 className="animate-spin" /> : <Save />}Save approved placements
              </Button>
            </div>
          </footer>
        </main>
      )}
    </div>
  );
}
