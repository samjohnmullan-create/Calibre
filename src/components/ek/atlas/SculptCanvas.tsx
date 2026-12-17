import {
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
  type RefObject,
} from "react";
import { Box, Hand, Maximize, Minus, Plus, Scan } from "lucide-react";
import type { Pt } from "@/lib/ek/geometry";
import { paintGrid } from "@/lib/ek/atlas-paint-scale";
import { placementShade } from "@/lib/ek/placement-relief";
import { sculptStroke, type SculptBrush } from "@/lib/ek/sculpt-brush";
import { sculptRelief } from "@/lib/ek/sculpt-relief";
import { Button } from "@/components/ui/button";
import { MAX_PIXEL_ZOOM, type View, type ViewportApi } from "./MapViewport";
import { PaintGridLines } from "./PaintGridLines";
import { WaterPattern } from "./PaintedWater";
import { startsNewRiver } from "./RiverDrawing";

export type SculptSurface = {
  api: RefObject<ViewportApi | null>;
  view: View | null;
  W: number;
  H: number;
};

type Camera = { scale: number; cx: number; cy: number };
const reset: Camera = { scale: 1, cx: 0.5, cy: 0.5 };
const clamp = (x: number, l = 0, r = 1) => Math.max(l, Math.min(r, x));
type BrushGesture = {
  mode: "terrain";
  stroke: Pt[];
  before: Float32Array;
  brush: SculptBrush;
  pointer: number;
};
type RiverInput = {
  mode: "draw" | "downhill" | "lake";
  points: Pt[];
  /** Brush diameter in fractions of the map height. */
  diameter?: number;
  onStroke: (points: Pt[]) => void;
};
type RiverGesture = { mode: RiverInput["mode"]; stroke: Pt[]; start: Pt; pointer: number };
type Gesture = BrushGesture | RiverGesture;
const tapSlop = 5;
type Props = {
  surface?: SculptSurface;
  spanKm?: number | null;
  land: Uint8Array;
  field: Float32Array;
  width: number;
  height: number;
  brush: SculptBrush;
  disabled: boolean;
  review: boolean;
  riverInput?: RiverInput;
  onCommit: (next: Float32Array) => void;
  onDrawing: (active: boolean) => void;
  rivers: { pts: Pt[]; width?: number }[];
  lakes?: { pts: Pt[] }[];
  selected: number;
  falls: Pt[];
  tilt: boolean;
  onTilt: (v: boolean) => void;
};
const distance = (a: Pt, b: Pt) => Math.hypot(b[0] - a[0], b[1] - a[1]);
function mid(a: Pt, b: Pt): Pt {
  return [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
}

// Keep the same map point under the pointer or the midpoint of a pinch.
function navigateMap(api: ViewportApi | null, ratio: number, from: Pt, to: Pt = from) {
  if (!api) return;
  const v = api.getView();
  const fit = api.fitK();
  const k = ratio === 1 ? v.k : clamp(v.k * ratio, 0.35 * fit, Math.max(fit, MAX_PIXEL_ZOOM));
  api.setView({
    x: to[0] - (from[0] - v.x) * (k / v.k),
    y: to[1] - (from[1] - v.y) * (k / v.k),
    k,
  });
}

export function SculptCanvas({
  surface,
  spanKm,
  land,
  field,
  width,
  height,
  brush,
  disabled,
  review,
  riverInput,
  onCommit,
  onDrawing,
  rivers,
  lakes = [],
  selected,
  falls,
  tilt,
  onTilt,
}: Props) {
  const stage = useRef<HTMLDivElement>(null),
    canvas = useRef<HTMLCanvasElement>(null);
  const [frame, setFrame] = useState({ w: 1, h: 1 });
  const [preview, setPreview] = useState<Float32Array | null>(null);
  const [line, setLine] = useState<Pt[]>([]);
  const [cursor, setCursor] = useState<Pt | null>(null);
  const [moveMode, setPan] = useState(false);
  const [showGrid, setShowGrid] = useState(true);
  const pan = (review && !riverInput) || moveMode;
  useEffect(() => {
    setPan(false);
    setCursor(null);
  }, [riverInput?.mode, review]);
  const [camera, setCamera] = useState<Camera>(reset);
  const pointers = useRef(new Map<number, Pt>()),
    gesture = useRef<Gesture | null>(null),
    raf = useRef<number | null>(null);
  // The read-only 3D projection has its own camera. Switching back to editing
  // leaves the main map at exactly the same location and magnification.
  const map = tilt ? undefined : surface;
  const mapApi = map?.api;
  const current = preview ?? field;
  const relief = useMemo(
    () =>
      mapApi
        ? { width, height, pixels: placementShade(current, land, width, height) }
        : sculptRelief(current, land, width, height, tilt),
    [current, land, width, height, tilt, mapApi],
  );
  const [error, setError] = useState("");
  useEffect(() => {
    const stageNode = stage.current!;
    function resize() {
      const r = stageNode.getBoundingClientRect();
      setFrame({ w: Math.max(1, r.width), h: Math.max(1, r.height) });
    }
    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(stageNode);
    return () => {
      ro.disconnect();
      if (raf.current !== null) cancelAnimationFrame(raf.current);
    };
  }, []);
  useLayoutEffect(() => {
    const c = canvas.current!.getContext("2d");
    if (!c) {
      setError("This device could not open the elevation preview.");
      return;
    }
    const bitmap = c.createImageData(relief.width, relief.height);
    bitmap.data.set(relief.pixels);
    c.putImageData(bitmap, 0, 0);
  }, [relief]);
  useEffect(() => {
    const node = stage.current;
    if (!mapApi || !node) return;
    function wheel(e: WheelEvent) {
      e.preventDefault();
      if (disabled || gesture.current || !node || !mapApi) return;
      setCursor(null);
      const r = node.getBoundingClientRect();
      const dy = e.deltaY * (e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? 100 : 1);
      if (e.ctrlKey || !e.deltaX || Math.abs(dy) > Math.abs(e.deltaX)) {
        navigateMap(mapApi.current, Math.exp(-dy * (e.ctrlKey ? 0.01 : 0.0018)), [
          e.clientX - r.left,
          e.clientY - r.top,
        ]);
      } else {
        navigateMap(mapApi.current, 1, [e.deltaX, dy], [0, 0]);
      }
    }
    node.addEventListener("wheel", wheel, { passive: false });
    return () => node.removeEventListener("wheel", wheel);
  }, [disabled, mapApi]);
  const fit = Math.min(frame.w / relief.width, frame.h / relief.height);
  const w = map?.view ? map.W * map.view.k : relief.width * fit * camera.scale,
    h = map?.view ? map.H * map.view.k : relief.height * fit * camera.scale;
  const left = map?.view?.x ?? frame.w / 2 - camera.cx * w,
    top = map?.view?.y ?? frame.h / 2 - camera.cy * h;
  const ready = !map || !!map.view;
  const grid = ready && !tilt ? paintGrid(spanKm, w) : null;
  function nav(ratio: number, from: Pt = [frame.w / 2, frame.h / 2], to: Pt = from) {
    if (mapApi) return navigateMap(mapApi.current, ratio, from, to);
    setCamera((last) => {
      const scale = clamp(last.scale * ratio, 1, 16);
      function axis(size: number, base: number, p: number, q: number, centre: number) {
        const edge = Math.min(0.5, size / (2 * base * scale));
        return clamp(
          centre + (p - size / 2) / (base * last.scale) - (q - size / 2) / (base * scale),
          edge,
          1 - edge,
        );
      }
      return {
        scale,
        cx: axis(frame.w, relief.width * fit, from[0], to[0], last.cx),
        cy: axis(frame.h, relief.height * fit, from[1], to[1], last.cy),
      };
    });
  }
  function zoom(factor: number) {
    if (mapApi) mapApi.current?.zoomBy(factor);
    else nav(factor);
  }
  function local(e: ReactPointerEvent): Pt {
    const b = stage.current!.getBoundingClientRect();
    return [e.clientX - b.left, e.clientY - b.top];
  }
  function image(pos: Pt): Pt {
    return [(pos[0] - left) / w, (pos[1] - top) / h];
  }
  function inside(p: Pt) {
    return p.every((n) => n >= 0 && n <= 1);
  }
  function index(p: Pt) {
    return (
      Math.min(height - 1, Math.floor(p[1] * height)) * width +
      Math.min(width - 1, Math.floor(p[0] * width))
    );
  }
  function render(g: BrushGesture) {
    return sculptStroke(g.before, land, width, height, g.stroke, g.brush);
  }
  function queue(g: Gesture) {
    if (raf.current !== null) return;
    raf.current = requestAnimationFrame(() => {
      raf.current = null;
      if (gesture.current !== g) return;
      if (g.mode === "terrain") setPreview(render(g));
      else setLine(g.stroke.slice());
    });
  }
  function finish(save: boolean) {
    if (raf.current !== null) {
      cancelAnimationFrame(raf.current);
      raf.current = null;
    }
    const g = gesture.current;
    gesture.current = null;
    if (!g) return;
    onDrawing(false);
    if (g.mode === "terrain") {
      setPreview(null);
      if (save && !disabled && !tilt && !riverInput && !review) onCommit(render(g));
    } else {
      setLine([]);
      if (save && !disabled && !tilt && riverInput?.mode === g.mode) riverInput.onStroke(g.stroke);
    }
  }
  // Ignore small finger movements on taps. A drag can reach the coastline
  // or an edge of the map, even when the finger finishes beyond that edge.
  function extend(g: RiverGesture, point: Pt, final = false) {
    const p: Pt = [clamp(point[0]), clamp(point[1])];
    const last = g.stroke[g.stroke.length - 1];
    const gap = Math.hypot((p[0] - last[0]) * w, (p[1] - last[1]) * h);
    if (gap < (g.stroke.length === 1 ? tapSlop : final ? 0.01 : 3)) return;
    g.stroke.push(p);
    setCursor(p);
    if (!final) queue(g);
  }
  function down(e: ReactPointerEvent<HTMLDivElement>) {
    if (!ready || disabled || error || e.button !== 0) return;
    const pos = local(e),
      p = image(pos);
    e.currentTarget.setPointerCapture(e.pointerId);
    pointers.current.set(e.pointerId, pos);
    if (pointers.current.size > 1) {
      finish(false);
      setCursor(null);
      return;
    }
    if (tilt || pan || !inside(p)) return;
    setCursor(p);
    if (riverInput) {
      gesture.current = { mode: riverInput.mode, pointer: e.pointerId, stroke: [p], start: pos };
      onDrawing(true);
      setLine([p]);
      return;
    }
    if (!land[index(p)]) return;
    const g: BrushGesture = {
      mode: "terrain",
      pointer: e.pointerId,
      before: field,
      brush,
      stroke: [p],
    };
    gesture.current = g;
    onDrawing(true);
    queue(g);
  }
  function move(e: ReactPointerEvent<HTMLDivElement>) {
    const now = local(e),
      p = image(now);
    const prev = pointers.current.get(e.pointerId);
    if (!prev) {
      if (!tilt && !pan && !gesture.current) setCursor(inside(p) ? p : null);
      return;
    }
    pointers.current.set(e.pointerId, now);
    if (pointers.current.size >= 2) {
      const other = [...pointers.current.entries()].find(([id]) => id !== e.pointerId)![1];
      nav(
        distance(now, other) / Math.max(1, distance(prev, other)),
        mid(prev, other),
        mid(now, other),
      );
      return;
    }
    const g = gesture.current;
    if (!g) {
      nav(1, prev, now);
      return;
    }
    if (g.mode === "downhill") {
      if (distance(now, g.start) >= tapSlop) {
        finish(false);
        setCursor(null);
        nav(1, g.start, now);
      }
      return;
    }
    if (g.mode === "draw" || g.mode === "lake") {
      extend(g, p);
      return;
    }
    if (!inside(p)) {
      finish(true);
      setCursor(null);
      return;
    }
    const last = g.stroke[g.stroke.length - 1];
    if (Math.hypot((p[0] - last[0]) * width, (p[1] - last[1]) * height) < 0.25) return;
    g.stroke.push(p);
    setCursor(p);
    queue(g);
  }
  function release(e: ReactPointerEvent<HTMLDivElement>, save: boolean) {
    if (!pointers.current.delete(e.pointerId)) return;
    const g = gesture.current;
    if (g?.pointer === e.pointerId) {
      const pos = local(e),
        p = image(pos);
      if (g.mode === "downhill") {
        finish(save && inside(p) && distance(pos, g.start) < tapSlop);
        return;
      }
      if (save && (g.mode === "draw" || g.mode === "lake")) extend(g, p, true);
      else if (save && inside(p)) {
        g.stroke.push(p);
        setCursor(p);
      }
      finish(save);
    }
  }
  const tool = (
    label: string,
    icon: React.ReactNode,
    fn: () => void,
    pressed?: boolean,
    off = false,
  ) => (
    <Button
      type="button"
      variant={pressed ? "secondary" : "ghost"}
      size="icon"
      aria-label={label}
      title={label}
      aria-pressed={pressed}
      disabled={disabled || !!gesture.current || off}
      className={surface ? "size-9 shrink-0" : "size-10 shrink-0"}
      onClick={fn}
    >
      {icon}
    </Button>
  );
  const k = cursor && inside(cursor) ? index(cursor) : -1;
  // Render in map pixels, even if rounding the terrain grid changed its aspect ratio.
  const W = map?.W ?? width;
  const H = map?.H ?? height;
  const pixel = H / h;
  function coords(points: Pt[]) {
    return points.map(([x, y]) => x * W + "," + y * H).join(" ");
  }
  const diameter = riverInput?.diameter ? riverInput.diameter * H : null;
  const lake = riverInput?.mode === "lake";
  const draft = lake ? [] : (riverInput?.points ?? []);
  const separate =
    riverInput?.mode === "draw" &&
    startsNewRiver(draft, line, riverInput.diameter ?? 0, width, height);
  // Wait until a drag starts before extending a complete course. A distant
  // new stroke should never flash a line back to the previous river.
  let course = draft;
  if (line.length) {
    if (riverInput?.mode === "downhill" || separate) course = line;
    else if (line.length > 1 || draft.length < 2) course = [...draft, ...line];
  }
  const source = course[0],
    mouth = course.length > 1 ? course.at(-1) : null;
  const visibleRivers = separate
    ? [...rivers, { pts: draft, width: riverInput?.diameter }]
    : rivers;
  const waterId = "live-water-" + useId().replace(/[^A-Za-z0-9_-]/g, "");
  const lakePaint = `url(#${waterId}-lake)`;
  const riverPaint = `url(#${waterId}-river)`;
  const waterRadius = diameter ? diameter / 2 : 8 * pixel;
  function reading() {
    if (tilt) return "3D preview";
    if (pan) return "Drag to pan";
    if (k === -1) {
      if (!riverInput) return "Tap or drag";
      return riverInput.mode === "downhill" ? "Tap a source" : "Tap or drag";
    }
    if (!land[k]) return riverInput || surface ? "Water" : "Water · protected";
    return Math.round(current[k]).toLocaleString() + " m";
  }
  return (
    <div
      className={
        surface
          ? "pointer-events-auto absolute inset-0 z-[15]"
          : "relative flex min-h-0 min-w-0 flex-1 flex-col bg-muted/30"
      }
    >
      <div
        className={
          surface
            ? "absolute left-2 top-2 z-10 flex max-w-[calc(100%-1rem)] items-center rounded-lg border bg-background/95 p-0.5 shadow"
            : "flex flex-wrap items-center justify-between border-b bg-background px-1"
        }
      >
        <output
          className="w-28 min-w-0 truncate px-2 text-xs font-medium tabular-nums"
          aria-label="Elevation at brush"
        >
          {reading()}
        </output>
        <div className="ml-auto flex items-center">
          {tool(
            "Pan map",
            <Hand />,
            () => {
              setPan(!pan);
              setCursor(null);
            },
            pan,
            tilt || (review && !riverInput),
          )}
          {tool("Zoom out", <Minus />, () => zoom(1 / 1.6), undefined, !map && camera.scale <= 1)}
          {tool("Fit map", <Maximize />, () => (mapApi ? mapApi.current?.fit() : setCamera(reset)))}
          {tool("Zoom in", <Plus />, () => zoom(1.6), undefined, !map && camera.scale >= 16)}
          <Button
            type="button"
            variant={tilt ? "secondary" : "ghost"}
            size="sm"
            aria-pressed={tilt}
            className={surface ? "h-9 gap-1 px-2" : "h-10 gap-1 px-2"}
            disabled={disabled || !!gesture.current}
            onClick={() => {
              setCursor(null);
              setPan(false);
              setCamera(reset);
              onTilt(!tilt);
            }}
          >
            {tilt ? (
              <>
                <Scan />
                Edit
              </>
            ) : (
              <>
                <Box />
                3D
              </>
            )}
          </Button>
        </div>
      </div>
      <div
        ref={stage}
        role="application"
        aria-label="Terrain sculpting canvas"
        tabIndex={0}
        aria-description={
          lake
            ? "Tap or drag to paint water. Pinch to zoom. Arrow keys move the brush and Space applies it."
            : riverInput
              ? "Pinch to zoom. Arrow keys move the cursor. Press Enter or Space to place a river point."
              : "Drag across land to sculpt. Pinch to zoom. Arrow keys move the brush and Space applies it."
        }
        className={
          (surface ? "absolute inset-0 " : "relative min-h-0 flex-1 ") +
          (map ? "" : "bg-[#101d28] ") +
          "touch-none select-none overflow-hidden focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary " +
          (pan || tilt ? "cursor-grab" : "cursor-crosshair")
        }
        onPointerDown={down}
        onPointerMove={move}
        onPointerUp={(e) => release(e, true)}
        onPointerCancel={(e) => release(e, false)}
        onLostPointerCapture={(e) => release(e, false)}
        onPointerLeave={() => {
          if (!gesture.current) setCursor(null);
        }}
        onKeyDown={(e) => {
          if (
            !ready ||
            disabled ||
            error ||
            tilt ||
            pan ||
            gesture.current ||
            pointers.current.size
          )
            return;
          const point: Pt = cursor ?? image([frame.w / 2, frame.h / 2]);
          if (!inside(point)) return;
          const step = e.shiftKey ? 5 : 1;
          if (e.key === " " || e.key === "Enter") {
            e.preventDefault();
            setCursor(point);
            if (riverInput) {
              if (!e.repeat) riverInput.onStroke([point]);
            } else if (land[index(point)])
              onCommit(sculptStroke(field, land, width, height, [point], brush));
          } else if (["ArrowRight", "ArrowLeft", "ArrowUp", "ArrowDown"].includes(e.key)) {
            e.preventDefault();
            setCursor([
              clamp(
                point[0] +
                  ((e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0) * step) / width,
              ),
              clamp(
                point[1] +
                  ((e.key === "ArrowDown" ? 1 : e.key === "ArrowUp" ? -1 : 0) * step) / height,
              ),
            ]);
          }
        }}
      >
        <div
          hidden={!ready}
          className="pointer-events-none absolute"
          style={{ width: w, height: h, left, top }}
        >
          <canvas
            ref={canvas}
            width={relief.width}
            height={relief.height}
            className="h-full w-full"
          />
          {!tilt && (
            <svg
              className="absolute inset-0 size-full overflow-hidden"
              viewBox={`0 0 ${W} ${H}`}
              preserveAspectRatio="none"
              aria-hidden
            >
              <defs>
                {(lake || !!lakes.length) && <WaterPattern id={waterId} height={H} kind="lake" />}
                {(!!visibleRivers.length || (!!riverInput && !lake)) && (
                  <WaterPattern id={waterId} height={H} kind="river" />
                )}
              </defs>
              {lakes.map((body, i) => (
                <polygon key={i} points={coords(body.pts)} fill={lakePaint} />
              ))}
              {showGrid && grid && <PaintGridLines width={W} height={H} grid={grid} />}
              {visibleRivers.map((r, i) => (
                <polyline
                  key={i}
                  points={coords(r.pts)}
                  fill="none"
                  stroke={riverPaint}
                  strokeWidth={r.width ? r.width * H : selected === i ? 3 : 1.6}
                  vectorEffect={r.width ? undefined : "non-scaling-stroke"}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              ))}
              {visibleRivers[selected] && (
                <polyline
                  points={coords(visibleRivers[selected].pts)}
                  fill="none"
                  stroke="#9ef5ff"
                  strokeWidth={2}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  vectorEffect="non-scaling-stroke"
                />
              )}
              {lake && source && (
                <g data-lake-draft="" opacity={0.85}>
                  {mouth ? (
                    <polyline
                      points={coords(course)}
                      fill="none"
                      stroke={lakePaint}
                      strokeWidth={waterRadius * 2}
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                  ) : (
                    <circle
                      cx={source[0] * W}
                      cy={source[1] * H}
                      r={waterRadius}
                      fill={lakePaint}
                    />
                  )}
                </g>
              )}
              {riverInput && !lake && source && (
                <g data-river-draft="">
                  {mouth && (
                    <polyline
                      points={coords(course)}
                      fill="none"
                      stroke={riverPaint}
                      strokeWidth={diameter ?? 3.5}
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      vectorEffect={diameter ? undefined : "non-scaling-stroke"}
                    />
                  )}
                  <circle
                    cx={source[0] * W}
                    cy={source[1] * H}
                    r={5 * pixel}
                    fill="white"
                    stroke="#113953"
                    strokeWidth={1.75}
                    vectorEffect="non-scaling-stroke"
                  />
                  {mouth && (
                    <circle
                      cx={mouth[0] * W}
                      cy={mouth[1] * H}
                      r={5 * pixel}
                      fill="#75edff"
                      stroke="#113953"
                      strokeWidth={1.75}
                      vectorEffect="non-scaling-stroke"
                    />
                  )}
                </g>
              )}
              {falls.map(([x, y], i) => (
                <circle
                  key={i}
                  cx={x * W}
                  cy={y * H}
                  r={4 * pixel}
                  fill="#ffe496"
                  stroke="#352916"
                  strokeWidth={1.5}
                  vectorEffect="non-scaling-stroke"
                />
              ))}
              {cursor && !pan && riverInput && (
                <circle
                  data-water-cursor=""
                  cx={cursor[0] * W}
                  cy={cursor[1] * H}
                  r={waterRadius}
                  fill="none"
                  stroke="white"
                  strokeWidth={1.5}
                  vectorEffect="non-scaling-stroke"
                />
              )}
              {cursor && !pan && !riverInput && (
                <g transform={`translate(${cursor[0] * W} ${cursor[1] * H})`}>
                  <ellipse
                    rx={(brush.radius * W) / width}
                    ry={(brush.radius * H) / height}
                    fill="white"
                    fillOpacity={0.09}
                    stroke="#12212d"
                    strokeWidth="3"
                    vectorEffect="non-scaling-stroke"
                  />
                  <ellipse
                    rx={(brush.radius * W) / width}
                    ry={(brush.radius * H) / height}
                    fill="none"
                    stroke="white"
                    strokeWidth="1.5"
                    vectorEffect="non-scaling-stroke"
                  />
                  <circle r={1.5 * pixel} fill="white" />
                </g>
              )}
            </svg>
          )}
        </div>
        {error && (
          <p role="alert" className="absolute inset-0 grid place-items-center p-4 text-white">
            {error}
          </p>
        )}
      </div>
      {grid && !error && (
        <Button
          type="button"
          size="sm"
          variant="outline"
          aria-label="Scale grid"
          aria-pressed={showGrid}
          aria-description={`Each square measures ${grid.label} at map scale.`}
          className="absolute bottom-2 left-2 z-10 h-10 gap-1.5 bg-background/95 px-2 text-xs tabular-nums shadow"
          disabled={disabled || !!gesture.current}
          onClick={() => setShowGrid((v) => !v)}
        >
          Grid{showGrid && <span>· {grid.label}</span>}
        </Button>
      )}
    </div>
  );
}
