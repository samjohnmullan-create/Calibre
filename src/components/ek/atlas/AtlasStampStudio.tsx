import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Maximize, Minus, Plus, Redo2, Shuffle, Undo2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import type { Feature, MapRow } from "@/lib/ek/api";
import type { Pt } from "@/lib/ek/geometry";
import { displayArtworkPath } from "@/lib/ek/atlas-visual-revisions";
import { markerScale } from "@/lib/ek/marker-editing";
import {
  nextStampVariant,
  stampInfo,
  stampIcon,
  stampImage,
  stampKinds,
  type StampKind,
  type StampPlacement,
  type StampView,
} from "@/lib/ek/atlas-stamps";
import { MapViewport, useViewport, type ViewportApi } from "./MapViewport";

type Props = {
  map: MapRow;
  imageUrl: string;
  under: ReactNode;
  existing: Feature[];
  onSave: (stamps: StampPlacement[]) => Promise<void>;
  onClose: () => void;
};
const inside = (p: Pt) => p.every((n) => n >= 0 && n <= 1);
const variants = [0, 1, 2, 3];

// Match the main map's marker scale. The centre is in map coordinates and
// remains registered when panning, zooming or rotating a phone.
function StampLayer({
  stamps,
  preview,
}: {
  stamps: StampPlacement[];
  preview: StampPlacement | null;
}) {
  const { k, W, H } = useViewport();
  function image({ point, icon, scale }: StampPlacement, key: number) {
    const size = (32 * scale) / k;
    return (
      <image
        key={key}
        href={stampImage(icon)}
        width={size}
        height={size}
        x={point[0] * W - size / 2}
        y={point[1] * H - size / 2}
      />
    );
  }
  return (
    <g pointerEvents="none" aria-hidden>
      {stamps.map(image)}
      {preview && <g opacity={0.7}>{image(preview, -1)}</g>}
    </g>
  );
}

export function AtlasStampStudio({ map, imageUrl, under, existing, onSave, onClose }: Props) {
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
  const [kind, setKind] = useState<StampKind>("forest");
  const [view, setView] = useState<StampView>("overhead");
  const [sample, setSample] = useState(() => nextStampVariant());
  const [locked, setLocked] = useState<number | null>(null);
  const [scale, setScale] = useState(1);
  const [cursor, setCursor] = useState<Pt | null>(null);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const lock = useRef(false);
  const blocked = stale || saving;
  const stamps = useMemo(() => {
    const saved: StampPlacement[] = [];
    for (const f of existing) {
      const icon = f.style?.icon;
      if (icon && stampImage(icon) && f.geometry[0])
        saved.push({ icon, point: f.geometry[0], scale: markerScale(f) });
    }
    return [...saved, ...pending];
  }, [existing, pending]);
  const icon = stampIcon(kind, locked ?? sample, view);
  const dirty = pending.length > 0;
  const full = pending.length >= 200;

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
    setPending((old) => [...old, { point, icon, scale }]);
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
  function close() {
    if (!lock.current && (!dirty || window.confirm("Discard your unsaved stamps?"))) onClose();
  }
  async function save() {
    if (lock.current || blocked || !dirty) return;
    lock.current = true;
    setSaving(true);
    setError("");
    try {
      await onSave(pending);
      onClose();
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
      >
        <header className="flex min-h-14 shrink-0 items-center gap-2 border-b py-1 pr-12 pl-3">
          <div className="min-w-0 flex-1">
            <DialogTitle className="truncate text-base">Map stamps</DialogTitle>
            <DialogDescription aria-live="polite" className="truncate text-xs">
              {pending.length} new · {map.name}
            </DialogDescription>
          </div>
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
        <div className="flex min-h-0 flex-1 flex-col md:flex-row">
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
                imageUrl={imageUrl}
                W={map.width ?? 1}
                H={map.height ?? 1}
                under={under}
                singleTapMode
                cursor="crosshair"
                onTap={place}
                onHover={(p) => setCursor(p && inside(p) ? p : null)}
                overlay={
                  <StampLayer
                    stamps={stamps}
                    preview={!blocked && !full && cursor ? { point: cursor, icon, scale } : null}
                  />
                }
              />
            </div>
          </div>
          <div className="max-h-[44dvh] shrink-0 overflow-y-auto overscroll-contain border-t px-3 pt-2 pb-[max(.75rem,env(safe-area-inset-bottom))] md:max-h-none md:w-80 md:border-t-0 md:border-l md:pt-4">
            <fieldset className="min-w-0 space-y-2" disabled={blocked}>
              <p className="text-xs text-muted-foreground">
                {full
                  ? "Save these 200 stamps before placing more."
                  : "Tap to place. Drag to pan or pinch to zoom."}
              </p>
              <div
                role="group"
                aria-label="Stamp view"
                className="grid grid-cols-2 gap-1 rounded-md border p-1"
              >
                {(["overhead", "angled"] as const).map((option) => (
                  <Button
                    key={option}
                    size="sm"
                    className="min-h-10 aria-pressed:ring-1 aria-pressed:ring-primary"
                    variant={view === option ? "secondary" : "ghost"}
                    aria-pressed={view === option}
                    onClick={() => setView(option)}
                  >
                    {option === "overhead" ? "Overhead" : "Angled"}
                  </Button>
                ))}
              </div>
              <div role="group" aria-label="Stamp type" className="grid grid-cols-4 gap-1">
                {stampKinds.map(({ id, name }) => (
                  <Button
                    variant={kind === id ? "secondary" : "outline"}
                    aria-pressed={kind === id}
                    className="h-16 min-w-0 flex-col gap-0 px-0 py-1 text-xs aria-pressed:ring-1 aria-pressed:ring-primary"
                    key={id}
                    onClick={() => {
                      if (id === kind) return;
                      setKind(id);
                      setLocked(null);
                    }}
                  >
                    <img
                      alt=""
                      src={stampImage(stampIcon(id, 0, view))}
                      className="size-10 object-contain"
                    />
                    {name}
                  </Button>
                ))}
              </div>
              <div role="group" aria-label="Stamp variation" className="grid grid-cols-5 gap-1">
                <Button
                  variant={locked === null ? "secondary" : "outline"}
                  aria-pressed={locked === null}
                  className="h-12 min-w-0 flex-col gap-0 px-0 text-[11px] aria-pressed:ring-1 aria-pressed:ring-primary"
                  onClick={() => setLocked(null)}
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
                    onClick={() => setLocked(n)}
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
              <div className="text-xs font-medium" aria-live="polite">
                {locked === null ? "Next" : "Selected"} · {stampInfo(icon)?.label}
              </div>
              <label className="flex items-center gap-2 text-xs">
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
                <span className="w-10 text-right tabular-nums">{Math.round(scale * 100)}%</span>
              </label>
              <p className="text-xs text-muted-foreground">
                {locked === null
                  ? "Random picks a new variation each tap. Choose a thumbnail to repeat it."
                  : "Variation " + (locked + 1) + " stays selected. Tap Random to mix variations."}
              </p>
            </fieldset>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
