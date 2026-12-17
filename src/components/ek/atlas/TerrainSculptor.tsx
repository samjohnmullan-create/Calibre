import { useState, useMemo, useRef, useReducer, useEffect } from "react";
import {
  ArrowDown,
  ArrowUp,
  ArrowUpToLine,
  AudioWaveform,
  ChevronsDown,
  CircleDot,
  Mountain,
  Undo2,
  Redo2,
  Equal,
  Waves,
  X,
  Droplets,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { dryLand, paintLakeStroke } from "@/lib/ek/sculpt-lake";
import type { Pt } from "@/lib/ek/geometry";
import type { Feature } from "@/lib/ek/api";
import { paintDistance } from "@/lib/ek/atlas-paint-scale";
import type { ElevationModel } from "@/lib/ek/elevation";
import type { Hydrology } from "@/lib/ek/hydrology";
import { paintedRelief } from "@/lib/ek/sculpt-painted";
import type { SculptTool, SculptBrush } from "@/lib/ek/sculpt-brush";
import { carveGorge, profileRiver } from "@/lib/ek/sculpt-river";
import { startSculpt, finishSculpt, sculptHistory } from "@/lib/ek/sculpt-session";
import { useRiverDrawing } from "./RiverDrawing";
import { SculptCanvas, type SculptSurface } from "./SculptCanvas";

export type SculptSource = {
  model: ElevationModel;
  basis: string;
  land: Uint8Array;
  width: number;
  height: number;
  spanKm: number | null;
  features: readonly Feature[];
  rivers: Hydrology["rivers"];
  lakes?: Hydrology["lakes"];
  waterBasis: string;
};
type Props = {
  name: string;
  source: SculptSource | null;
  problem: string;
  onClose: () => void;
  startRiver?: boolean;
  startWater?: boolean;
  surface?: SculptSurface;
  onSave: (
    next: ElevationModel,
    source: SculptSource,
    added?: Hydrology["rivers"],
    terrainChanged?: boolean,
    addedLakes?: Hydrology["lakes"],
  ) => Promise<void | { savedTerrain: ElevationModel; message: string }>;
};
const tools = [
  ["raise", "Raise", ArrowUp],
  ["lower", "Lower", ArrowDown],
  ["flatten", "Flatten", Equal],
  ["smooth", "Smooth", Waves],
  ["ridge", "Ridge", Mountain],
  ["plateau", "Plateau", ArrowUpToLine],
  ["valley", "Valley", ChevronsDown],
  ["crater", "Crater", CircleDot],
  ["roughen", "Roughen", AudioWaveform],
] as const;
const brushHints: Record<SculptTool, string> = {
  raise: "Tap for a hill or drag to lift a slope.",
  lower: "Tap for a basin or drag to lower a broad area.",
  flatten: "Full strength levels the centre to your target.",
  smooth: "Soften sharp slopes and blend neighbouring heights.",
  ridge: "Tap for a peak or drag to build a mountain range.",
  plateau:
    "Full strength raises a level shelf 1,500 m above your starting point. Higher peaks stay intact.",
  valley: "Drag to cut a V-shaped valley. Greater strength cuts deeper.",
  crater: "Tap for a crater or drag to carve a trough with raised edges.",
  roughen: "Paint uneven hills and dips. Repeat to make them more pronounced.",
};
const stepLabel = (b: SculptBrush) => {
  if (b.tool === "raise" || b.tool === "lower")
    return (b.tool === "lower" ? "−" : "+") + Math.round(b.strength * 1000) + " m";
  if (b.tool === "ridge") return "+" + Math.round(b.strength * 3000) + " m";
  return Math.round(b.strength * 100) + "%";
};
function Range({
  label,
  value,
  onChange,
  min,
  max,
  display,
}: {
  label: string;
  value: number;
  onChange: (v: number) => void;
  min: number;
  max: number;
  display: string;
}) {
  return (
    <label className="flex min-w-0 flex-col text-xs">
      <span className="flex flex-wrap items-center justify-between gap-x-1">
        {label}
        <b className="tabular-nums">{display}</b>
      </span>
      <input
        aria-label={label}
        aria-valuetext={display}
        className="h-9 w-full min-w-0 cursor-pointer accent-primary"
        type="range"
        min={min}
        max={max}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
      />
    </label>
  );
}
function sameSource(a: SculptSource, b: SculptSource) {
  return (
    a.basis === b.basis &&
    a.waterBasis === b.waterBasis &&
    a.width === b.width &&
    a.height === b.height &&
    a.model.sourceImagePath === b.model.sourceImagePath &&
    (a.land === b.land || a.land.every((n, i) => n === b.land[i]))
  );
}
export function TerrainSculptor(props: Props) {
  const [source, setSource] = useState(props.source);
  // A cache refresh while painting must not rebase the draft or throw it away.
  useEffect(() => {
    if (!source && props.source) setSource(props.source);
  }, [source, props.source]);
  if (!source)
    return (
      <div className="atlas-sculpt-actions" role="status">
        <span className="min-w-0 flex-1 text-xs">{props.problem || "Preparing the terrain…"}</span>
        <Button size="sm" variant="outline" onClick={props.onClose}>
          Back to map
        </Button>
      </div>
    );
  return (
    <Studio
      {...props}
      source={source}
      onPartial={(saved) => setSource({ ...source, model: saved, basis: JSON.stringify(saved) })}
      stale={!props.source || !sameSource(source, props.source)}
    />
  );
}

function Studio({
  source,
  name,
  stale,
  onPartial,
  startRiver,
  startWater,
  surface,
  onClose,
  onSave,
}: Props & { source: SculptSource; stale: boolean; onPartial: (saved: ElevationModel) => void }) {
  const { model, land, width, height, rivers, features, spanKm } = source;
  const [session] = useState(() => startSculpt(model, land, width, height));
  const [{ past, field, future }, commit] = useReducer(sculptHistory, {
    past: [],
    field: session.original,
    future: [],
  });
  const [brush, setBrush] = useState<SculptBrush>({
    tool: "raise",
    radius: 10,
    strength: 0.5,
    target: 200,
  });
  const [tilt, setTilt] = useState(false),
    [drawing, setDrawing] = useState(false),
    [saving, setSaving] = useState(false);
  const [river, setRiver] = useState(-1),
    [err, setErr] = useState("");
  type Panel = "brush" | "review" | "river" | "lake";
  const [panel, setPanel] = useState<Panel>(startWater ? "lake" : startRiver ? "river" : "brush");
  const [lakeSize, setLakeSize] = useState(5);
  type Lakes = Hydrology["lakes"];
  const [wet, setWet] = useState<{ past: Lakes[]; lakes: Lakes; future: Lakes[] }>({
    past: [],
    lakes: [],
    future: [],
  });
  const lakes = useMemo(() => [...(source.lakes ?? []), ...wet.lakes], [source.lakes, wet.lakes]);
  const dry = useMemo(
    () => (wet.lakes.length ? dryLand(land, width, height, wet.lakes) : land),
    [land, width, height, wet.lakes],
  );
  const sketch = useRiverDrawing(field, dry, width, height, rivers, lakes, setErr);
  const editingRiver = panel === "river";
  const paintingLake = panel === "lake";
  const hasWater = !!wet.lakes.length;
  function paintWater(points: Pt[]) {
    try {
      const next = paintLakeStroke(wet.lakes, points, lakeSize / 100, land, width, height);
      if (next.length + (source.lakes?.length ?? 0) > 60)
        throw Error("This map can hold up to 60 lakes.");
      setWet({ past: [...wet.past.slice(-49), wet.lakes], lakes: next, future: [] });
      setErr("");
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Paint inside the coastline.");
    }
  }
  function changeHistory(redo: boolean) {
    if (paintingLake) {
      const list = redo ? wet.future : wet.past;
      const next = list.at(-1);
      if (!next) return;
      setWet(
        redo
          ? { past: [...wet.past, wet.lakes], lakes: next, future: list.slice(0, -1) }
          : { past: list.slice(0, -1), lakes: next, future: [...wet.future, wet.lakes] },
      );
    } else if (editingRiver) {
      if (redo) sketch.redo();
      else sketch.undo();
    } else commit(redo ? "redo" : "undo");
    setErr("");
  }
  const channels = sketch.course ? [...sketch.base, sketch.course] : sketch.base;
  const [savedField, setSavedField] = useState<Float32Array>(session.original);
  function newRiver() {
    setPanel("river");
    setTilt(false);
    setRiver(-1);
    setErr("");
  }
  function review() {
    setPanel("review");
    setTilt(false);
    setRiver(channels.length - 1);
    setErr("");
  }
  const lock = useRef(false);
  const [suggested] = useState(() =>
    features.length ? paintedRelief(features, land, width, height) : null,
  );
  const terrainChanged =
    field !== savedField &&
    field.some(
      (n, i) =>
        Math.round(n - session.anchors[i]) !== Math.round(savedField[i] - session.anchors[i]),
    );
  const incomplete = sketch.points.length === 1;
  const changed = terrainChanged || hasWater || !!sketch.added.length || incomplete;
  const blocked = stale || saving || drawing;
  const saveLabel =
    hasWater || (paintingLake && !changed)
      ? terrainChanged
        ? "Save both"
        : "Save water"
      : sketch.added.length || incomplete || (editingRiver && !terrainChanged)
        ? terrainChanged
          ? "Save both"
          : sketch.added.length + Number(incomplete) > 1
            ? "Save rivers"
            : "Save river"
        : "Save elevation";
  const high = useMemo(() => Math.round(field.reduce((a, b) => Math.max(a, b), 0)), [field]);
  const channel = editingRiver ? sketch.course : channels[river];
  const analysis = useMemo(
    () => (channel ? profileRiver(field, dry, width, height, channel.pts, spanKm) : null),
    [field, dry, width, height, channel, spanKm],
  );
  // Elevation uses raster cells. Water diameters are fractions of the
  // original map height, which may differ slightly from the rounded raster.
  const radiusText = spanKm ? paintDistance((spanKm * brush.radius) / width) : brush.radius + " cells";
  const mapHeightKm = spanKm && spanKm * (surface ? surface.H / surface.W : height / width);
  const waterWidth = paintingLake ? lakeSize / 100 : editingRiver ? sketch.width : null;
  const lift = !!suggested && suggested.some((n, i) => n > field[i]);
  function close() {
    if (lock.current || drawing) return;
    if (!changed || window.confirm("Discard unsaved map changes?")) onClose();
  }
  useEffect(() => {
    if (!changed) return;
    function warn(e: BeforeUnloadEvent) {
      e.preventDefault();
      e.returnValue = "";
    }
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [changed]);
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.defaultPrevented || (e.target as HTMLElement)?.closest?.('[role="dialog"]')) return;
      if (e.key === "Escape") {
        e.preventDefault();
        close();
      } else if (
        !blocked &&
        (e.ctrlKey || e.metaKey) &&
        e.key.toLowerCase() === "z" &&
        !(e.target as HTMLElement)?.closest?.("input,textarea,[contenteditable]")
      ) {
        e.preventDefault();
        changeHistory(e.shiftKey);
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });
  function choose(tool: SculptTool) {
    setTilt(false);
    setPanel("brush");
    setRiver(-1);
    setErr("");
    setBrush((v) => ({
      ...v,
      tool,
      // A crater needs room for both its depressed centre and raised rim.
      radius: tool === "crater" ? Math.max(3, v.radius) : v.radius,
      strength:
        tool === "flatten" || tool === "plateau"
          ? 1
          : v.tool === "flatten" || v.tool === "plateau"
            ? 0.5
            : v.strength,
    }));
  }
  async function save() {
    if (lock.current || blocked || !changed || incomplete) return;
    lock.current = true;
    setSaving(true);
    setErr("");
    try {
      const result = await onSave(
        terrainChanged ? finishSculpt(session, field) : source.model,
        source,
        sketch.added,
        terrainChanged,
        wet.lakes,
      );
      if (result) {
        setSavedField(field);
        onPartial(result.savedTerrain);
        setErr(
          "Elevation saved. " +
            (hasWater ? "Water" : "River") +
            " changes are still pending. " +
            result.message,
        );
        return;
      }
      onClose();
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Could not save terrain.");
    } finally {
      lock.current = false;
      setSaving(false);
    }
  }
  function carve() {
    if (!channel || blocked) return;
    try {
      setErr("");
      commit(carveGorge(field, dry, width, height, channel.pts, brush.radius));
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Check the river direction.");
    }
  }
  const undoType = editingRiver ? "river" : paintingLake ? "water" : "terrain";
  const canUndo = editingRiver ? sketch.canUndo : paintingLake ? wet.past.length : past.length;
  const canRedo = editingRiver ? sketch.canRedo : paintingLake ? wet.future.length : future.length;
  function changeTool(next: Panel) {
    setPanel(next);
    setRiver(-1);
    setErr("");
    setTilt(false);
  }
  return (
    <>
      <div className="atlas-sculpt-actions" role="toolbar" aria-label="Map brushes">
        {(["brush", "river", "lake"] as const).map((id) => (
          <Button
            key={id}
            size="sm"
            className="min-h-10 shrink-0 px-1.5 text-xs sm:px-3"
            disabled={blocked}
            variant={panel === id || (id === "river" && panel === "review") ? "secondary" : "ghost"}
            aria-pressed={panel === id || (id === "river" && panel === "review")}
            onClick={() => changeTool(id)}
          >
            {id === "brush" ? "Sculpt" : id === "lake" ? "Water" : "River"}
          </Button>
        ))}
        <span className="hidden min-w-0 flex-1 truncate px-2 text-xs text-muted-foreground sm:block">
          {name} · {high.toLocaleString()} m high
        </span>
        <Button
          type="button"
          size="sm"
          className="ml-auto h-10 shrink-0 px-2 text-xs"
          disabled={blocked || !changed || incomplete}
          onClick={() => void save()}
        >
          {saving ? "Saving…" : saveLabel}
        </Button>
        <Button
          size="icon"
          variant="ghost"
          aria-label="Close"
          title="Close brushes"
          className="size-10 shrink-0"
          disabled={saving || drawing}
          onClick={close}
        >
          <X />
        </Button>
      </div>
      <div className="atlas-sculpt-surface">
        <SculptCanvas
          surface={surface}
          spanKm={spanKm}
          lakes={lakes}
          land={dry}
          field={field}
          width={width}
          height={height}
          brush={brush}
          onDrawing={setDrawing}
          onCommit={(v) => {
            setErr("");
            commit(v);
          }}
          disabled={saving || stale}
          review={panel === "review"}
          tilt={tilt}
          onTilt={setTilt}
          riverInput={
            paintingLake
              ? { points: [], mode: "lake", diameter: lakeSize / 100, onStroke: paintWater }
              : editingRiver
                ? {
                    points: sketch.points,
                    mode: sketch.mode,
                    diameter: sketch.width,
                    onStroke: sketch.stroke,
                  }
                : undefined
          }
          rivers={editingRiver ? sketch.base : channels}
          selected={river}
          falls={analysis?.falls.map((f) => f.point) ?? []}
        />
      </div>
      <section aria-label="Brush settings" className="atlas-sculpt-controls">
        {incomplete && !editingRiver && !err && !stale && (
          <button
            type="button"
            className="shrink-0 py-1 text-left text-xs underline"
            onClick={newRiver}
            disabled={blocked}
          >
            Finish or clear the river to save
          </button>
        )}
        {(err || stale) && (
          <p
            role="alert"
            className="max-h-20 shrink-0 overflow-y-auto bg-destructive/10 p-2 text-xs text-destructive"
          >
            {stale
              ? "The saved terrain, water or visible coastline has changed. Reopen the sculptor before saving."
              : err}
          </p>
        )}
        <div className="flex shrink-0 items-center gap-1">
          <span className="min-w-0 flex-1 truncate text-xs font-medium">
            {paintingLake
              ? "Paint lakes and ponds"
              : editingRiver
                ? "River brush"
                : panel === "review"
                  ? "River profile"
                  : "Elevation brush"}
            {!tilt && !!mapHeightKm && waterWidth != null && (
              <span className="tabular-nums"> · {paintDistance(mapHeightKm * waterWidth)} wide</span>
            )}
          </span>
          {panel === "brush" && channels.length > 0 && (
            <Button
              className="h-10 px-2 text-xs"
              variant="ghost"
              disabled={blocked}
              onClick={review}
            >
              Review rivers
            </Button>
          )}
          <Button
            size="icon"
            variant="ghost"
            className="size-10"
            aria-label={"Undo " + undoType + " change"}
            disabled={!canUndo || blocked}
            onClick={() => changeHistory(false)}
          >
            <Undo2 />
          </Button>
          <Button
            size="icon"
            variant="ghost"
            className="size-10"
            aria-label={"Redo " + undoType + " change"}
            disabled={!canRedo || blocked}
            onClick={() => changeHistory(true)}
          >
            <Redo2 />
          </Button>
        </div>
        <div
          key={panel}
          className="min-h-0 flex-1 space-y-2 overflow-y-auto overscroll-contain pr-1 pb-2"
        >
          {tilt ? (
            <div className="space-y-2 text-xs">
              <p>3D relief exaggerates height for visibility. Saved metres stay unchanged.</p>
              <Button variant="outline" className="w-full" onClick={() => setTilt(false)}>
                Return to editing
              </Button>
            </div>
          ) : (
            <fieldset className="min-w-0 space-y-2 disabled:opacity-70" disabled={blocked}>
              {panel === "brush" ? (
                <>
                  <div className="flex flex-wrap gap-1" role="group" aria-label="Elevation brushes">
                    {tools.map(([id, label, Icon]) => (
                      <Button
                        type="button"
                        key={id}
                        title={brushHints[id]}
                        aria-pressed={brush.tool === id}
                        variant={brush.tool === id ? "default" : "outline"}
                        className="h-11 min-w-0 grow basis-[18%] flex-col gap-0.5 p-0 text-[11px] md:h-14 md:basis-[30%]"
                        onClick={() => choose(id)}
                      >
                        <Icon className="size-4" />
                        {label}
                      </Button>
                    ))}
                  </div>
                  <div className="grid grid-cols-2 gap-x-4 md:grid-cols-1">
                    <Range
                      label="Radius"
                      min={brush.tool === "crater" ? 3 : 1}
                      max={64}
                      value={brush.radius}
                      onChange={(radius) => setBrush({ ...brush, radius })}
                      display={radiusText}
                    />
                    <Range
                      label="Strength"
                      min={1}
                      max={100}
                      value={Math.round(brush.strength * 100)}
                      onChange={(n) => setBrush({ ...brush, strength: n / 100 })}
                      display={stepLabel(brush)}
                    />
                  </div>
                  {brush.tool === "flatten" && (
                    <label className="flex items-center gap-2 text-xs">
                      Target elevation (m)
                      <input
                        type="number"
                        inputMode="numeric"
                        className="ml-auto h-10 w-24 rounded border bg-background px-2"
                        min={0}
                        max={9000}
                        value={brush.target}
                        onChange={(e) =>
                          setBrush({
                            ...brush,
                            target: Math.min(
                              9000,
                              Math.max(0, Math.round(Number(e.target.value) || 0)),
                            ),
                          })
                        }
                      />
                    </label>
                  )}
                  {suggested && (
                    <Button
                      variant="outline"
                      size="sm"
                      className="min-h-10 w-full"
                      disabled={!lift}
                      onClick={() => commit(field.map((n, i) => Math.max(n, suggested[i])))}
                    >
                      Lift painted terrain
                    </Button>
                  )}
                  <p className="text-xs leading-relaxed text-muted-foreground">
                    {brushHints[brush.tool]} Pinch to zoom. Water stays fixed.
                    {suggested ? " Lift uses your painted mountains, cliffs and volcanoes." : ""}
                  </p>
                </>
              ) : paintingLake ? (
                <>
                  <label className="flex flex-col text-xs">
                    <span className="flex items-center justify-between">
                      Water size<b className="tabular-nums">{lakeSize}%</b>
                    </span>
                    <input
                      aria-label="Water size"
                      aria-valuetext={lakeSize + "% of map height"}
                      type="range"
                      className="h-10 w-full accent-sky-500"
                      min={0.5}
                      max={25}
                      step={0.5}
                      value={lakeSize}
                      onChange={(e) => setLakeSize(Number(e.target.value))}
                    />
                  </label>
                  <p className="flex items-start gap-2 text-xs text-muted-foreground">
                    <Droplets className="size-4 shrink-0 text-sky-500" />
                    Tap for a pond or drag to paint a lake. Overlap strokes to join them.
                  </p>
                </>
              ) : editingRiver ? (
                <>
                  {sketch.controls}
                  {analysis && !!analysis.ascentM && (
                    <p className="text-xs">
                      This course climbs {analysis.ascentM.toLocaleString()} m. You can adjust the
                      terrain or review the course.
                    </p>
                  )}
                  {!!channels.length && (
                    <Button
                      type="button"
                      className="w-full min-h-10"
                      variant="ghost"
                      onClick={review}
                    >
                      Review rivers &amp; carve
                    </Button>
                  )}
                </>
              ) : (
                <>
                  <Button type="button" className="w-full min-h-11" onClick={newRiver}>
                    {sketch.points.length ? "Continue drawing" : "+ River"}
                  </Button>
                  <select
                    className="h-11 w-full rounded border bg-background p-1 text-sm"
                    aria-label="River to review"
                    value={river}
                    onChange={(e) => {
                      setRiver(Number(e.target.value));
                      setErr("");
                    }}
                  >
                    {channels.map((r, i) => (
                      <option key={i} value={i}>
                        {r.name || "River " + (i + 1)}
                      </option>
                    ))}
                  </select>
                  <p className="text-xs">
                    {analysis?.ascentM
                      ? analysis.ascentM.toLocaleString() + " m uphill along this river."
                      : "No uphill stretches detected."}{" "}
                    {analysis?.falls.length
                      ? analysis.falls.length + " possible waterfall sites in gold."
                      : "Waterfalls need a steep local drop on a detailed map."}
                  </p>
                  <Range
                    label="Gorge radius"
                    min={1}
                    max={64}
                    value={brush.radius}
                    onChange={(radius) => setBrush({ ...brush, radius })}
                    display={radiusText}
                  />
                  <Button className="h-11 w-full" variant="outline" onClick={carve}>
                    Carve gorge
                  </Button>
                  <p className="text-xs text-muted-foreground">
                    Cuts downhill along the selected route from its first point. Undo to compare
                    before saving. River positions stay fixed.
                  </p>
                </>
              )}
            </fieldset>
          )}
          <p className="border-t pt-2 text-[11px] text-muted-foreground">
            {incomplete
              ? "Add a second point or clear the river to save. "
              : sketch.added.length
                ? sketch.added.length +
                  " unsaved river" +
                  (sketch.added.length > 1 ? "s" : "") +
                  ". "
                : hasWater
                  ? "Unsaved water. "
                  : terrainChanged
                    ? "Unsaved elevation. "
                    : ""}
            Artwork is redrawn separately.
          </p>
        </div>
      </section>
    </>
  );
}
