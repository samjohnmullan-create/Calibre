import {assertNoProtectedZones} from "@/lib/ek/atlas-blueprint-store";
import { useId, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { ChevronUp, Maximize, Minimize, SlidersHorizontal } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { SparkButton } from "../SparkButton";
import { DrawCanvas } from "./DrawCanvas";
import {BackgroundEdits} from "./BackgroundEdits";
import { RenderModelPicker } from "./RenderModelPicker";
import { ATLAS_FINAL_GPT_SIZE } from "@/lib/ek/atlas-final-artwork";
import { isGptAtlasRenderer, renderModels, renderRequestSize, DEFAULT_RENDER_QUALITY, type RenderQuality } from "@/lib/ek/atlas-render-model";
import { mapCoinActions } from "@/lib/ek/coins";
import { type Feature, type MapRow, type Layer, type LoreEntry, qk } from "@/lib/ek/api";
import { landDigest, type DrawLand } from "@/lib/ek/atlas-drawing";
import { blankDimensions } from "@/lib/ek/atlas-blank";
import { isCanonical } from "@/lib/ek/canon-status";
import { worldMasks, worldMaskCoast } from "@/lib/ek/atlas-world-masks";
import { maskInFrame } from "@/lib/ek/atlas-world-paint";
import { drawFrame } from "@/lib/ek/ai/atlas-draw-palette";
import { layerRevision } from "@/lib/ek/atlas-layer-model";
import { activeVisual, visualHistory, MAX_VISUAL_REVISIONS } from "@/lib/ek/atlas-visual-revisions";
import { saveVisualArtwork } from "@/lib/ek/atlas-visual-storage";
import { pointInPolygon, type Pt } from "@/lib/ek/geometry";
import {
  checkDrawings,
  drawingBasis,
  drawingLocks,
  renderedDrawingIds,
  previousDrawingRing,
  isDrawn,
  loadDrawingState,
  readDrawing,
  saveDrawings,
  selectableContinents,
} from "@/lib/ek/atlas-drawing-store";
import { renderDrawLand } from "@/lib/ek/ai/atlas-draw-render";
import { terrainInterpretation, type TerrainInterpretation } from "@/lib/ek/atlas-render-style";
import { DEFAULT_GROUND, renderTerrain, useTerrainTextures } from "@/lib/ek/atlas-textures";

type DrawProps = {
  coastOnly?:boolean;
  startPainting?: boolean;
  spanKm?: number | null;
  relief?: ReactNode;
  map: MapRow;
  features: Feature[];
  layers: Layer[];
  lore: LoreEntry[];
  imageUrl: string | null;
  originalUrl?: string | null;
  selectedId: string | null;
  onClose: () => void;
  onMinimizedChange?: (minimized:boolean)=>void;
  onBorders: (id: string) => void;
  onSculpt?: () => void;
};

const landModels = renderModels("draw-land", ATLAS_FINAL_GPT_SIZE);

// Only the saved, visible, public masks used by the current drawing may
// contribute to a local shoreline. Keep other layers for overlap ordering
// and agreement with the server's registered paint signature.
function shorelineForLand(
  map: MapRow,
  land: DrawLand,
  {features, layers, lore, plan}: Awaited<ReturnType<typeof loadDrawingState>>,
) {
  const { x, y, span } = drawFrame(land);
  const frame = { x0: x, y0: y, x1: x + span, y1: y + span };
  const { width, height } = {width:map.width??blankDimensions.width,height:map.height??blankDimensions.height};
  const masks = worldMasks(features, layers, width, height).filter(m =>
    maskInFrame(m, frame, width, height) &&
    (!m.loreId || lore.some(e => e.id === m.loreId && e.project_id === map.project_id &&
      !e.is_secret && isCanonical(e.properties) && (!map.realm_id || !e.realm_id || e.realm_id === map.realm_id))));
  if (!masks.some(m => m.meta.type === "coastal-sand")) return;
  const coast = worldMaskCoast(map, features, layers, plan, null);
  if (!coast?.landmasses?.length) throw Error("Register the coastline before rendering sand.");
  return { masks, coast, frame };
}

export function DrawWorld({
  coastOnly,
  startPainting,
  spanKm,
  relief,
  map,
  features,
  layers,
  lore,
  imageUrl,
  originalUrl,
  selectedId,
  onClose,
  onMinimizedChange,
  onBorders,
  onSculpt,
}: DrawProps) {
  const qc = useQueryClient();
  const [start] = useState(map);
  const [lands, setLands] = useState<DrawLand[]>(() =>
    features.flatMap((f) => readDrawing(f) ?? []),
  );
  const [selected, setSelected] = useState<string | null>(
    () => lands.find((l) => l.id === selectedId)?.id ?? lands[0]?.id ?? null,
  );
  const [saved, setSaved] = useState(() => layerRevision(lands));
  // The guide belongs to the saved coast. Hide it if that coastline moves
  // until the land and its mask can be read together again.
  const sameCoast = useMemo(() => {
    const coast = new Map(features.filter(isDrawn).map((f) => [f.id, f.geometry]));
    return (
      lands.length === coast.size &&
      lands.every((l) => layerRevision(l.ring) === layerRevision(coast.get(l.id) ?? []))
    );
  }, [features, lands]);
  const [basis, setBasis] = useState(() => drawingBasis(features));
  const [draft, setDraft] = useState(false);
  const [options, setOptions] = useState(false);
  const [background,setBackground]=useState(false);
  const [renderOpen, setRenderOpen] = useState(false);
  const [focusMode, setFocusMode] = useState(false);
  const [interpretation, setInterpretation] = useState<TerrainInterpretation>("natural");
  const [model, setModel] = useState("");
  const [quality,setQuality]=useState<RenderQuality>(DEFAULT_RENDER_QUALITY);
  const [minimized,setMinimized]=useState(false);
  function minimize(value:boolean){setMinimized(value);onMinimizedChange?.(value);}
  const artist = model ? landModels.find(m => m.id === model) : landModels[0];
  useEffect(() => { setOptions(false); setRenderOpen(false); }, [selected]);
  const [busy, setBusy] = useState(""),
    [error, setError] = useState("");
  const [preview, setPreview] = useState<string | null>(null),
    [zoomed, setZoomed] = useState(false);
  const running = useRef(false);
  const shorelineBasis = useRef<string | null>(null);
  const active = lands.find((l) => l.id === selected);
  const digest = useMemo(() => layerRevision(lands), [lands]);
  const dirty = digest !== saved;
  const changed = map.updated_at !== start.updated_at;
  const history = useMemo(() => visualHistory(start), [start]);
  const shown = history?.revisions.find((r) => r.id === history.active);
  const rendered = useMemo(() => shown?.terrain ?? {}, [shown]);
  const locked = useMemo(() => drawingLocks(start, features, layers), [start, features, layers]);
  const retained = useMemo(() => renderedDrawingIds(start), [start]);
  const previous = useMemo(() => oldShores(features, lands, rendered), [features, lands, rendered]);
  const continents = useMemo(() => selectableContinents(map, lore), [map, lore]);
  const ready = !!active && rendered[active.id] === landDigest(active);
  const disabled = !!busy || draft || changed;
  const full = (history?.revisions.length ?? 0) >= MAX_VISUAL_REVISIONS;
  const invalid = features.some(
    (f) =>
      isDrawn(f) &&
      (!readDrawing(f) || !layers.some((l) => l.id === f.layer_id && l.visible && !l.locked)),
  );
  useEffect(() => {
    if (!dirty && !draft && !busy && !preview) return;
    const guard = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = true;
    };
    window.addEventListener("beforeunload", guard);
    return () => window.removeEventListener("beforeunload", guard);
  }, [dirty, draft, busy, preview]);
  function close() {
    if (running.current) return;
    if (preview && !window.confirm("Discard this paid preview? Your saved drawing will remain."))
      return;
    if ((dirty || draft) && !window.confirm("Discard unsaved drawing changes?")) return;
    onClose();
  }
  function edit(data: Partial<DrawLand>) {
    setLands((old) => old.map((l) => (l.id === selected ? { ...l, ...data } : l)));
  }
  async function run(task: "save" | "borders" | "render" | "apply" | "sculpt",resumeId?:string) {
    if (running.current || disabled || invalid) return;
    setOptions(false);
    running.current = true;
    setError("");
    setBusy("Checking drawing…");
    try {
      if(task==="render"||task==="apply")await assertNoProtectedZones(start);
      let checkedBasis = basis;
      if (dirty) {
        setBusy("Saving outlines and terrain…");
        const current = await saveDrawings(qc, start, basis, lands);
        checkedBasis = current;
        setBasis(current);
        setSaved(digest);
        void qc.invalidateQueries({
          predicate: (q) =>
            ["childFeatures", "entryFeatures", "atlas-shared-context", "enclosingAreas"].includes(
              String(q.queryKey[0]),
            ),
        });
      }
      let shoreline: ReturnType<typeof shorelineForLand>;
      if (!dirty || task === "render" || task === "apply") {
        const fresh = await loadDrawingState(qc, start);
        if (drawingBasis(fresh.features) !== checkedBasis)
          throw Error("Outlines changed. Reopen the drawing.");
        checkDrawings(start, fresh.features, fresh.layers, fresh.lore, lands,fresh.plan?.landmasses);
        if (active && (task === "render" || task === "apply")) {
          shoreline = shorelineForLand(start, active, fresh);
          const revision = shoreline ? layerRevision(shoreline.masks) : null;
          if (task === "render") shorelineBasis.current = revision;
          else if (revision !== shorelineBasis.current)
            throw Error("Shoreline paint changed. Review the saved masks and re-render this land.");
        }
      }
      if (task === "save") {
        toast.success("Drawing saved");
        onClose();
        return;
      }
      if (!active) return;
      if (task === "sculpt") {
        onSculpt?.();
        return;
      }
      if (task === "borders") {
        onBorders(active.id);
        return;
      }
      if (task === "render" && imageUrl) {
        if (!artist) throw Error("Select an available render model.");
        setBusy("Rendering " + active.name + " with " + artist.label);
        const extra: [edit?: Parameters<typeof renderDrawLand>[5]] = previous.length || shoreline || model || isGptAtlasRenderer(artist.id)
          ? [{previous,...((background||resumeId)&&isGptAtlasRenderer(artist.id)?{background:{id:resumeId,label:active.name,basis:JSON.stringify([digest,shorelineBasis.current])}}:{}), originalUrl: previous.length ? originalUrl : undefined, shoreline, renderModel: model || undefined, ...(isGptAtlasRenderer(artist.id)?{renderQuality:quality}:{})}]
          : [];
        const result=await renderDrawLand(
            start,
            active,
            imageUrl,
            lands.filter((l) => l.id !== active.id),
            interpretation,
            ...extra,
          );
        if(!result){
          void qc.invalidateQueries({queryKey:["spark-atlas-map-jobs"]});
          toast.success("Land queued. You can leave and check Spark Activity.");
          onClose();
        }else setPreview(result);
        return;
      }
      if (task === "apply" && preview) {
        setBusy("Saving artwork…");
        // Redrawing a continent replaces any painted sites inside it. Offer them
        // again through Commit lore. Keep all other continents' records.
        const sites = (shown?.sites ?? (shown ? [] : history?.originalSites) ?? []).filter(
          (s) => !pointInPolygon(s.point, active.ring),
        );
        await saveVisualArtwork(start, [], preview, "terrain", shown?.children ?? [], sites, {
          ...rendered,
          [active.id]: landDigest(active),
        });
        await qc.invalidateQueries({ queryKey: qk.maps(map.project_id) });
        toast.success(active.name + " rendered. Check Commit lore for any places to paint.");
        onClose();
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : "The drawing could not be saved.");
      void qc.invalidateQueries({ queryKey: qk.features(map.id) });
    } finally {
      running.current = false;
      setBusy("");
    }
  }
  return (
    <>
    {minimized&&<div role="status" className="fixed bottom-20 right-4 z-50 max-w-[calc(100vw-2rem)] rounded-lg border bg-popover p-3 shadow-lg"><p className="text-sm font-medium">{busy|| (preview?"Terrain ready for review":error?"Terrain render needs attention":"Terrain editor")}</p><p className="text-xs text-muted-foreground">Keep this Atlas map open to retain the preview.</p><Button variant="outline" className="mt-2 w-full min-h-10" onClick={()=>minimize(false)}>Return to terrain render</Button></div>}
    <Dialog
      open={!minimized}
      onOpenChange={(v) => {
        if (!v) close();
      }}
    >
      <DialogContent
        className="atlas-draw-dialog flex min-h-0 w-screen max-w-none flex-col gap-0 overflow-hidden p-0"
        style={{ maxWidth: "100vw", width: "100vw", height: "100dvh", maxHeight: "100dvh", padding: 0, paddingTop: "env(safe-area-inset-top, 0px)" }}
        onEscapeKeyDown={event => { if (options || renderOpen) {event.preventDefault();setOptions(false);setRenderOpen(false);} }}
      >
        <header className="atlas-draw-header flex shrink-0 min-w-0 items-center gap-1 border-b py-1 pl-2 pr-10">
          <DialogTitle className="mr-auto min-w-0 flex-1 truncate text-base">
            {preview ? "Review terrain" : map.name}
          </DialogTitle>
          <DialogDescription className="sr-only">
            Paint continents, add terrain and review each landmass before applying it.
          </DialogDescription>
          {busy.startsWith("Rendering ")&&<Button size="sm" variant="outline" className="min-h-10" onClick={()=>minimize(true)}>Minimise render</Button>}
          {!preview && <Button type="button" variant="ghost" size="icon" className="size-10 shrink-0" aria-label={focusMode ? "Exit full screen drawing" : "Full screen drawing"} title={focusMode ? "Exit full screen drawing" : "Full screen drawing"} aria-pressed={focusMode} onClick={() => {setFocusMode(v => !v);setOptions(false);setRenderOpen(false);}}>{focusMode ? <Minimize /> : <Maximize />}</Button>}
          {!preview && !focusMode && active && onSculpt && (
            <Button
              size="sm"
              className="min-h-10 shrink-0 px-2"
              variant="secondary"
              disabled={disabled || invalid}
              onClick={() => void run("sculpt")}
            >
              {dirty ? "Save & sculpt" : "Sculpt"}
            </Button>
          )}
          {!preview && (
            <Button
              size="sm"
              className="min-h-10 shrink-0 px-2"
              variant="outline"
              disabled={disabled || invalid}
              onClick={() => void run("save")}
            >
              Save &amp; close
            </Button>
          )}
        </header>
        {(changed || invalid || error || full) && (
          <p role="alert" className="max-h-[15dvh] shrink-0 overflow-y-auto bg-destructive/10 px-3 py-2 text-xs">
            {changed
              ? "Artwork changed. Reopen this map before drawing."
              : invalid
                ? "A drawing is invalid or its layer is locked or hidden. Check the landmass layer before editing."
                : error || "Artwork history is full. Drawing changes can still be saved."}
          </p>
        )}
        {busy && (
          <div role="status" className="shrink-0 bg-primary/10 p-1 text-center text-xs">
            {busy}
          </div>
        )}
        {preview ? (
          <div className="min-h-0 flex-1 overflow-auto bg-muted">
            <button
              type="button"
              className={zoomed ? "block" : "block size-full"}
              onClick={() => setZoomed(!zoomed)}
              aria-label="Toggle full resolution"
            >
              <img
                className={zoomed ? "max-w-none" : "size-full object-contain"}
                src={preview}
                alt={"Proposed terrain for " + active?.name}
              />
            </button>
          </div>
        ) : (
          <DrawCanvas
            coastOnly={coastOnly} startPainting={startPainting}
            spanKm={spanKm ?? map.span_km}
            relief={sameCoast ? relief : null}
            lands={lands}
            onChange={setLands}
            selected={selected}
            onSelect={setSelected}
            imageUrl={imageUrl}
            rendered={rendered}
            lockedIds={locked}
            retainedIds={retained}
            restoredWater={<RestoredWater previous={previous} current={lands} originalUrl={originalUrl} />}
            disabled={!!busy || changed || invalid}
            onDraft={setDraft}
            focusMode={focusMode}
          />
        )}
        <footer className={preview ? "relative flex shrink-0 flex-wrap items-center gap-1.5 border-t p-2 text-xs" : "atlas-draw-footer"} hidden={focusMode && !preview}>
          {preview ? (
            <>
              <span className="mr-auto">
                {artist?.label} · Tap the image for full resolution. Check the coastline and placement.
              </span>
              <Button
                variant="outline"
                disabled={!!busy}
                onClick={() => {
                  setPreview(null);
                  setZoomed(false);
                }}
              >
                Discard preview
              </Button>
              <Button disabled={disabled} onClick={() => void run("apply")}>
                Apply terrain
              </Button>
            </>
          ) : active ? (
            <>
              <input
                className="h-10 w-0 min-w-0 flex-1 rounded border bg-background px-2 text-sm"
                aria-label="Continent name"
                maxLength={120}
                value={active.name}
                disabled={disabled}
                onChange={(e) => edit({ name: e.target.value })}
              />
              <Button
                size="sm"
                variant="secondary"
                className="min-h-10 shrink-0 gap-1 px-2"
                aria-expanded={options}
                aria-controls="land-options"
                disabled={disabled}
                onClick={() => {setOptions(!options);setRenderOpen(false);}}
              >
                Lore &amp; details <ChevronUp className={options ? "rotate-180" : ""} />
              </Button>
              <div
                id="land-options"
                className="atlas-draw-sheet"
                hidden={!options}
              >
                <div className="flex w-full items-center justify-between gap-2"><strong>Lore &amp; details</strong><Button size="sm" variant="ghost" onClick={() => setOptions(false)}>Close details</Button></div>
              <Button
                size="sm"
                className="min-h-10 px-2"
                variant="outline"
                disabled={disabled || invalid}
                onClick={() => void run("borders")}
              >
                Divide land
              </Button>
                <select
                  aria-label="Link continent lore"
                  className="h-10 w-32 min-w-0 flex-1 rounded border bg-background px-2 text-sm"
                  value={active.loreId ?? ""}
                  disabled={disabled}
                  onChange={(e) =>
                    edit({
                      loreId: e.target.value || null,
                      ...(e.target.value
                        ? {
                            name: continents
                              .find((c) => c.id === e.target.value)!
                              .name.slice(0, 120),
                          }
                        : {}),
                    })
                  }
                >
                  <option value="">Link lore…</option>
                  {continents.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
                <span className="text-muted-foreground">
                  {ready ? "Rendered" : dirty ? "Unsaved" : "Charted"}
                  {locked.has(active.id) ? " · Coast locked by borders" : retained.has(active.id) ? " · Coast editable" : ""}
                </span>
                <span className="text-muted-foreground">
                  {rendered[active.id] &&
                    "Redrawing replaces this continent’s painted details. Its pins stay saved."}
                </span>
              </div>
              <Button size="sm" variant="secondary" className="min-h-10 shrink-0 gap-1 px-2" aria-expanded={renderOpen} aria-controls="land-render-options" disabled={disabled || invalid || !imageUrl || full} onClick={() => {setRenderOpen(!renderOpen);setOptions(false);}}><SlidersHorizontal /> Render</Button>
              <div id="land-render-options" className="atlas-draw-sheet" hidden={!renderOpen}>
                <div className="flex w-full items-center justify-between gap-2"><strong>Render settings</strong><Button size="sm" variant="ghost" onClick={() => setRenderOpen(false)}>Close render settings</Button></div>
                <div className="min-w-0 basis-full sm:min-w-44 sm:flex-1">
                  <RenderModelPicker
                    kind="draw-land"
                    size={ATLAS_FINAL_GPT_SIZE}
                    value={model}
                    quality={quality}
                    onQualityChange={setQuality}
                    disabled={disabled || invalid}
                    onChange={(id) => setModel(id === landModels[0].id ? "" : id)}
                  />
                </div>
                <label className="flex flex-1 min-w-36 items-center gap-1">
                  <span className="sr-only">Terrain interpretation</span>
                  <select
                    aria-label="Terrain interpretation"
                    className="h-10 w-full rounded border bg-background px-2 text-sm"
                    value={interpretation}
                    disabled={disabled || invalid}
                    onChange={(e) => setInterpretation(terrainInterpretation(e.target.value))}
                  >
                    <option value="natural">Natural · interpret terrain</option>
                    <option value="precise">Precise · follow brushwork</option>
                  </select>
                </label>
                {isGptAtlasRenderer(artist?.id)&&<BackgroundEdits key={active.id} land projectId={map.project_id} mapId={map.id} enabled={background} onEnable={setBackground}
                  disabled={disabled||invalid||!imageUrl||full} onReview={id=>{if(dirty){toast.error("Save your drawing before reopening a draft.");return;}setRenderOpen(false);void run("render",id);}}/>}
                <SparkButton
                  size="sm"
                  className="min-h-10"
                  actions={mapCoinActions(renderRequestSize(artist?.id,ATLAS_FINAL_GPT_SIZE,quality))}
                  disabled={disabled || invalid || !imageUrl || full}
                  onClick={() => {setRenderOpen(false);void run("render");}}
                >
                  {background&&isGptAtlasRenderer(artist?.id)?"Queue terrain":retained.has(active.id) ? "Re-render land" : "Render terrain"}
                </SparkButton>
                <span className="w-full text-muted-foreground">
                  {interpretation === "natural" ? "Organic terrain and natural detail. Coastlines and saved water stay fixed." : "Keep painted material shapes closer to the drawing."}
                </span>
              </div>
            </>
          ) : (
            <span className="text-muted-foreground">
              Paint one landmass at a time. Pinch to zoom in for detail.
            </span>
          )}
        </footer>
      </DialogContent>
    </Dialog>
    </>
  );
}

/** Restore only retired shoreline pixels. Preserve other land and marine
 * artwork, including when users restore an older visual revision. */
function oldShores(features: Feature[], lands: DrawLand[], rendered?: Record<string, string>) {
  if (!rendered) return [];
  return lands.flatMap((land) => {
    const feature = features.find((f) => f.id === land.id);
    const digest = rendered[land.id];
    if (!feature || !digest) return [];
    const ring = previousDrawingRing(feature, digest) ?? feature.geometry;
    return layerRevision(ring) !== layerRevision(land.ring) ? [ring] : [];
  });
}

function RestoredWater({previous, current, originalUrl}: {previous: Pt[][]; current: DrawLand[]; originalUrl?: string | null}) {
  const id = useId();
  if (!previous.length || !originalUrl) return null;
  return <svg viewBox="0 0 1 1" preserveAspectRatio="none" className="pointer-events-none absolute inset-0 size-full" aria-hidden>
    <defs><mask id={id} maskUnits="userSpaceOnUse" x={0} y={0} width={1} height={1}>
      {previous.map((ring, i) => <polygon key={i} fill="white" points={ring.join(" ")} />)}
      {current.map((land) => <polygon key={land.id} fill="black" points={land.ring.join(" ")} />)}
    </mask></defs>
    <image href={originalUrl} width={1} height={1} preserveAspectRatio="none" mask={`url(#${id})`} />
  </svg>;
}

export function ChartedLand({
  features,
  rendered,
  originalUrl,
}: {
  features: Feature[];
  rendered?: Record<string, string>;
  originalUrl?: string | null;
}) {
  const lands = useMemo(() => features.flatMap((f) => readDrawing(f) ?? []), [features]);
  const previous = useMemo(() => oldShores(features, lands, rendered), [features, lands, rendered]);
  const ref = useRef<HTMLCanvasElement>(null);
  const drawings = useMemo(
    () => lands.filter((land) => rendered?.[land.id] !== landDigest(land)),
    [lands, rendered],
  );
  const textures = useTerrainTextures(
    drawings.length
      ? [DEFAULT_GROUND, ...drawings.flatMap((land) => land.strokes.map((s) => s.brush))]
      : [],
  );
  useEffect(() => {
    const ctx = ref.current?.getContext("2d");
    if (!ctx) return;
    ctx.clearRect(0, 0, 1920, 960);
    for (const land of drawings) renderTerrain(ctx, land, textures, rendered?.[land.id]);
  }, [drawings, rendered, textures]);
  return (
    <>
    <RestoredWater previous={previous} current={lands} originalUrl={originalUrl} />
    <canvas
      className="pointer-events-none absolute inset-0 size-full"
      ref={ref}
      width={1920}
      height={960}
      aria-hidden
    />
    </>
  );
}
