import { useEffect, useMemo, useRef, useState } from "react";
import { Link } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ArrowLeft,
  Check,
  CheckCircle2,
  CircleAlert,
  CircleOff,
  FileKey2,
  Filter,
  Loader2,
  Lock,
  MapPin,
  MousePointer2,
  RotateCcw,
  Save,
  Search,
  Unlock,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { toast } from "sonner";
import { useSupabase } from "@/integrations/supabase/client";
import { useMaps } from "@/lib/ek/map-queries";
import { useMyRole } from "@/lib/ek/queries";
import { useSignedUrl } from "@/hooks/use-signed-url";
import { readAtlasV2Source } from "@/lib/ek/atlas-v2-data";
import { materializeAtlasV2 } from "@/lib/ek/atlas-v2-materialize";
import {
  applyAtlasV2Overrides,
  atlasV2ApprovedItems,
  atlasV2Statuses,
  parseAtlasV2Overrides,
  type AtlasV2Manifest,
  type AtlasV2ManifestItem,
  type AtlasV2Overrides,
  type AtlasV2Status,
} from "@/lib/ek/atlas-v2-manifest";
import { loreOverlayDefinitions } from "@/lib/ek/atlas-lore-binding-schema";
import type { Pt } from "@/lib/ek/geometry";

const statusLabels: Record<AtlasV2Status, string> = {
  placed: "Already placed",
  candidate: "Review candidate",
  unresolved: "Needs input",
  excluded: "Excluded",
  conflict: "Conflict",
};
function StatusBadge({ status }: { status: AtlasV2Status }) {
  const Icon = status === "placed" ? CheckCircle2 : status === "candidate" ? Check : status === "excluded" ? CircleOff : CircleAlert;
  return <Badge variant={status === "placed" ? "default" : status === "candidate" ? "secondary" : "outline"} className="gap-1"><Icon className="h-3 w-3" />{statusLabels[status]}</Badge>;
}
function MapPreview({ mapId, manifest, selected, placing, onSelect, onPlace }: {
  mapId: string;
  manifest: AtlasV2Manifest;
  selected: string | null;
  placing: boolean;
  onSelect: (id: string) => void;
  onPlace: (point: Pt) => void;
}) {
  const url = useSignedUrl("artwork", mapId, 900);
  const svg = useRef<SVGSVGElement>(null);
  const click = (event: React.MouseEvent<SVGSVGElement>) => {
    if (!placing || !svg.current) return;
    const rect = svg.current.getBoundingClientRect();
    onPlace([
      Math.max(0, Math.min(1, (event.clientX - rect.left) / rect.width)),
      Math.max(0, Math.min(1, (event.clientY - rect.top) / rect.height)),
    ]);
  };
  return (
    <div className="relative aspect-[4/3] overflow-hidden rounded-lg border bg-secondary/30">
      {url ? <img src={url} alt="Current world map artwork" className="absolute inset-0 h-full w-full object-cover" draggable={false} /> : <div className="flex h-full items-center justify-center text-sm text-muted-foreground">No map artwork uploaded</div>}
      <svg ref={svg} viewBox="0 0 1 1" preserveAspectRatio="none" className={`absolute inset-0 h-full w-full ${placing ? "cursor-crosshair" : ""}`} onClick={click} aria-label="Atlas V2 placement preview">
        {manifest.items.filter((item) => item.geometry && item.status !== "excluded").map((item) => {
          const shape = loreOverlayDefinitions[item.kind].shape;
          const points = item.geometry!.map((p) => `${p[0]},${p[1]}`).join(" ");
          const active = selected === item.entryId;
          if (shape === "marker") return (
            <g key={item.entryId} role="button" tabIndex={0} onClick={(e) => { e.stopPropagation(); onSelect(item.entryId); }} onKeyDown={(e) => { if (e.key === "Enter") onSelect(item.entryId); }} className="cursor-pointer">
              <circle cx={item.geometry![0][0]} cy={item.geometry![0][1]} r={active ? 0.022 : 0.014} fill={active ? "hsl(var(--primary))" : "hsl(var(--background))"} stroke="hsl(var(--primary))" strokeWidth={active ? 0.007 : 0.004} vectorEffect="non-scaling-stroke" />
              <circle cx={item.geometry![0][0]} cy={item.geometry![0][1]} r={0.004} fill="hsl(var(--primary))" />
            </g>
          );
          return <polygon key={item.entryId} points={points} fill={active ? "hsl(var(--primary) / .2)" : "hsl(var(--primary) / .08)"} stroke="hsl(var(--primary))" strokeWidth={active ? 3 : 1.5} strokeDasharray={item.kind === "culture" ? "5 4" : undefined} vectorEffect="non-scaling-stroke" onClick={(e) => { e.stopPropagation(); onSelect(item.entryId); }} className="cursor-pointer" />;
        })}
      </svg>
      <div className="pointer-events-none absolute bottom-2 left-2 rounded bg-background/90 px-2 py-1 text-xs text-muted-foreground backdrop-blur">
        {placing ? "Click the map to set the selected marker" : "Preview uses the reviewed manifest, not unsaved legacy features"}
      </div>
    </div>
  );
}
function GeometryEditor({ item, disabled, onChange }: { item: AtlasV2ManifestItem; disabled: boolean; onChange: (geometry: Pt[] | null) => void }) {
  const initial = useMemo(() => item.geometry ? JSON.stringify(item.geometry, null, 2) : "", [item.entryId]); // eslint-disable-line react-hooks/exhaustive-deps
  const [text, setText] = useState(initial);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => { setText(initial); setError(null); }, [initial]);
  const commit = (value: string) => {
    setText(value);
    if (!value.trim()) { setError(null); onChange(null); return; }
    try {
      const parsed = JSON.parse(value) as unknown;
      const valid = Array.isArray(parsed) && parsed.every((p) => Array.isArray(p) && p.length === 2 && p.every((n) => typeof n === "number" && Number.isFinite(n) && n >= 0 && n <= 1));
      const shape = loreOverlayDefinitions[item.kind].shape;
      const length = parsed.length;
      if (!valid || (shape === "marker" && length !== 1) || (shape === "line" && (length < 2 || length > 500)) || (shape === "area" && (length < 3 || length > 8000))) throw Error("Use normalized [x,y] points with the correct shape and length.");
      setError(null);
      onChange(parsed as Pt[]);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Invalid geometry JSON.");
    }
  };
  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between"><label className="text-sm font-medium">Normalized geometry</label><span className="text-xs text-muted-foreground">{loreOverlayDefinitions[item.kind].shape}</span></div>
      <Textarea value={text} disabled={disabled} onChange={(e) => commit(e.target.value)} className="min-h-28 font-mono text-xs" placeholder={loreOverlayDefinitions[item.kind].shape === "marker" ? "[[0.5,0.5]]" : "[[0.1,0.1],[0.9,0.1],[0.9,0.9]]"} />
      {error && <p className="text-xs text-destructive">{error}</p>}
      <p className="text-xs text-muted-foreground">Coordinates are local review data. Saving creates or updates only V2-owned map features.</p>
    </div>
  );
}
export function AtlasV2Workspace({ projectId, mapId }: { projectId: string; mapId?: string }) {
  const db = useSupabase();
  const qc = useQueryClient();
  const maps = useMaps(projectId);
  const role = useMyRole(projectId);
  const canEdit = role.data === "owner" || role.data === "editor";
  const worldMaps = useMemo(() => (maps.data ?? []).filter((map) => map.realm_id), [maps.data]);
  const [selectedMapId, setSelectedMapId] = useState(mapId ?? "");
  const selectedMap = worldMaps.find((map) => map.id === selectedMapId);
  useEffect(() => {
    if (mapId && worldMaps.some((map) => map.id === mapId)) setSelectedMapId(mapId);
    else if (!selectedMapId && worldMaps.length === 1) setSelectedMapId(worldMaps[0].id);
  }, [mapId, worldMaps, selectedMapId]);
  const source = useQuery({
    queryKey: ["atlas-v2-source", projectId, selectedMapId, selectedMap?.realm_id],
    queryFn: () => readAtlasV2Source(db, projectId, selectedMapId, selectedMap!.realm_id!),
    enabled: Boolean(selectedMapId && selectedMap?.realm_id),
    staleTime: 0,
  });
  const storageKey = `calibre:atlas-v2:${projectId}:${selectedMapId}`;
  const [overrides, setOverrides] = useState<AtlasV2Overrides>({});
  const [loadedStorageKey, setLoadedStorageKey] = useState("");
  useEffect(() => {
    setLoadedStorageKey("");
    try { setOverrides(parseAtlasV2Overrides(localStorage.getItem(storageKey))); }
    catch { setOverrides({}); }
    setLoadedStorageKey(storageKey);
  }, [storageKey]);
  useEffect(() => {
    if (!selectedMapId || loadedStorageKey !== storageKey) return;
    try { localStorage.setItem(storageKey, JSON.stringify(overrides)); }
    catch { toast.error("The review draft could not be stored in this browser."); }
  }, [overrides, selectedMapId, storageKey, loadedStorageKey]);
  const manifest = useMemo(() => source.data ? applyAtlasV2Overrides(source.data.manifest, overrides) : null, [source.data, overrides]);
  const [selectedEntry, setSelectedEntry] = useState<string | null>(null);
  const [filter, setFilter] = useState<AtlasV2Status | "all">("all");
  const [search, setSearch] = useState("");
  const [placing, setPlacing] = useState(false);
  const [saving, setSaving] = useState(false);
  const selected = manifest?.items.find((item) => item.entryId === selectedEntry) ?? null;
  useEffect(() => { setSelectedEntry(null); setPlacing(false); }, [selectedMapId]);
  const visible = useMemo(() => manifest?.items.filter((item) => (filter === "all" || item.status === filter) && `${item.name} ${item.type}`.toLowerCase().includes(search.toLowerCase())) ?? [], [manifest, filter, search]);
  const counts = useMemo(() => Object.fromEntries(atlasV2Statuses.map((status) => [status, manifest?.items.filter((item) => item.status === status).length ?? 0])), [manifest]);
  const approved = manifest ? atlasV2ApprovedItems(manifest) : [];
  const patch = (entryId: string, value: Partial<AtlasV2Overrides[string]>) => setOverrides((current) => {
    const item = manifest?.items.find((i) => i.entryId === entryId);
    if (!item || item.status === "placed" || item.status === "conflict") return current;
    return { ...current, [entryId]: { geometry: item.geometry, locked: item.locked, approved: item.approved, excluded: item.status === "excluded", ...current[entryId], ...value } };
  });
  const save = async () => {
    if (!manifest || !selectedMap?.realm_id || !approved.length) return;
    setSaving(true);
    try {
      const result = await materializeAtlasV2(db, projectId, selectedMapId, selectedMap.realm_id, manifest);
      const savedIds = new Set(approved.filter((item) => !result.failed.some((failure) => failure.entryId === item.entryId)).map((item) => item.entryId));
      setOverrides((current) => Object.fromEntries(Object.entries(current).filter(([id]) => !savedIds.has(id))));
      await Promise.all([
        qc.invalidateQueries({ queryKey: ["atlas-v2-source", projectId, selectedMapId] }),
        qc.invalidateQueries({ queryKey: ["map-features", projectId, selectedMapId] }),
        qc.invalidateQueries({ queryKey: ["atlas-index-feature-counts", projectId] }),
      ]);
      if (result.failed.length) toast.warning(`${result.saved + result.updated} placement(s) saved; ${result.failed.length} need attention.`);
      else toast.success(`${result.saved} created, ${result.updated} updated, ${result.alreadyPlaced} already placed.`);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Atlas V2 could not save the reviewed placements.");
    } finally { setSaving(false); }
  };
  if (maps.isLoading) return <div className="space-y-4"><Skeleton className="h-12 w-80" /><Skeleton className="h-96" /></div>;
  return (
    <div className="space-y-6 animate-fade-in">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="space-y-2">
          <Button variant="ghost" size="sm" asChild className="-ml-3"><Link to="/p/$projectId/atlas" params={{ projectId }} search={{}}><ArrowLeft className="mr-1.5 h-4 w-4" />Existing Atlas</Link></Button>
          <h1 className="text-3xl font-bold tracking-tight">Atlas V2 <Badge variant="outline">Lore manifest</Badge></h1>
          <p className="max-w-3xl text-sm text-muted-foreground">Compile every eligible canonical lore record into a reviewable placement manifest. Existing placements stay untouched; uncertain records remain unresolved rather than becoming guesses.</p>
        </div>
        <div className="w-full sm:w-80"><Select value={selectedMapId} onValueChange={setSelectedMapId}><SelectTrigger><SelectValue placeholder="Choose a world map" /></SelectTrigger><SelectContent>{worldMaps.map((map) => <SelectItem key={map.id} value={map.id}>{map.name}</SelectItem>)}</SelectContent></Select></div>
      </div>
      {!worldMaps.length ? (
        <Card><CardContent className="py-12 text-center"><MapPin className="mx-auto mb-4 h-10 w-10 text-muted-foreground/40" /><h2 className="font-semibold">No realm-linked maps</h2><p className="mt-2 text-sm text-muted-foreground">Atlas V2 needs a map linked to a world so realm membership can be resolved from permanent geography. Create one in the existing Atlas first.</p></CardContent></Card>
      ) : !selectedMap ? (
        <Card><CardContent className="py-12 text-center text-sm text-muted-foreground">Choose a world map to compile its lore placement manifest.</CardContent></Card>
      ) : source.isLoading ? (
        <div className="flex items-center gap-3 py-20 text-muted-foreground"><Loader2 className="h-5 w-5 animate-spin" />Reading lore, permanent geography, and existing placements…</div>
      ) : source.error || !manifest ? (
        <Card><CardHeader><CardTitle>Manifest could not be compiled</CardTitle><CardDescription>{source.error instanceof Error ? source.error.message : "Try again."}</CardDescription></CardHeader><CardContent><Button onClick={() => source.refetch()}>Retry source read</Button></CardContent></Card>
      ) : (
        <>
          <div className="grid gap-3 sm:grid-cols-3 lg:grid-cols-6">
            {atlasV2Statuses.map((status) => <button key={status} onClick={() => setFilter(status)} className={`rounded-lg border p-3 text-left transition-colors ${filter === status ? "border-primary bg-primary/5" : "hover:border-primary/40"}`}><div className="text-2xl font-bold">{counts[status]}</div><div className="text-xs text-muted-foreground">{statusLabels[status]}</div></button>)}
            <div className="rounded-lg border bg-secondary/20 p-3"><div className="text-2xl font-bold">{approved.length}</div><div className="text-xs text-muted-foreground">Approved to save</div></div>
          </div>
          <div className="grid gap-6 xl:grid-cols-[minmax(280px,380px)_minmax(0,1fr)]">
            <Card className="min-w-0">
              <CardHeader className="space-y-3">
                <div className="flex items-center justify-between"><CardTitle className="text-lg">Manifest</CardTitle><Badge variant="outline" className="font-mono">{manifest.hash}</Badge></div>
                <CardDescription>{manifest.sourceCounts.eligible} eligible · {manifest.sourceCounts.secret} secret · {manifest.sourceCounts.nonCanonical} non-canonical · {manifest.sourceCounts.otherRealm} outside this realm</CardDescription>
                <div className="flex gap-2"><div className="relative flex-1"><Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" /><Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search lore…" className="pl-8" /></div><Button variant="outline" size="icon" onClick={() => setFilter("all")} title="Show all statuses"><Filter className="h-4 w-4" /></Button></div>
              </CardHeader>
              <CardContent className="max-h-[720px] space-y-2 overflow-y-auto">
                {visible.map((item) => <button key={item.entryId} onClick={() => setSelectedEntry(item.entryId)} className={`w-full rounded-md border p-3 text-left ${selectedEntry === item.entryId ? "border-primary bg-primary/5" : "hover:bg-secondary/40"}`}><div className="flex items-start justify-between gap-2"><div className="min-w-0"><div className="truncate font-medium">{item.name}</div><div className="text-xs capitalize text-muted-foreground">{item.type.replaceAll("_", " ")}</div></div><StatusBadge status={item.status} /></div>{item.reason && <p className="mt-2 line-clamp-2 text-xs text-muted-foreground">{item.reason}</p>}</button>)}
                {!visible.length && <p className="py-8 text-center text-sm text-muted-foreground">No manifest records match this view.</p>}
              </CardContent>
            </Card>
            <div className="min-w-0 space-y-6">
              <MapPreview mapId={selectedMapId} manifest={manifest} selected={selectedEntry} placing={placing} onSelect={setSelectedEntry} onPlace={(point) => { if (selected && loreOverlayDefinitions[selected.kind].shape === "marker" && !selected.locked) patch(selected.entryId, { geometry: [point], approved: false }); setPlacing(false); }} />
              {selected ? (
                <Card>
                  <CardHeader><div className="flex flex-wrap items-start justify-between gap-3"><div><CardTitle>{selected.name}</CardTitle><CardDescription className="mt-1 capitalize">{selected.type.replaceAll("_", " ")} · {selected.source ?? "no source"} placement</CardDescription></div><StatusBadge status={selected.status} /></div></CardHeader>
                  <CardContent className="space-y-5">
                    <div className="rounded-md bg-secondary/40 p-3 text-sm"><div className="mb-1 flex items-center gap-1.5 font-medium"><FileKey2 className="h-4 w-4" />Source evidence</div><p className="text-muted-foreground">{selected.evidence}</p>{selected.reason && <p className="mt-2 text-muted-foreground">{selected.reason}</p>}</div>
                    <div className="grid gap-3 text-sm sm:grid-cols-2"><div><span className="text-muted-foreground">Lore entry</span><div className="font-mono text-xs">{selected.entryId}</div></div><div><span className="text-muted-foreground">Permanent parent</span><div>{selected.parentId ? manifest.items.find((i) => i.entryId === selected.parentId)?.name ?? selected.parentId : "None"}</div></div><div><span className="text-muted-foreground">Valid from</span><div>{selected.from ?? "Unbounded"}</div></div><div><span className="text-muted-foreground">Valid to</span><div>{selected.to ?? "Unbounded"}</div></div></div>
                    {selected.status === "placed" ? <div className="flex items-center gap-2 rounded-md border p-3 text-sm"><Lock className="h-4 w-4" /><span>Existing placement is preserved. Edit its geometry in the existing Atlas.</span><Button size="sm" variant="outline" asChild className="ml-auto"><Link to="/p/$projectId/atlas/$mapId" params={{ projectId, mapId: selectedMapId }} search={{}}>Open existing Atlas</Link></Button></div> : selected.status === "conflict" ? <div className="rounded-md border border-destructive/30 p-3 text-sm text-muted-foreground">V2 cannot safely write this record. Resolve the source conflict first; manual overrides are disabled.</div> : canEdit ? (
                      <>
                        <GeometryEditor item={selected} disabled={selected.locked} onChange={(geometry) => patch(selected.entryId, { geometry, approved: false })} />
                        <div className="flex flex-wrap gap-2">
                          {loreOverlayDefinitions[selected.kind].shape === "marker" && <Button variant="outline" disabled={selected.locked || placing} onClick={() => setPlacing(true)}><MousePointer2 className="mr-1.5 h-4 w-4" />{placing ? "Click map…" : "Place on map"}</Button>}
                          <Button variant="outline" onClick={() => patch(selected.entryId, { locked: !selected.locked, approved: selected.locked ? false : selected.approved })}>{selected.locked ? <Unlock className="mr-1.5 h-4 w-4" /> : <Lock className="mr-1.5 h-4 w-4" />}{selected.locked ? "Unlock geometry" : "Lock geometry"}</Button>
                          <Button variant="outline" disabled={!selected.geometry || !selected.locked} onClick={() => patch(selected.entryId, { approved: !selected.approved })}><Check className="mr-1.5 h-4 w-4" />{selected.approved ? "Remove approval" : "Approve placement"}</Button>
                          <Button variant="ghost" onClick={() => patch(selected.entryId, { excluded: selected.status !== "excluded", approved: false })}>{selected.status === "excluded" ? "Restore record" : "Exclude from map"}</Button>
                          <Button variant="ghost" onClick={() => setOverrides((current) => { const next = { ...current }; delete next[selected.entryId]; return next; })}><RotateCcw className="mr-1.5 h-4 w-4" />Reset draft</Button>
                        </div>
                      </>
                    ) : <p className="text-sm text-muted-foreground">You need an editor or owner role to review placements.</p>}
                  </CardContent>
                </Card>
              ) : <Card><CardContent className="py-12 text-center text-sm text-muted-foreground">Select a manifest record to inspect its evidence and review geometry.</CardContent></Card>}
            </div>
          </div>
          <div className="sticky bottom-0 flex flex-wrap items-center justify-between gap-3 rounded-lg border bg-background/95 p-4 shadow-lg backdrop-blur">
            <div className="text-sm"><span className="font-medium">{approved.length} approved new or V2-owned placement(s)</span><p className="text-xs text-muted-foreground">Saving never deletes features or rewrites canonical lore. Existing Atlas placements are skipped.</p></div>
            <div className="flex gap-2"><Button variant="outline" onClick={() => source.refetch()} disabled={source.isFetching}>Refresh source</Button><Button onClick={save} disabled={!canEdit || saving || !approved.length}>{saving ? <Loader2 className="mr-1.5 h-4 w-4 animate-spin" /> : <Save className="mr-1.5 h-4 w-4" />}Save approved placements</Button></div>
          </div>
        </>
      )}
    </div>
  );
}
