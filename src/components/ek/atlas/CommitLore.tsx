import {assertNoProtectedZones} from "@/lib/ek/atlas-blueprint-store";
import { useEffect, useMemo, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Check, LoaderCircle, Sparkles } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { SparkButton } from "../SparkButton";
import { supabase } from "@/integrations/supabase/client";
import {
  layersQuery,
  loreIndexQuery,
  mapsQuery,
  qk,
  type MapRow,
  type Feature,
  type Layer,
  type LoreEntry,
} from "@/lib/ek/api";
import { readAllPages } from "@/lib/ek/pagination";
import {
  commitBatch,
  planLoreArtwork,
  type ArtPin,
  type LoreMapPlan,
} from "@/lib/ek/atlas-lore-commit";
import { isBlankWorld } from "@/lib/ek/atlas-blank";
import { activeVisual, type ArtworkSites } from "@/lib/ek/atlas-visual-revisions";
import { saveVisualArtwork, acknowledgeArtworkSites } from "@/lib/ek/atlas-visual-storage";
import { renderLoreCommit } from "@/lib/ek/ai/atlas-commit-render";
import type { Pt } from "@/lib/ek/geometry";

function pinQuery(projectId: string) {
  return {
    queryKey: ["atlas-art-pins", projectId],
    queryFn: () =>
      readAllPages(async (offset, size) => {
        const { data, error } = await supabase
          .from("map_features")
          .select(
            "id,project_id,map_id,kind,style,geometry,layer_id,lore_entry_id,is_secret,valid_from,valid_to",
          )
          .eq("project_id", projectId)
          .eq("kind", "marker")
          .eq("is_secret", false)
          .is("valid_from", null)
          .is("valid_to", null)
          .not("lore_entry_id", "is", null)
          .order("id")
          .range(offset, offset + size - 1);
        if (error) throw Error("Map placements could not be read.");
        return data as unknown as ArtPin[];
      }),
    retry: 1,
  };
}

function drawnRoot(current: MapRow, maps: readonly MapRow[]) {
  const byId = new Map(
    maps.filter((m) => m.project_id === current.project_id).map((m) => [m.id, m]),
  );
  let parent: MapRow | undefined = current;
  const seen = new Set<string>();
  while (parent?.parent_map_id) {
    if (seen.has(parent.id)) return;
    seen.add(parent.id);
    parent = byId.get(parent.parent_map_id);
  }
  return parent && isBlankWorld(parent) ? parent : undefined;
}

// Only the drawing world's outlines can constrain a world render. Don't
// fetch unrelated areas, secret features, labels or freeform artwork notes.
function areaQuery(root?: MapRow) {
  return {
    queryKey: ["atlas-art-land", root?.id, root?.updated_at],
    queryFn: async () => {
      if (!root) return [];
      return readAllPages(async (offset, size) => {
        const { data, error } = await supabase
          .from("map_features")
          .select("id,project_id,map_id,kind,geometry,is_secret,valid_from,valid_to")
          .eq("project_id", root.project_id)
          .eq("map_id", root.id)
          .eq("kind", "area")
          .eq("is_secret", false)
          .is("valid_from", null)
          .is("valid_to", null)
          .order("id")
          .range(offset, offset + size - 1);
        if (error) throw Error("Could not check painted coastlines.");
        return data as unknown as ArtPin[];
      });
    },
    retry: 1,
  };
}

export async function rememberGeneratedSites(
  child: MapRow,
  maps: MapRow[],
  lore: LoreEntry[],
  layers: Layer[],
  drawn: Pt[],
) {
  if (!drawn.length) return;
  const pins = await pinQuery(child.project_id).queryFn();
  const [plan] = planLoreArtwork(child, [...maps, child], pins, lore, layers);
  if (plan?.map.id !== child.id) return;
  const sites = plan.sites.filter((s) =>
    drawn.some((p) => Math.hypot(p[0] - s.point[0], p[1] - s.point[1]) < 1e-6),
  );
  if (sites.length) await acknowledgeArtworkSites(child, sites);
}

type Props = {
  map: MapRow;
  maps: MapRow[];
  features: Feature[];
  layers: Layer[];
  lore: LoreEntry[];
  open: boolean;
  onOpenChange: (open: boolean) => void;
  disabled: boolean;
};
type Preview = {
  plan: LoreMapPlan;
  sites: ArtworkSites;
  changes: LoreMapPlan["changes"];
  original: string;
  updated: string;
};
const msg = (e: unknown) =>
  e instanceof Error ? e.message : "Could not update artwork. Check your connection.";

function ArtworkComparison({ preview }: { preview: Preview }) {
  const [split, setSplit] = useState(50);
  const [focus, setFocus] = useState(-1);
  const { map } = preview.plan;
  const stops = preview.changes.flatMap((c) => {
    const points: { name: string; point: Pt }[] = [];
    if (c.before && (!c.after || c.action === "Move"))
      points.push({ name: c.name + " · previous site", point: c.before });
    if (c.after)
      points.push({ name: c.name + (c.action === "Move" ? " · new site" : ""), point: c.after });
    return points;
  });
  const point = stops[focus]?.point;
  const aspect = (map.width ?? 2) / (map.height ?? 1);
  const zoom = point ? (map.scale === "world" ? 10 : 4) : 1;
  const offset = (v: number) => Math.min(0, Math.max(1 - zoom, 0.5 - v * zoom)) * 100 + "%";
  const imageStyle = {
    width: zoom * 100 + "%",
    height: zoom * 100 + "%",
    top: offset(point?.[1] ?? 0.5),
    left: offset(point?.[0] ?? 0.5),
  };
  return (
    <div className="min-w-0 space-y-2">
      <label className="flex min-w-0 items-center gap-2 text-sm">
        <span className="shrink-0">Inspect</span>
        <select
          className="h-11 min-w-0 flex-1 truncate rounded-md border bg-background px-2"
          value={focus}
          onChange={(e) => setFocus(Number(e.target.value))}
        >
          <option value={-1}>Whole map</option>
          {stops.map((s, i) => (
            <option key={i} value={i}>
              {s.name}
            </option>
          ))}
        </select>
      </label>
      <div
        className="relative mx-auto w-full select-none overflow-hidden rounded border bg-muted"
        style={{ aspectRatio: aspect, maxWidth: 44 * aspect + "dvh" }}
      >
        <img
          alt="Current artwork"
          draggable={false}
          className="absolute max-w-none"
          src={preview.original}
          style={imageStyle}
        />
        <div
          className="absolute inset-0 overflow-hidden"
          style={{ clipPath: "inset(0 0 0 " + split + "%)" }}
        >
          <img
            alt="Proposed artwork"
            draggable={false}
            className="absolute max-w-none"
            src={preview.updated}
            style={imageStyle}
          />
        </div>
        {split > 0 && split < 100 && (
          <span
            aria-hidden
            className="absolute inset-y-0 w-0.5 -translate-x-1/2 bg-white shadow-[0_0_4px_black]"
            style={{ left: split + "%" }}
          />
        )}
      </div>
      <div className="flex min-w-0 items-center gap-2">
        <Button
          variant={split === 100 ? "secondary" : "outline"}
          className="h-11 px-3"
          aria-pressed={split === 100}
          onClick={() => setSplit(100)}
        >
          Before
        </Button>
        <input
          aria-label="Compare before and after"
          aria-valuetext={split + "% current artwork"}
          className="h-11 min-w-0 flex-1 cursor-ew-resize accent-primary"
          type="range"
          min={0}
          max={100}
          value={split}
          onChange={(e) => setSplit(Number(e.target.value))}
        />
        <Button
          variant={split === 0 ? "secondary" : "outline"}
          className="h-11 px-3"
          aria-pressed={split === 0}
          onClick={() => setSplit(0)}
        >
          After
        </Button>
      </div>
    </div>
  );
}

export function CommitLore({
  map,
  maps,
  features,
  layers,
  lore,
  open,
  onOpenChange,
  disabled,
}: Props) {
  const qc = useQueryClient(),
    project = map.project_id;
  const pins = useQuery({ ...pinQuery(project), staleTime: 15000 });
  const root = useMemo(() => drawnRoot(map, maps), [map, maps]);
  const needsAreas = !!root && root.id !== map.id;
  const land = useQuery({ ...areaQuery(root), enabled: needsAreas, staleTime: 15000 });
  const loading = pins.isPending || (needsAreas && land.isPending);
  const reading = pins.isFetching || (needsAreas && land.isFetching);
  const failed = pins.isError || (needsAreas && land.isError);
  // Keep the live map responsive after placement, drag and undo. A fresh
  // server-side read is required before spending coins or applying a preview.
  const plans = useMemo(() => {
    if (!pins.data || (needsAreas && !land.data)) return [];
    // The closed badge follows live movement. Use the complete paginated
    // snapshot during review so a large map cannot suggest false removals.
    const currentPins = open
      ? pins.data
      : [...pins.data.filter((f) => f.map_id !== map.id), ...features];
    return planLoreArtwork(map, maps, currentPins, lore, layers, needsAreas ? land.data : features);
  }, [map, maps, features, lore, layers, pins.data, needsAreas, land.data, open]);
  const deferred = plans.reduce((n, p) => n + p.deferred, 0);
  const pinOnly = plans.filter((p) => p.pinOnly.length);
  const pending = plans.filter((p) => p.changes.length);
  const count = new Set(pending.flatMap((p) => p.changes.map((c) => c.key))).size;
  const [chosen, setChosen] = useState<Record<string, string[]>>({});
  const [previews, setPreviews] = useState<Preview[]>([]);
  const [busy, setBusy] = useState(""),
    [error, setError] = useState("");
  const [allMaps, setAllMaps] = useState(false);
  const refresh = () => {
    void pins.refetch();
    if (needsAreas) void land.refetch();
  };
  const wasOpen = useRef(false);
  useEffect(() => {
    if (open && !wasOpen.current) {
      setChosen({});
      setAllMaps(false);
      setError("");
      refresh();
    }
    wasOpen.current = open;
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps
  const lock = useRef(false);
  const next = previews[0];
  // Defaults apply even if the dialog opens before the network response.
  // An explicit choice survives a refresh only for keys that still exist.
  const selections = new Map(
    pending.map((p) => {
      const requested = chosen[p.map.id];
      const wanted = requested ? new Set(requested) : null;
      const keys = p.blocked
        ? []
        : p.changes
            .filter((c) => (wanted ? wanted.has(c.key) : allMaps || p.map.id === map.id))
            .slice(0, 80)
            .map((c) => c.key);
      return [p.map.id, keys] as const;
    }),
  );
  const selected = (p: LoreMapPlan) => selections.get(p.map.id) ?? [];
  const batch = pending
    .filter((p) => !p.blocked && selected(p).length)
    .map((p) => ({ plan: p, ...commitBatch(p, new Set(selected(p))) }));
  function selectMaps(all: boolean) {
    setAllMaps(all);
    setChosen({});
  }
  function toggle(p: LoreMapPlan, keys: string[]) {
    setChosen((prev) => ({ ...prev, [p.map.id]: keys.slice(0, 80) }));
  }
  function close() {
    if (lock.current) return;
    if (
      previews.length &&
      !window.confirm(
        "Discard the remaining generated previews? Spark charges already used cannot be undone.",
      )
    )
      return;
    setPreviews([]);
    setError("");
    onOpenChange(false);
  }
  async function currentPlans() {
    const [freshMaps, freshPins, freshLore, freshLayers] = await Promise.all([
      qc.fetchQuery({ ...mapsQuery(project), staleTime: 0 }),
      qc.fetchQuery({ ...pinQuery(project), staleTime: 0 }),
      qc.fetchQuery({ ...loreIndexQuery(project), staleTime: 0 }),
      qc.fetchQuery({ ...layersQuery(project), staleTime: 0 }),
    ]);
    const current = freshMaps.find((m) => m.id === map.id);
    if (!current) throw Error("This map is no longer available.");
    const freshRoot = drawnRoot(current, freshMaps);
    const areas = freshRoot ? await qc.fetchQuery({ ...areaQuery(freshRoot), staleTime: 0 }) : [];
    return {
      lore: freshLore,
      plans: planLoreArtwork(current, freshMaps, freshPins, freshLore, freshLayers, areas),
    };
  }
  function verify(requested: LoreMapPlan, latest: LoreMapPlan[]) {
    if (
      !latest.some(
        (p) => p.map.id === requested.map.id && p.basis === requested.basis && !p.blocked,
      )
    ) {
      void qc.invalidateQueries({ queryKey: qk.features(map.id) });
      throw Error(
        "The artwork, lore or positions changed. Review the latest changes before continuing.",
      );
    }
  }
  async function run(label: string, work: () => Promise<void>) {
    if (lock.current) return;
    lock.current = true;
    setBusy(label);
    setError("");
    try {
      await work();
    } catch (e) {
      setError(msg(e));
    } finally {
      lock.current = false;
      setBusy("");
    }
  }
  function generate() {
    if (!batch.length || reading || failed || disabled) return;
    void run("Checking placements…", async () => {
      let latest = await currentPlans();
      batch.forEach(({ plan }) => verify(plan, latest.plans));
      for(const {plan} of batch)await assertNoProtectedZones(plan.map);
      for (const [i, item] of batch.entries()) {
        if (i) {
          latest = await currentPlans();
          verify(item.plan, latest.plans);
        }
        setBusy("Drawing " + item.plan.map.name + " · " + (i + 1) + " of " + batch.length);
        const result = await renderLoreCommit(
          { ...item.plan.map, span_km: item.plan.spanKm },
          item.changes,
          latest.lore,
          item.keep,
          item.plan.landMask,
        );
        setPreviews((prev) => [
          ...prev,
          { ...result, plan: item.plan, sites: item.sites, changes: item.changes },
        ]);
      }
    });
  }
  function advance() {
    setError("");
    setPreviews((prev) => prev.slice(1));
  }
  function approve() {
    if (!next) return;
    void run("Saving artwork…", async () => {
      verify(next.plan, (await currentPlans()).plans);
      const target = next.plan.map;
      await assertNoProtectedZones(target);
      await saveVisualArtwork(
        target,
        [],
        next.updated,
        "lore",
        activeVisual(target)?.children ?? [],
        next.sites,
      );
      await qc.invalidateQueries({ queryKey: qk.maps(project) });
      toast.success("Artwork updated for " + target.name);
      advance();
    });
  }
  function acceptExisting(p: LoreMapPlan) {
    if (
      !window.confirm(
        "Confirm that " +
          p.map.name +
          " already shows all listed placements. This records their positions without changing the image.",
      )
    )
      return;
    void run("Recording current artwork…", async () => {
      verify(p, (await currentPlans()).plans);
      await acknowledgeArtworkSites(p.map, p.sites);
      await qc.invalidateQueries({ queryKey: qk.maps(project) });
    });
  }
  return (
    <>
      <Button
        variant={count ? "default" : "ghost"}
        size="sm"
        className="min-h-10 min-w-0 gap-1 px-2 text-xs"
        disabled={disabled}
        onClick={() => {
          onOpenChange(true);
        }}
      >
        <Sparkles className="hidden size-3.5 sm:inline" />
        Commit lore
        {count > 0 && <span className="rounded bg-background/20 px-1 tabular-nums">{count}</span>}
      </Button>
      <Dialog
        open={open}
        onOpenChange={(v) => {
          if (!v) close();
        }}
      >
        <DialogContent className="max-h-[92dvh] w-[96vw] max-w-2xl grid-cols-[minmax(0,1fr)] gap-3 overflow-y-auto">
          <DialogTitle className="break-words pr-6">
            {next ? "Review " + next.plan.map.name : "Commit lore"}
          </DialogTitle>
          <DialogDescription>
            {next
              ? "Use the slider to compare, or tap Before and After. Check each location before applying."
              : "Pins are already saved. Choose which changes to paint into the artwork. Your original terrain and borders stay intact."}
          </DialogDescription>
          {error && (
            <p role="alert" className="text-sm text-destructive">
              {error}
            </p>
          )}
          {busy ? (
            <p role="status" className="flex items-center gap-2 py-6 text-sm">
              <LoaderCircle className="size-4 animate-spin" />
              {busy} Keep this window open.
            </p>
          ) : next ? (
            <>
              <ArtworkComparison key={next.plan.basis} preview={next} />
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-xs text-muted-foreground">{previews.length} to review</span>
                <Button className="ml-auto min-h-11" variant="ghost" onClick={advance}>
                  Discard
                </Button>
                <Button className="min-h-11" onClick={approve}>
                  <Check className="size-4" />
                  Apply artwork
                </Button>
              </div>
            </>
          ) : failed ? (
            <Button variant="outline" onClick={refresh}>
              Retry loading placements
            </Button>
          ) : loading ? (
            <p>Reading placements…</p>
          ) : (
            <>
              <p className="text-sm font-medium">
                {count
                  ? count +
                    (count === 1 ? " placement" : " placements") +
                    " across " +
                    pending.length +
                    (pending.length === 1 ? " map" : " maps")
                  : "No artwork changes pending"}
              </p>
              <p className="text-xs text-muted-foreground">
                Only public, established physical markers at a suitable scale are drawn. Characters,
                borders and dated placements stay on overlays. Maps without a usable alignment are
                reviewed separately.
              </p>
              {pinOnly.length > 0 && (
                <details className="rounded-lg border px-3 text-xs">
                  <summary className="cursor-pointer py-3">Settlements kept as pins</summary>
                  <p className="text-muted-foreground">
                    These pins need no new artwork at this scale. Existing artwork stays in place
                    unless you approve a change.
                  </p>
                  <div className="mb-3 max-h-[24dvh] overflow-auto">
                    {pinOnly.map((p) => (
                      <div key={p.map.id} className="break-words">
                        <p className="mt-2 font-medium">{p.map.name}</p>
                        {p.pinOnly.map(({ name, reason }, i) => (
                          <p key={i} className="mt-1">
                            {name} · {reason}
                          </p>
                        ))}
                      </div>
                    ))}
                  </div>
                </details>
              )}
              {deferred > 0 && (
                <p className="text-xs text-muted-foreground">
                  {deferred} {deferred === 1 ? "pin is" : "pins are"} outside painted land. Render
                  that continent first or move the pin.
                </p>
              )}
              {pending.length > 0 && (
                <>
                  <div className="flex flex-wrap gap-2">
                    <Button variant="outline" size="sm" onClick={() => selectMaps(false)}>
                      Current map only
                    </Button>
                    <Button variant="outline" size="sm" onClick={() => selectMaps(true)}>
                      All affected maps
                    </Button>
                  </div>
                  <div className="max-h-[40dvh] space-y-2 overflow-auto">
                    {pending.map((p) => (
                      <section key={p.map.id} className="rounded-lg border p-3 text-sm">
                        <label className="flex min-h-10 items-center gap-2 font-medium">
                          <input
                            className="size-4"
                            ref={(el) => {
                              if (el)
                                el.indeterminate =
                                  selected(p).length > 0 && selected(p).length < p.changes.length;
                            }}
                            type="checkbox"
                            disabled={!!p.blocked || reading}
                            checked={!!selected(p).length}
                            onChange={(e) =>
                              toggle(p, e.target.checked ? p.changes.map((c) => c.key) : [])
                            }
                          />
                          <span className="min-w-0 flex-1 break-words">
                            {p.map.name}
                            {p.map.id === map.id ? " · Current" : ""}
                          </span>
                          <small>
                            {selected(p).length} / {p.changes.length}
                          </small>
                        </label>
                        {p.blocked ? (
                          <p className="text-destructive">{p.blocked}</p>
                        ) : (
                          <>
                            {p.approximate && (
                              <p className="text-xs text-muted-foreground">
                                Approximate alignment. Check the preview carefully.
                              </p>
                            )}
                            {p.first && (
                              <p className="text-xs">
                                First review includes existing pins.{" "}
                                <button
                                  className="min-h-9 underline"
                                  disabled={reading || disabled}
                                  onClick={() => acceptExisting(p)}
                                >
                                  Already drawn? Keep this image
                                </button>
                              </p>
                            )}
                            {p.changes.length > 80 && (
                              <p>Up to 80 edits per map per pass. The rest stay pending.</p>
                            )}
                            <details open={p.map.id === map.id}>
                              <summary className="cursor-pointer py-2 text-xs text-muted-foreground">
                                Review changes
                              </summary>
                              {p.changes.map((c) => (
                                <label
                                  key={c.key}
                                  className="flex min-h-10 items-center gap-2 break-words"
                                >
                                  <input
                                    type="checkbox"
                                    checked={selected(p).includes(c.key)}
                                    disabled={
                                      reading ||
                                      (selected(p).length >= 80 && !selected(p).includes(c.key))
                                    }
                                    onChange={(e) =>
                                      toggle(
                                        p,
                                        e.target.checked
                                          ? [...selected(p), c.key]
                                          : selected(p).filter((k) => k !== c.key),
                                      )
                                    }
                                  />
                                  <span className="w-14 shrink-0 text-xs text-muted-foreground">
                                    {c.action}
                                  </span>
                                  <span className="min-w-0 break-words">
                                    {c.name}
                                    {c.footprint && (
                                      <span className="block text-xs text-muted-foreground">
                                        {c.footprint.diameterKm} km across · {c.footprint.source}
                                      </span>
                                    )}
                                  </span>
                                </label>
                              ))}
                            </details>
                          </>
                        )}
                      </section>
                    ))}
                  </div>
                </>
              )}
              {!!pending.length && (
                <p className="text-xs text-muted-foreground">
                  {batch.length
                    ? "Spark charges once per selected map when generating previews. Discarding a preview does not refund coins."
                    : "Choose a map or a change to see the cost."}
                </p>
              )}
              <div className="flex flex-wrap items-center justify-end gap-2">
                <Button variant="ghost" onClick={close}>
                  {count ? "Later" : "Close"}
                </Button>
                {!!batch.length && (
                  <SparkButton
                    actions={batch.map(() => "map" as const)}
                    className="min-h-11"
                    disabled={reading || disabled}
                    onClick={generate}
                  >
                    Generate {batch.length || ""} {batch.length === 1 ? "preview" : "previews"}
                  </SparkButton>
                )}
              </div>
            </>
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}
