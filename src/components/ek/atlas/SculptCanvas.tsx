import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
} from "react";
import { Box, Hand, Maximize, Minus, Plus, Scan } from "lucide-react";
import type { Pt } from "@/lib/ek/geometry";
import { sculptStroke, type SculptBrush } from "@/lib/ek/sculpt-brush";
import { sculptRelief } from "@/lib/ek/sculpt-relief";
import { Button } from "@/components/ui/button";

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
type RiverInput = { mode: "draw" | "downhill"; points: Pt[]; onStroke: (points: Pt[]) => void };
type RiverGesture = { mode: RiverInput["mode"]; stroke: Pt[]; start: Pt; pointer: number };
type Gesture = BrushGesture | RiverGesture;
const tapSlop = 5;
type Props = {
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
  rivers: { pts: Pt[] }[];
  selected: number;
  falls: Pt[];
  tilt: boolean;
  onTilt: (v: boolean) => void;
};
const distance = (a: Pt, b: Pt) => Math.hypot(b[0] - a[0], b[1] - a[1]);
function mid(a: Pt, b: Pt): Pt {
  return [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
}

export function SculptCanvas({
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
  const pan = (review && !riverInput) || moveMode;
  useEffect(() => {
    setPan(false);
    setCursor(null);
  }, [riverInput?.mode, review]);
  const [camera, setCamera] = useState<Camera>(reset);
  const pointers = useRef(new Map<number, Pt>()),
    gesture = useRef<Gesture | null>(null),
    raf = useRef<number | null>(null);
  const current = preview ?? field;
  const relief = useMemo(
    () => sculptRelief(current, land, width, height, tilt),
    [current, land, width, height, tilt],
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
  useEffect(() => {
    const c = canvas.current!.getContext("2d");
    if (!c) {
      setError("This device could not open the elevation preview.");
      return;
    }
    const bitmap = c.createImageData(relief.width, relief.height);
    bitmap.data.set(relief.pixels);
    c.putImageData(bitmap, 0, 0);
  }, [relief]);
  const fit = Math.min(frame.w / relief.width, frame.h / relief.height);
  const w = relief.width * fit * camera.scale,
    h = relief.height * fit * camera.scale;
  const left = frame.w / 2 - camera.cx * w,
    top = frame.h / 2 - camera.cy * h;
  function nav(ratio: number, from: Pt = [frame.w / 2, frame.h / 2], to: Pt = from) {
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
    if (disabled || error || e.button !== 0) return;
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
    if (g.mode === "draw") {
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
      if (save && g.mode === "draw") extend(g, p, true);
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
      className="size-10 shrink-0"
      onClick={fn}
    >
      {icon}
    </Button>
  );
  const k = cursor && inside(cursor) ? index(cursor) : -1;
  // A new source replaces a downhill preview. Manual strokes extend it.
  const course =
    riverInput?.mode === "draw"
      ? [...riverInput.points, ...line]
      : line.length
        ? line
        : (riverInput?.points ?? []);
  const source = course[0],
    mouth = course.length > 1 ? course.at(-1) : null;
  function reading() {
    if (tilt) return "3D preview";
    if (pan) return "Drag to pan";
    if (k === -1) {
      if (!riverInput) return "Tap or drag over land";
      return riverInput.mode === "draw" ? "Tap or drag" : "Tap a source";
    }
    if (!land[k]) return riverInput ? "Water" : "Water · protected";
    return Math.round(current[k]).toLocaleString() + " m";
  }
  return (
    <div className="flex min-h-0 min-w-0 flex-1 flex-col bg-muted/30">
      <div className="flex flex-wrap items-center justify-between border-b bg-background px-1">
        <output
          className="min-w-0 pl-2 text-xs font-medium tabular-nums"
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
          {tool("Zoom out", <Minus />, () => nav(1 / 1.6), undefined, camera.scale <= 1)}
          {tool("Fit map", <Maximize />, () => setCamera(reset))}
          {tool("Zoom in", <Plus />, () => nav(1.6), undefined, camera.scale >= 16)}
          <Button
            type="button"
            variant={tilt ? "secondary" : "ghost"}
            size="sm"
            aria-pressed={tilt}
            className="h-10 gap-1 px-2"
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
          riverInput
            ? "Pinch to zoom. Arrow keys move the cursor. Press Enter or Space to place a river point."
            : "Drag across land to sculpt. Pinch to zoom. Arrow keys move the brush and Space applies it."
        }
        className={
          "relative min-h-0 flex-1 touch-none select-none overflow-hidden bg-[#101d28] focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary " +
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
          if (disabled || error || tilt || pan || gesture.current || pointers.current.size) return;
          const point: Pt = cursor ?? [0.5, 0.5];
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
        <div className="pointer-events-none absolute" style={{ width: w, height: h, left, top }}>
          <canvas
            ref={canvas}
            width={relief.width}
            height={relief.height}
            className="h-full w-full"
          />
          {!tilt && (
            <svg
              className="absolute inset-0 size-full overflow-visible"
              viewBox={`0 0 ${width} ${height}`}
              preserveAspectRatio="none"
              aria-hidden
            >
              {rivers.map((r, i) => (
                <polyline
                  key={i}
                  points={r.pts.map(([x, y]) => [x * width, y * height].join(",")).join(" ")}
                  fill="none"
                  stroke={selected === i ? "#9ef5ff" : "#339ce5"}
                  opacity={selected === i ? 1 : 0.8}
                  strokeWidth={selected === i ? 3 : 1.6}
                  vectorEffect="non-scaling-stroke"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              ))}
              {falls.map(([x, y], i) => (
                <circle
                  key={i}
                  cx={x * width}
                  cy={y * height}
                  r={(4 * width) / w}
                  fill="#ffe496"
                  stroke="#352916"
                  strokeWidth={1.5}
                  vectorEffect="non-scaling-stroke"
                />
              ))}
              {riverInput && source && (
                <g data-river-draft="">
                  {mouth && (
                    <polyline
                      points={course.map(([x, y]) => [x * width, y * height].join(",")).join(" ")}
                      fill="none"
                      stroke="#75edff"
                      strokeWidth={3.5}
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      vectorEffect="non-scaling-stroke"
                    />
                  )}
                  <circle
                    cx={source[0] * width}
                    cy={source[1] * height}
                    r={(5 * width) / w}
                    fill="white"
                    stroke="#113953"
                    strokeWidth={1.75}
                    vectorEffect="non-scaling-stroke"
                  />
                  {mouth && (
                    <circle
                      cx={mouth[0] * width}
                      cy={mouth[1] * height}
                      r={(5 * width) / w}
                      fill="#75edff"
                      stroke="#113953"
                      strokeWidth={1.75}
                      vectorEffect="non-scaling-stroke"
                    />
                  )}
                </g>
              )}
              {cursor && !pan && riverInput && (
                <circle
                  cx={cursor[0] * width}
                  cy={cursor[1] * height}
                  r={(8 * width) / w}
                  fill="none"
                  stroke="white"
                  strokeWidth={1.5}
                  vectorEffect="non-scaling-stroke"
                />
              )}
              {cursor && !pan && !riverInput && (
                <g transform={`translate(${cursor[0] * width} ${cursor[1] * height})`}>
                  <circle
                    r={brush.radius}
                    fill="white"
                    fillOpacity={0.09}
                    stroke="#12212d"
                    strokeWidth="3"
                    vectorEffect="non-scaling-stroke"
                  />
                  <circle
                    r={brush.radius}
                    fill="none"
                    stroke="white"
                    strokeWidth="1.5"
                    vectorEffect="non-scaling-stroke"
                  />
                  <circle r={(1.5 * width) / w} fill="white" />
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
    </div>
  );
}
