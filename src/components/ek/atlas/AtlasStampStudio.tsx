import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import {
  Castle,
  Globe,
  Leaf,
  Maximize,
  Minus,
  Mountain,
  Plus,
  Redo2,
  RotateCcw,
  RotateCw,
  Search,
  Shuffle,
  Sparkles,
  Undo2,
  Waves,
  X,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import type { Feature, MapRow } from "@/lib/ek/api";
import type { Pt } from "@/lib/ek/geometry";
import { displayArtworkPath } from "@/lib/ek/atlas-visual-revisions";
import { markerScale, stampRotation } from "@/lib/ek/marker-editing";
import {
  nextStampVariant,
  searchStamps,
  stampSize,
  stampCanopyTexture,
  stampGroundKm,
  stampGroups,
  stampInfo,
  stampIcon,
  stampImage,
  stampKinds,
  type StampGroup,
  type StampKind,
  type StampPlacement,
  type StampView,
} from "@/lib/ek/atlas-stamps";
import { captureCamera, type CameraCentre } from "@/lib/ek/atlas-camera";
import {
  LinkedStampArtwork,
  StampArtwork,
  type GroundStamp,
  type LinkedStamps,
} from "./StampArtwork";
import { MapViewport, useViewport, type ViewportApi } from "./MapViewport";

type Props = {
  map: MapRow;
  spanKm?: number|null;
  imageUrl: string;
  under: ReactNode;
  existing: Feature[];
  placementHeight?: (point: Pt) => number | null;
  onSave: (stamps: StampPlacement[]) => Promise<void>;
  onClose: (camera: CameraCentre | null) => void;
  initialCamera?: CameraCentre | null;
  linked?: LinkedStamps;
};
const inside = (p: Pt) => p.every((n) => n >= 0 && n <= 1);
const variants = [0, 1, 2, 3];
const groupIcons = {
  terrain: Mountain,
  satellite: Globe,
  biomes: Leaf,
  fantasy: Sparkles,
  structures: Castle,
  water: Waves,
};
type Choice = { kind: StampKind; locked: number | null };

function StampSearch({
  onChoose,
}: {
  onChoose: (entry: ReturnType<typeof searchStamps>[number]) => void;
}) {
  const [query, setQuery] = useState("");
  const entries = useMemo(() => searchStamps(query), [query]);
  return (
    <>
      <input
        autoFocus
        type="search"
        aria-label="Find stamps"
        className="h-11 w-full shrink-0 rounded-md border bg-background px-3 text-base"
        placeholder="Search all stamps"
        value={query}
        onChange={(event) => setQuery(event.target.value)}
      />
      <p className="text-xs text-muted-foreground" role="status">
        {entries.length
          ? `${entries.length} ${entries.length === 1 ? "match" : "matches"} · Choose one, then tap the map`
          : "No matching stamps. Try another name or material."}
      </p>
      <div
        key={query}
        role="group"
        aria-label="Matching stamps"
        className="grid min-h-16 content-start gap-1 overflow-y-auto overscroll-contain p-1"
      >
        {entries.map((entry) => (
          <Button
            key={entry.image}
            type="button"
            variant="ghost"
            className="h-auto min-h-12 justify-start gap-2 px-2 py-1 text-left text-xs whitespace-normal"
            onClick={() => onChoose(entry)}
          >
            <img
              alt=""
              loading="lazy"
              src={entry.image}
              className="size-10 shrink-0 object-contain"
            />
            <span>
              {entry.label}
              <span className="block text-muted-foreground">
                {entry.name} · {entry.view === "overhead" ? "Overhead" : "Angled"}
              </span>
            </span>
          </Button>
        ))}
      </div>
    </>
  );
}

// Saved artwork, pending placements and hover previews share the main map's
// ground coordinates. MapViewport already applies the camera transform.
function StampLayer({
  stamps,
  linked,
  preview,
  spanKm,
}: {
  stamps: GroundStamp[];
  linked?: LinkedStamps;
  preview: StampPlacement | null;
  spanKm?: number | null;
}) {
  const { W, H } = useViewport();
  const artwork = useMemo(
    () => stamps.map((item, key) => <StampArtwork key={key} {...item} W={W} H={H} spanKm={spanKm} />),
    [stamps, W, H, spanKm],
  );
  return (
    <svg width={W} height={H} overflow="hidden" pointerEvents="none" aria-hidden>
      {linked && <LinkedStampArtwork links={linked} W={W} H={H} spanKm={spanKm} />}
      {artwork}
      {preview && <StampArtwork {...preview} W={W} H={H} spanKm={spanKm} opacity={0.7} />}
    </svg>
  );
}

export function AtlasStampStudio({
  map,
  spanKm,
  imageUrl,
  under,
  existing,
  linked,
  initialCamera,
  placementHeight,
  onSave,
  onClose,
}: Props) {
  const camera = useRef<ViewportApi>(null);
  const [original] = useState(map);
  const stale =
    map.id !== original.id ||
    map.project_id !== original.project_id ||
    map.image_path !== original.image_path ||
    displayArtworkPath(map) !== displayArtworkPath(original) ||
    map.width !== original.width ||
    map.height !== original.height;
  const [pending, setPending] = useState<StampPlacement[]>([]);
  const [redo, setRedo] = useState<StampPlacement[]>([]);
  const [group, setGroup] = useState<StampGroup>("terrain");
  const [searching, setSearching] = useState(false);
  const searchButton = useRef<HTMLButtonElement>(null);
  const activeTile = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!searching) activeTile.current?.scrollIntoView?.({ block: "nearest" });
  }, [group, searching]);
  const [choices, setChoices] = useState<Partial<Record<StampGroup, Choice>>>({});
  const [terrainView, setTerrainView] = useState<StampView>("overhead");
  const [sample, setSample] = useState(() => nextStampVariant());
  // Remember the last stamp in each collection, including a pinned variation.
  const kinds = stampKinds.filter((item) => item.group === group);
  const { kind, locked } = choices[group] ?? { kind: kinds[0].id, locked: null };
  const view = group === "terrain" ? terrainView : "overhead";
  function choose(kind: StampKind, locked: number | null, collection = group) {
    setChoices((old) => ({ ...old, [collection]: { kind, locked } }));
  }
  function closeSearch() {
    setSearching(false);
    searchButton.current?.focus({ preventScroll: true });
  }
  const [scale, setScale] = useState(1);
  const [rotation, setRotation] = useState(0);
  const [zoom, setZoom] = useState(initialCamera?.k ?? 0);
  const groundKm=stampGroundKm(map.width??1,map.height??1,scale,spanKm);
  const pixelWidth = stampSize(map.width ?? 1, map.height ?? 1, scale) * zoom;
  const [cursor, setCursor] = useState<Pt | null>(null);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const lock = useRef(false);
  const blocked = stale || saving;
  const stamps = useMemo(() => {
    const saved: GroundStamp[] = [];
    for (const f of existing) {
      const icon = f.style?.icon;
      if (icon && stampImage(icon) && f.geometry[0])
        saved.push({
          icon,
          point: f.geometry[0],
          scale: markerScale(f),
          rotation: stampRotation(f.style),
          opacity: linked?.layers.get(f.layer_id ?? "")?.opacity,
        });
    }
    return [...saved, ...pending];
  }, [existing, pending, linked]);
  const icon = stampIcon(kind, locked ?? sample, view);
  const brush = { icon, scale, ...(rotation ? { rotation } : {}) };
  const dirty = pending.length > 0;
  const full = pending.length >= 200;
  const probe = cursor ?? pending.at(-1)?.point;
  const metres = !stale && probe ? placementHeight?.(probe) : null;

  useEffect(() => {
    if (!dirty) return;
    const guard = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = "";
    };
    window.addEventListener("beforeunload", guard);
    return () => window.removeEventListener("beforeunload", guard);
  }, [dirty]);

  function place(point: Pt) {
    if (blocked || full || lock.current || !inside(point)) return;
    setPending((old) => [...old, { point, ...brush }]);
    setRedo([]);
    setError("");
    setSample(nextStampVariant(locked ?? sample));
    setCursor(null);
  }
  function history(forward: boolean) {
    const last = (forward ? redo : pending).at(-1);
    if (!last || blocked) return;
    const next = forward ? [...pending, last] : pending.slice(0, -1);
    setPending(next);
    setRedo(forward ? redo.slice(0, -1) : [...redo, last]);
    const previous = variants.find((n) => stampIcon(kind, n, view) === next.at(-1)?.icon);
    setSample(nextStampVariant(previous));
    setError("");
  }
  function leave() {
    onClose(stale ? null : captureCamera(camera.current));
  }
  function close() {
    if (!lock.current && (!dirty || window.confirm("Discard your unsaved stamps?"))) leave();
  }
  async function save() {
    if (lock.current || blocked || !dirty) return;
    lock.current = true;
    setSaving(true);
    setError("");
    try {
      await onSave(pending);
      leave();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not save stamps. Try again.");
    } finally {
      lock.current = false;
      setSaving(false);
    }
  }
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) close();
      }}
    >
      <DialogContent
        className="flex h-[99dvh] min-h-0 w-screen max-w-none flex-col gap-0 overflow-hidden p-0"
        style={{ width: "100vw", maxWidth: "100vw", maxHeight: "100dvh", padding: 0 }}
        onEscapeKeyDown={(event) => {
          if (!searching) return;
          event.preventDefault();
          closeSearch();
        }}
      >
        <header className="flex min-h-14 shrink-0 items-center gap-2 border-b py-1 pr-12 pl-3">
          <div className="min-w-0 flex-1">
            <DialogTitle className="truncate text-base">Map stamps</DialogTitle>
            <DialogDescription aria-live="polite" className="truncate text-xs">
              {pending.length} new · {map.name}
            </DialogDescription>
          </div>
          <Button
            ref={searchButton}
            size="icon"
            variant="ghost"
            aria-label={searching ? "Close stamp search" : "Search stamps"}
            aria-expanded={searching}
            disabled={blocked}
            onClick={() => (searching ? closeSearch() : setSearching(true))}
          >
            {searching ? <X /> : <Search />}
          </Button>
          <Button
            size="sm"
            className="min-h-10"
            disabled={blocked || !dirty}
            onClick={() => void save()}
          >
            {saving ? "Saving…" : "Save stamps"}
          </Button>
        </header>
        {(stale || error) && (
          <p
            role="alert"
            className="max-h-20 shrink-0 overflow-y-auto bg-destructive/10 p-2 text-xs text-destructive"
          >
            {stale ? "The map changed. Reopen Stamps to use its current artwork." : error}
          </p>
        )}
        <div className="flex min-h-0 flex-1 flex-col md:flex-row landscape:flex-row">
          <div className="flex min-h-0 min-w-0 flex-1 flex-col">
            <div className="flex shrink-0 justify-between border-b px-1">
              <div className="flex">
                <Button
                  size="icon"
                  variant="ghost"
                  className="size-10"
                  aria-label="Undo stamp"
                  disabled={blocked || !dirty}
                  onClick={() => history(false)}
                >
                  <Undo2 />
                </Button>
                <Button
                  size="icon"
                  variant="ghost"
                  className="size-10"
                  aria-label="Redo stamp"
                  disabled={blocked || !redo.length}
                  onClick={() => history(true)}
                >
                  <Redo2 />
                </Button>
              </div>
              {metres != null && Number.isFinite(metres) ? (
                <span
                  className="min-w-0 truncate self-center text-[11px] text-muted-foreground tabular-nums sm:text-xs"
                  title={cursor ? "Elevation at cursor" : "Elevation of last stamp"}
                >
                  {cursor ? "Here" : "Last"} · {Math.round(metres).toLocaleString("en-AU")} m
                </span>
              ) : (
                <span className="hidden self-center text-xs text-muted-foreground min-[355px]:block landscape:max-md:hidden">
                  Tap to place
                </span>
              )}
              <div className="flex">
                <Button
                  size="icon"
                  variant="ghost"
                  className="size-10"
                  aria-label="Zoom out"
                  onClick={() => camera.current?.zoomBy(1 / 1.5)}
                >
                  <Minus />
                </Button>
                <Button
                  size="icon"
                  variant="ghost"
                  className="size-10"
                  aria-label="Zoom in"
                  onClick={() => camera.current?.zoomBy(1.5)}
                >
                  <Plus />
                </Button>
                <Button
                  size="icon"
                  variant="ghost"
                  className="size-10"
                  aria-label="Fit map"
                  onClick={() => camera.current?.fit()}
                >
                  <Maximize />
                </Button>
              </div>
            </div>
            <div
              className="min-h-0 flex-1 focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary"
              role="application"
              tabIndex={0}
              aria-label="Stamp placement map"
              aria-description="Tap to place. Drag to pan. Use arrow keys to position a stamp and Enter to place it."
              onBlur={() => setCursor(null)}
              onKeyDown={(e) => {
                if (blocked) return;
                const p: Pt = cursor ?? [0.5, 0.5];
                if (e.key === " " || e.key === "Enter") {
                  e.preventDefault();
                  if (!e.repeat) {
                    place(p);
                    setCursor(p);
                  }
                } else if (["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"].includes(e.key)) {
                  e.preventDefault();
                  const speed = e.shiftKey ? 0.05 : 0.01;
                  const clamp = (n: number) => Math.max(0, Math.min(1, n));
                  setCursor([
                    clamp(
                      p[0] +
                        speed * (Number(e.key === "ArrowRight") - Number(e.key === "ArrowLeft")),
                    ),
                    clamp(
                      p[1] + speed * (Number(e.key === "ArrowDown") - Number(e.key === "ArrowUp")),
                    ),
                  ]);
                }
              }}
            >
              <MapViewport
                ref={camera}
                initialCamera={initialCamera}
                imageUrl={imageUrl}
                W={map.width ?? 1}
                H={map.height ?? 1}
                under={under}
                singleTapMode
                cursor="crosshair"
                onViewChange={(view) => {
                  setCursor(null);
                  setZoom(view.k);
                }}
                onTap={place}
                onHover={(p) => setCursor(p && inside(p) ? p : null)}
                overlay={
                  <StampLayer
                    stamps={stamps}
                    linked={linked}
                    spanKm={spanKm}
                    preview={!blocked && !full && cursor ? { point: cursor, ...brush } : null}
                  />
                }
              />
            </div>
          </div>
          <fieldset
            className="h-[min(52dvh,25rem)] min-h-0 min-w-0 shrink-0 border-t bg-background md:h-auto md:w-[22rem] md:border-t-0 md:border-l landscape:h-auto landscape:max-md:w-72 landscape:max-md:border-t-0 landscape:max-md:border-l"
            disabled={blocked}
          >
            <div className="flex h-full min-h-0 flex-col gap-1 overflow-y-auto overscroll-contain px-2 pt-1.5 pb-[max(.375rem,env(safe-area-inset-bottom))] md:gap-2 md:px-3 md:pt-3 [@media(max-height:680px)]:gap-0.5">
              {searching ? (
                <StampSearch
                  onChoose={(entry) => {
                    setGroup(entry.group);
                    if (entry.group === "terrain") setTerrainView(entry.view);
                    choose(entry.kind, entry.variant, entry.group);
                    closeSearch();
                  }}
                />
              ) : (
                <>
                  <div
                    role="group"
                    aria-label="Stamp collection"
                    className="grid shrink-0 grid-cols-3 gap-0.5 rounded-lg bg-muted p-0.5"
                  >
                    {stampGroups.map(({ id, name }) => {
                      const Icon = groupIcons[id];
                      return (
                        <Button
                          key={id}
                          type="button"
                          size="sm"
                          variant="ghost"
                          aria-pressed={group === id}
                          className="h-11 min-w-0 flex-col gap-1 px-0 text-[11px] aria-pressed:bg-background aria-pressed:text-primary aria-pressed:shadow-sm"
                          onClick={() => setGroup(id)}
                        >
                          <Icon aria-hidden className="size-3.5" />
                          {name}
                        </Button>
                      );
                    })}
                  </div>
                  {group === "terrain" && (
                    <div
                      role="group"
                      aria-label="Stamp view"
                      className="grid shrink-0 grid-cols-2 gap-1 p-0.5"
                    >
                      {(["overhead", "angled"] as const).map((option) => (
                        <Button
                          key={option}
                          size="sm"
                          className="min-h-10 [@media(max-height:680px)]:min-h-9 aria-pressed:ring-1 aria-pressed:ring-primary"
                          variant={view === option ? "secondary" : "ghost"}
                          aria-pressed={view === option}
                          onClick={() => setTerrainView(option)}
                        >
                          {option === "overhead" ? "Overhead" : "Angled"}
                        </Button>
                      ))}
                    </div>
                  )}
                  <div
                    key={group}
                    role="group"
                    aria-label="Stamp type"
                    className="grid min-h-[4.25rem] [@media(max-height:760px)]:min-h-14 grow grid-cols-4 content-start gap-1 overflow-y-auto overscroll-contain p-0.5 md:grow-0 landscape:grow-0"
                  >
                    {kinds.map(({ id, name }) => (
                      <Button
                        type="button"
                        ref={kind === id ? activeTile : null}
                        variant={kind === id ? "secondary" : "outline"}
                        aria-pressed={kind === id}
                        className="h-[3.875rem] min-w-0 flex-col gap-0 px-0.5 py-0.5 text-[11px] leading-3 whitespace-normal aria-pressed:ring-1 aria-pressed:ring-primary md:h-[4.5rem] [@media(max-height:760px)]:h-[3.125rem]"
                        key={id}
                        onClick={() => {
                          if (id !== kind) choose(id, null);
                        }}
                      >
                        <img
                          alt=""
                          src={stampImage(stampIcon(id, 0, view))}
                          className="size-9 object-contain md:size-11 [@media(max-height:760px)]:size-8"
                        />
                        <span className="line-clamp-2 max-w-full break-words">{name}</span>
                      </Button>
                    ))}
                  </div>
                  <div
                    className="flex min-h-7 shrink-0 items-center gap-1.5 border-t pt-1 text-xs font-medium"
                    aria-live="polite"
                  >
                    <img
                      className={
                        "shrink-0 object-contain " +
                        (group === "structures" || group === "water" ? "size-12" : "size-6")
                      }
                      alt=""
                      src={stampImage(icon)}
                      style={{ transform: `rotate(${rotation}deg)` }}
                    />
                    <span className="text-muted-foreground">
                      {locked === null ? "Next" : "Selected"}
                    </span>
                    <span>{stampInfo(icon)?.label}</span>
                  </div>
                  <div
                    role="group"
                    aria-label="Stamp variation"
                    className="grid shrink-0 grid-cols-5 gap-1 p-0.5"
                  >
                    <Button
                      variant={locked === null ? "secondary" : "outline"}
                      aria-pressed={locked === null}
                      className="h-12 min-w-0 flex-col gap-0 px-0 text-[11px] aria-pressed:ring-1 aria-pressed:ring-primary"
                      onClick={() => choose(kind, null)}
                    >
                      <Shuffle />
                      Random
                    </Button>
                    {variants.map((n) => (
                      <Button
                        key={n}
                        variant={locked === n ? "secondary" : "outline"}
                        aria-label={"Variation " + (n + 1)}
                        title={stampInfo(stampIcon(kind, n, view))?.label}
                        aria-pressed={locked === n}
                        className="relative h-12 min-w-0 px-0 py-1 aria-pressed:ring-1 aria-pressed:ring-primary"
                        onClick={() => choose(kind, n)}
                      >
                        <img
                          alt=""
                          src={stampImage(stampIcon(kind, n, view))}
                          className="size-10 object-contain"
                        />
                        {locked === null && sample === n && (
                          <span
                            className="absolute top-1 right-1 size-1.5 rounded-full bg-primary"
                            title="Next stamp"
                          />
                        )}
                      </Button>
                    ))}
                  </div>
                  <label className="flex shrink-0 items-center gap-2 px-0.5 text-xs">
                    Size
                    <input
                      type="range"
                      aria-label="Stamp size"
                      min={0.5}
                      max={3}
                      step={0.1}
                      value={scale}
                      className="h-10 min-w-0 flex-1 accent-primary"
                      onChange={(e) => setScale(Number(e.target.value))}
                    />
                    <span className="min-w-10 text-right tabular-nums">
                      {Math.round(scale * 100)}%
                    </span>
                    <span
                      className="min-w-14 text-right text-muted-foreground tabular-nums"
                      title="Stamp width on screen"
                      aria-label="Stamp width on screen"
                    >
                      {pixelWidth < 1 ? "<1" : Math.round(pixelWidth)} px
                    </span>
                  </label>
                  <p className="text-xs text-muted-foreground">{groundKm===null?"Set map width for physical stamp dimensions.":groundKm>=1?groundKm.toPrecision(3)+" km ground width":(groundKm*1000).toPrecision(3)+" m ground width"}. Zoom does not change ground size. For narrower detail, use a child map.</p>
                  {stampCanopyTexture(icon,scale,map.width??1,map.height??1,spanKm)&&<p className="text-xs text-muted-foreground">Canopy texture at this scale. Individual crowns require a close-up map.</p>}
                  <div className="flex shrink-0 items-center gap-1 text-xs">
                    <label className="flex min-w-0 flex-1 items-center gap-2">
                      Rotate
                      <input
                        type="range"
                        aria-label="Stamp rotation"
                        aria-valuetext={rotation + " degrees clockwise"}
                        min={0}
                        max={345}
                        step={15}
                        value={rotation}
                        className="h-10 min-w-0 flex-1 accent-primary"
                        onChange={(event) => setRotation(Number(event.target.value))}
                      />
                    </label>
                    <Button
                      size="icon"
                      variant="ghost"
                      className="size-10"
                      aria-label="Rotate stamp left"
                      onClick={() => setRotation((angle) => (angle + 345) % 360)}
                    >
                      <RotateCcw />
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      className="h-10 min-w-11 px-1 tabular-nums"
                      aria-label="Reset stamp rotation"
                      title="Reset stamp rotation"
                      onClick={() => setRotation(0)}
                    >
                      {rotation}°
                    </Button>
                    <Button
                      size="icon"
                      variant="ghost"
                      className="size-10"
                      aria-label="Rotate stamp right"
                      onClick={() => setRotation((angle) => (angle + 15) % 360)}
                    >
                      <RotateCw />
                    </Button>
                  </div>
                  {full ? (
                    <p role="status" className="text-xs">
                      Save these 200 stamps before placing more.
                    </p>
                  ) : (
                    <p
                      className={
                        "text-xs leading-relaxed text-muted-foreground md:block " +
                        (group === "terrain" ? "[@media(max-height:720px)]:hidden" : "hidden")
                      }
                    >
                      {locked === null
                        ? "Random picks a new variation each tap. Choose a thumbnail to repeat it."
                        : "Variation " +
                          (locked + 1) +
                          " stays selected. Tap Random to mix variations."}
                    </p>
                  )}
                </>
              )}
            </div>
          </fieldset>
        </div>
      </DialogContent>
    </Dialog>
  );
}
