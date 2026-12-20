import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { MapViewport, type ViewportApi } from "./MapViewport";
import {
  annotate,
  sculpt,
  unit,
  type Mark,
  type Point,
  type Surface,
  type Subject,
} from "./terrain-lab";
import type { Controls, createScene } from "./terrain-scene";
import "./terrain-lab.css";
function Relief({
  s,
  art,
  z,
  settings,
}: {
  s: Surface;
  art: HTMLCanvasElement;
  z: Float32Array;
  settings: Controls;
}) {
  const ref = useRef<HTMLCanvasElement>(null),
    engine = useRef<ReturnType<typeof createScene> | null>(null);
  const [state, setState] = useState("Starting Three.js…"),
    [fps, setFps] = useState(0);
  useEffect(() => {
    let stopped = false;
    const fail = () => {
      if (!stopped) {
        engine.current?.dispose();
        engine.current = null;
        setState("3D unavailable. Use the flat map or enable WebGL 2.");
      }
    };
    import("./terrain-scene")
      .then(({ createScene }) => {
        if (stopped || !ref.current) return;
        engine.current = createScene(ref.current, s, setFps, fail);
        setState("");
      })
      .catch(fail);
    return () => {
      stopped = true;
      engine.current?.dispose();
      engine.current = null;
    };
  }, [s]);
  useEffect(() => {
    engine.current?.update(art, z, settings);
  }, [state, art, z, settings]);
  return (
    <section>
      <header>
        Three.js · Relief{" "}
        <small>
          {state
            ? ""
            : settings.play
              ? fps
                ? fps + " FPS"
                : "Measuring…"
              : "Paused"}
        </small>
      </header>
      <div className="tl-frame">
        <canvas ref={ref} className="tl-gpu" />
        {state && <p role="status">{state}</p>}
      </div>
    </section>
  );
}
function Flat({ art }: { art: HTMLCanvasElement }) {
  const node = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    node.current?.replaceChildren(art);
    return () => art.remove();
  }, [art]);
  return <div ref={node} className="tl-art" />;
}
const tools = ["Pan", "Pin", "Boundary", "River", "Ridge"] as const;
const hints = {
  Pan: "Drag to move. Tap a pin to inspect its lore.",
  Pin: "Choose a lore entry, then tap the flat map.",
  Boundary: "Draw around a place. Release to close the boundary.",
  River: "Drag to trace a river on the flat map.",
  Ridge: "Drag to raise a ridge. Tilt the relief view to see its height.",
};
export function TerrainLab({
  s,
  entries,
  saved,
  open,
}: {
  s: Surface;
  entries: Subject[];
  saved: Mark[];
  open?: (id: string) => void;
}) {
  const [tool, setTool] = useState<(typeof tools)[number]>("Pan"),
    [selected, select] = useState(""),
    [query, search] = useState("");
  const [history, setHistory] = useState<Mark[]>([]),
    [redo, setRedo] = useState<Mark[]>([]);
  const stroke = useRef<Point[]>([]),
    [line, setLine] = useState<Point[]>([]);
  const [play, setPlay] = useState(
    () => !window.matchMedia("(prefers-reduced-motion: reduce)").matches,
  );
  const [tilt, setTilt] = useState(38),
    [sun, setSun] = useState(135),
    [relief, setRelief] = useState(1);
  const [view, setView] = useState({ cx: 0.5, cy: 0.5, zoom: 1 }),
    api = useRef<ViewportApi>(null);
  const marks = useMemo(() => saved.concat(history), [saved, history]);
  const art = useMemo(
    () => annotate(s, marks, entries, selected),
    [s, marks, entries, selected],
  );
  const z = useMemo(() => sculpt(s, history), [s, history]);
  const subject = entries.find((e) => e.id === selected);
  const hits = entries.filter((e) =>
    (e.name + " " + e.type).toLowerCase().includes(query.toLowerCase()),
  );
  const w = art.width,
    h = art.height;
  function add(mark: Mark) {
    setHistory((prev) => [...prev, mark]);
    setRedo([]);
  }
  function choose(id: string) {
    select(id);
    const hit = marks
      .slice()
      .reverse()
      .find((m) => m.entry === id);
    if (!hit && tool === "Pan") setTool("Pin");
    if (hit?.points.length) api.current?.focus(hit.points[0], 2);
  }
  function finish(p: Point) {
    const points = [...stroke.current, p];
    stroke.current = [];
    setLine([]);
    if (
      tool === "Pin" ||
      tool === "Pan" ||
      points.length < (tool === "Boundary" ? 3 : 2)
    )
      return;
    add({ kind: tool, points, entry: selected || undefined });
  }
  return (
    <div className="tl">
      <div className="tl-bar">
        {tools.map((t) => (
          <button key={t} aria-pressed={tool === t} onClick={() => setTool(t)}>
            {t}
          </button>
        ))}
        <span />
        <button
          disabled={!history.length}
          onClick={() => {
            setRedo([...redo, history[history.length - 1]]);
            setHistory(history.slice(0, -1));
          }}
        >
          Undo
        </button>
        <button
          disabled={!redo.length}
          onClick={() => {
            setHistory([...history, redo[redo.length - 1]]);
            setRedo(redo.slice(0, -1));
          }}
        >
          Redo
        </button>
        <button onClick={() => setPlay(!play)}>
          {play ? "Pause motion" : "Play motion"}
        </button>
      </div>
      <div className="tl-body">
        <aside>
          <strong>Linked lore</strong>
          <input
            placeholder="Find a name or type"
            aria-label="Search lore"
            value={query}
            onChange={(e) => search(e.target.value)}
          />
          <div className="tl-list">
            {hits.slice(0, 60).map((e) => (
              <button
                key={e.id}
                aria-pressed={selected === e.id}
                onClick={() => choose(e.id)}
              >
                <b>{e.name}</b>
                <small>
                  {e.type} · {marks.filter((m) => m.entry === e.id).length}{" "}
                  linked
                </small>
              </button>
            ))}
            {!hits.length && <small>No matching lore</small>}
            {hits.length > 60 && <small>Showing 60 · refine search</small>}
          </div>
          {subject && (
            <div className="tl-detail">
              <strong>{subject.name}</strong>
              <p>{subject.summary?.slice(0, 240)}</p>
              {open && (
                <button onClick={() => open(subject.id)}>Open lore ↗</button>
              )}
              <button onClick={() => select("")}>Unselect</button>
            </div>
          )}
        </aside>
        <main>
          <div className="tl-hint" role="status">
            {subject ? subject.name + " · " : ""}
            {hints[tool]}
          </div>
          <div className="tl-views">
            <section>
              <header>
                Atlas · Flat <small>Draw here</small>
              </header>
              <div className="tl-frame">
                <MapViewport
                  ref={api}
                  W={w}
                  H={h}
                  under={<Flat art={art} />}
                  cursor={tool === "Pan" ? "grab" : "crosshair"}
                  singleTapMode
                  onViewChange={(v) => {
                    const a = api.current;
                    if (!a) return;
                    const size = a.size();
                    setView({
                      cx: (size.w / 2 - v.x) / v.k / w,
                      cy: (size.h / 2 - v.y) / v.k / h,
                      zoom: v.k / a.fitK(),
                    });
                  }}
                  onTap={(p) => {
                    if (p.some((v) => v < 0 || v > 1)) return;
                    if (tool === "Pin" && selected)
                      add({ kind: "Pin", points: [p], entry: selected });
                    else if (tool === "Pan") {
                      const hit = marks
                        .slice()
                        .reverse()
                        .find(
                          (m) =>
                            m.entry &&
                            m.points.length &&
                            Math.hypot(
                              (m.points[0][0] - p[0]) * w,
                              (m.points[0][1] - p[1]) * h,
                            ) *
                              (api.current?.getView().k ?? 1) <
                              22,
                        );
                      if (hit?.entry) select(hit.entry);
                    }
                  }}
                  onObjectStart={(p) => {
                    if (
                      tool === "Pan" ||
                      tool === "Pin" ||
                      p.some((v) => v < 0 || v > 1)
                    )
                      return false;
                    stroke.current = [p];
                    return true;
                  }}
                  onObjectMove={(p) => {
                    if (stroke.current.length < 1500) {
                      stroke.current.push([unit(p[0]), unit(p[1])]);
                      setLine([...stroke.current]);
                    }
                  }}
                  onObjectEnd={(p) => finish([unit(p[0]), unit(p[1])])}
                  onObjectCancel={() => {
                    stroke.current = [];
                    setLine([]);
                  }}
                  overlay={
                    line.length > 0 ? (
                      <polyline
                        fill="none"
                        vectorEffect="non-scaling-stroke"
                        stroke="#ffe594"
                        strokeWidth={3}
                        points={line
                          .map(([x, y]) => x * w + "," + y * h)
                          .join(" ")}
                      />
                    ) : null
                  }
                />
                <div className="tl-zoom">
                  <button
                    aria-label="Zoom out"
                    onClick={() => api.current?.zoomBy(0.75)}
                  >
                    −
                  </button>
                  <button onClick={() => api.current?.fit()}>Fit</button>
                  <button
                    aria-label="Zoom in"
                    onClick={() => api.current?.zoomBy(1.33)}
                  >
                    +
                  </button>
                </div>
              </div>
            </section>
            <Relief
              s={s}
              art={art}
              z={z}
              settings={{ ...view, play, tilt, sun, relief }}
            />
          </div>
          <div className="tl-controls">
            {(
              [
                ["Tilt", tilt, setTilt, 70],
                ["Sun", sun, setSun, 360],
                [
                  "Height",
                  relief * 100,
                  (n: number) => setRelief(n / 100),
                  200,
                ],
              ] as const
            ).map(([label, value, set, max]) => (
              <label key={label}>
                {label} · {Math.round(value)}
                {label === "Height" ? "%" : "°"}
                <input
                  type="range"
                  min={0}
                  max={max}
                  value={value}
                  onChange={(e) => set(+e.target.value)}
                />
              </label>
            ))}
          </div>
          <small>
            {s.source} · {history.length} trial edits · Changes clear when you
            switch maps or leave.
          </small>
        </main>
      </div>
    </div>
  );
}
