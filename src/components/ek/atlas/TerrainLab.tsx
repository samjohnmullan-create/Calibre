import { useDetail, type Detail } from "./terrain-detail";
import type { Workspace, Snapshot } from "./terrain-document";
import { TerrainPalette } from "./TerrainPalette";
import { recipe, layers, layerOf, paintSummary } from "./terrain-biomes";
import { shores, type Shore } from "./terrain-shores";
import {
  ruler,
  scaleDefaults,
  brushUnits,
  sampleFrame,
  loreMetres,
  lengthLabel,
  type Frame,
  type TerrainScale,
} from "./terrain-scale";
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { MapViewport, type ViewportApi } from "./MapViewport";
import {
  annotate,
  relationships,
  sculpt,
  unit,
  type Mark,
  type Point,
  type Surface,
  type Subject,
} from "./terrain-lab";
import type { Controls, createScene } from "./terrain-scene";
import "./terrain-lab.css";
import { terrainTexture } from "./terrain-texture";
import {
  Shell,
  Paintbrush,
  Hand,
  MapPin,
  Pentagon,
  Waves,
  Mountain,
  Trees,
  Shovel,
  LandPlot,
  Droplets,
  Undo2,
  Redo2,
  Maximize,
  Minimize,
  BookOpen,
  SlidersHorizontal,
  Play,
  Pause,
  X,
} from "lucide-react";
function Relief({
  drag,
  press,
  pan,
  s,
  art,
  z,
  settings,
}: {
  drag: (p: Point, id: string) => void;
  press: (p: Point) => void;
  pan: (x: number, y: number) => void;
  s: Surface;
  art: HTMLCanvasElement;
  z: Float32Array;
  settings: Controls;
}) {
  const start = useRef<{ x: number; y: number; moved: boolean } | null>(null);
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
                ? fps === -1
                  ? "Distant view"
                  : fps + " FPS"
                : "Measuring…"
              : "Paused"}
        </small>
      </header>
      <div className="tl-frame">
        <ScaleBar
          metres={settings.physical.frame.metres}
          aspect={s.canvas.width / s.canvas.height}
          zoom={settings.zoom}
        />
        <canvas
          ref={ref}
          className="tl-gpu"
          onDragOver={(e) => e.preventDefault()}
          onDrop={(e) => {
            e.preventDefault();
            const p = engine.current?.pick(e.clientX, e.clientY);
            if (p) drag(p, e.dataTransfer.getData("application/x-lab-lore"));
          }}
          onPointerDown={(e) => {
            if (!e.isPrimary) return;
            e.currentTarget.setPointerCapture(e.pointerId);
            start.current = { x: e.clientX, y: e.clientY, moved: false };
          }}
          onPointerMove={(e) => {
            const t = start.current;
            if (!t || !e.isPrimary) return;
            const dx = e.clientX - t.x,
              dy = e.clientY - t.y;
            if (!t.moved && Math.hypot(dx, dy) < 4) return;
            pan(dx, dy / Math.cos((settings.tilt * Math.PI) / 180));
            start.current = { x: e.clientX, y: e.clientY, moved: true };
          }}
          onPointerCancel={() => (start.current = null)}
          onPointerUp={(e) => {
            if (!e.isPrimary) return;
            if (start.current && !start.current.moved) {
              const p = engine.current?.pick(e.clientX, e.clientY);
              if (p) press(p);
            }
            start.current = null;
          }}
        />
        {state && <p role="status">{state}</p>}
      </div>
    </section>
  );
}
function Flat({
  art,
  detail,
}: {
  art: HTMLCanvasElement;
  detail: Detail | null;
}) {
  const node = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    node.current?.replaceChildren(art);
    if (detail) {
      const c = detail.canvas;
      Object.assign(c.style, {
        position: "absolute",
        left: detail.x * 100 + "%",
        top: detail.y * 100 + "%",
        width: detail.w * 100 + "%",
        height: detail.h * 100 + "%",
      });
      node.current?.append(c);
    }
    return () => {
      art.remove();
      detail?.canvas.remove();
    };
  }, [art, detail]);
  return <div ref={node} className="tl-art" />;
}
const tools = {
  Pan: Hand,
  Biome: Paintbrush,
  Pin: MapPin,
  Boundary: Pentagon,
  River: Waves,
  Shore: Shell,
  Land: LandPlot,
  Sea: Droplets,
  Forest: Trees,
  Ridge: Mountain,
  Lower: Shovel,
};
type Tool = keyof typeof tools;
const hints = {
  Biome: "Paint with a texture. Select lore to link the next stroke.",
  Pan: "Drag to explore or tap a pin for lore.",
  Pin: "Select lore, then tap either map to place a pin.",
  Boundary: "Trace a region on the flat map. Release to close it.",
  Shore:
    "Paint across the waterline on the flat map. Automatic restores the base style.",
  River: "Draw from source to mouth on the flat map.",
  Land: "Paint land and a blended shoreline.",
  Sea: "Carve lakes and open ocean.",
  Forest: "Paint forest canopy over land.",
  Ridge: "Raise mountains. Repeat a stroke to build height.",
  Lower: "Sculpt valleys into raised terrain.",
};
const modes = ["2D", "3D", "Compare"] as const;
function Range({
  name,
  value,
  set,
  min = 0,
  max = 100,
  unit = "%",
}: {
  name: string;
  value: number;
  set: (v: number) => void;
  min?: number;
  max?: number;
  unit?: string;
}) {
  return (
    <label>
      {name}{" "}
      <span>
        {value}
        {unit}
      </span>
      <input
        type="range"
        min={min}
        max={max}
        value={value}
        aria-label={name}
        onChange={(e) => set(+e.target.value)}
      />
    </label>
  );
}
function ScaleBar({
  metres,
  aspect,
  zoom,
}: {
  metres: number;
  aspect: number;
  zoom: number;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [fit, setFit] = useState(0);
  useLayoutEffect(() => {
    const node = ref.current?.parentElement;
    if (!node) return;
    const update = () =>
      setFit(0.95 * Math.min(node.clientWidth, node.clientHeight * aspect));
    const observer = new ResizeObserver(update);
    observer.observe(node);
    update();
    return () => observer.disconnect();
  }, [aspect]);
  const bar = fit ? ruler(metres, fit * zoom) : null;
  return (
    <div
      ref={ref}
      className="tl-ruler"
      title="Horizontal distance on the map plane"
    >
      {bar && (
        <>
          <span>{bar.label}</span>
          <i style={{ width: bar.pixels }} />
        </>
      )}
    </div>
  );
}
function ScalePanel({
  base,
  physical,
  apply,
  reset,
}: {
  base: TerrainScale;
  physical: TerrainScale;
  apply: (v: TerrainScale) => void;
  reset: () => void;
}) {
  return (
    <form
      className="tl-calibration"
      onSubmit={(e) => {
        e.preventDefault();
        const data = new FormData(e.currentTarget);
        const metres = Number(data.get("km")) * 1000;
        apply({
          frame:
            metres === base.frame.metres
              ? base.frame
              : { ...base.frame, metres, source: "Lab override" },
          beach: Number(data.get("beach")),
          surf: Number(data.get("surf")),
          canopy: Number(data.get("canopy")),
        });
      }}
    >
      <div className="tl-controls">
        {(
          [
            ["km", "Map width (km)", physical.frame.metres / 1000],
            ["beach", "Beach width (m)", physical.beach],
            ["surf", "Wave width (m)", physical.surf],
            ["canopy", "Canopy width (m)", physical.canopy],
          ] as const
        ).map(([key, label, value]) => (
          <label key={key}>
            {label}
            <input
              type="number"
              required
              step="any"
              min={key === "km" ? 0.001 : 0.01}
              max={key === "km" ? 1000000 : 100000}
              name={key}
              defaultValue={value}
            />
          </label>
        ))}
        <button type="submit">Apply scale</button>
        <button type="reset" onClick={reset}>
          Reset scale
        </button>
      </div>
      <small>
        {base.frame.source} · {lengthLabel(base.frame.metres)} wide. Scale
        changes stay in this lab. Linked lore can supply beach, wave, canopy and
        river widths in metres.
      </small>
    </form>
  );
}
export function TerrainLab({
  workspace,
  frame = sampleFrame,
  mapProperties,
  s,
  entries,
  saved,
  open,
}: {
  s: Surface;
  entries: Subject[];
  saved: Mark[];
  workspace: Workspace;
  frame?: Frame;
  mapProperties?: unknown;
  open?: (id: string) => void;
}) {
  const doc = workspace.initial,
    scene = doc?.scene;
  const [biome, configure] = useState(() => recipe("Rainforest")),
    [hidden, hide] = useState<string[]>(doc?.hidden ?? []),
    [layerMenu, manage] = useState(false);
  const [calibrate, setCalibrate] = useState(false);
  const defaults = useMemo(
    () => scaleDefaults(frame, mapProperties),
    [frame, mapProperties],
  );
  const [override, apply] = useState<TerrainScale | null>(doc?.scale ?? null);
  const [baseShore, setBaseShore] = useState<Shore>(
      doc?.baseShore ?? "Automatic",
    ),
    [shore, setShore] = useState<Shore>("Tropical beach");
  const [foam, setFoam] = useState(scene?.foam ?? 75),
    [speed, setSpeed] = useState(scene?.speed ?? 100);
  const physical = override ?? defaults;
  const span = physical.frame.metres;
  const [mode, show] = useState<(typeof modes)[number]>("2D"),
    [tool, setTool] = useState<Tool>("Pan"),
    [selected, select] = useState(""),
    [query, search] = useState("");
  const [lore, inspect] = useState(() => window.innerWidth > 980),
    [full, expand] = useState(false),
    [panel, toggle] = useState(false);
  const [history, setHistory] = useState<Mark[]>(doc?.history ?? []),
    [redo, setRedo] = useState<Mark[]>(doc?.redo ?? []);
  const stroke = useRef<Point[]>([]),
    [line, setLine] = useState<Point[]>([]),
    [hover, over] = useState<Point | null>(null);
  const [play, setPlay] = useState(
    () => !window.matchMedia("(prefers-reduced-motion: reduce)").matches,
  );
  const [tilt, setTilt] = useState(scene?.tilt ?? 35),
    [sun, setSun] = useState(scene?.sun ?? 135),
    [relief, setRelief] = useState(scene?.relief ?? 90),
    [hour, setHour] = useState(scene?.hour ?? 12),
    [cycle, setCycle] = useState(scene?.cycle ?? false),
    [clouds, setClouds] = useState(scene?.clouds ?? 32),
    [waves, setWaves] = useState(scene?.waves ?? 65);
  const [size, setSize] = useState(64),
    [width, setWidth] = useState<number | null>(null),
    [strength, setStrength] = useState(85),
    [feather, setFeather] = useState(55),
    [satellite, setSatellite] = useState(doc?.satellite ?? true);
  const [view, setView] = useState({ cx: 0.5, cy: 0.5, zoom: 1 }),
    api = useRef<ViewportApi>(null);
  const painted = useMemo(
    () =>
      history
        .filter((m) => !hidden.includes(layerOf(m)))
        .map((m) =>
          m.kind === "River" && m.widthM
            ? {
                ...m,
                size: brushUnits(
                  m.widthM,
                  span,
                  s.canvas.width,
                  s.canvas.height,
                ),
              }
            : m,
        ),
    [history, s, span, hidden],
  );
  const marks = useMemo(
    () => (hidden.includes("Lore") ? painted : saved.concat(painted)),
    [saved, painted, hidden],
  );

  // History is append-only with undo/redo. A pin or boundary leaves the last paint stroke unchanged.
  const lastPaint = useMemo(
    () =>
      history
        .slice()
        .reverse()
        .find((m) => m.kind !== "Pin" && m.kind !== "Boundary"),
    [history],
  );
  const { z, texture } = useMemo(() => {
    const z = sculpt(s, painted);
    return {
      z,
      texture: terrainTexture(s, painted, z, satellite, physical, baseShore),
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [s, lastPaint, satellite, physical, baseShore, hidden]);
  const art = useMemo(
    () => annotate({ ...s, canvas: texture.canvas }, marks, entries, selected),
    [s, texture, marks, entries, selected],
  );
  const detail = useDetail(
    art,
    texture.ids,
    texture.sea,
    painted,
    physical,
    view,
    satellite,
  );
  const snapshot: Snapshot = useMemo(
    () => ({
      history,
      redo,
      hidden,
      scale: physical,
      baseShore,
      satellite,
      scene: { tilt, sun, relief, hour, cycle, clouds, waves, foam, speed },
    }),
    [
      history,
      redo,
      hidden,
      physical,
      baseShore,
      satellite,
      tilt,
      sun,
      relief,
      hour,
      cycle,
      clouds,
      waves,
      foam,
      speed,
    ],
  );
  const [title, name] = useState(workspace.name.slice(0, 60)),
    [message, status] = useState(""),
    [last, record] = useState(() => JSON.stringify([title, snapshot]));
  const stamp = useMemo(
    () => JSON.stringify([title, snapshot]),
    [title, snapshot],
  );
  const changed = last !== stamp;
  useEffect(() => workspace.dirty(changed), [changed, workspace.dirty]);
  async function commit(copy: boolean) {
    const next = copy ? title.trim().slice(0, 53) + " copy" : title.trim();
    if (!next) return;
    status("Saving…");
    try {
      await workspace.save(next, snapshot, copy);
      record(JSON.stringify([next, snapshot]));
      name(next);
      status("Version saved");
    } catch (e) {
      status(
        e instanceof Error && e.message.length < 130
          ? e.message
          : "Could not save this version. Your edits are still open.",
      );
    }
  }
  const coverage = useMemo(
    () => paintSummary(texture.ids, painted, span / s.canvas.width),
    [texture, painted, span, s],
  );
  const settings = useMemo(
    () => ({
      ...view,
      detail,
      physical,
      rivers: painted.some(
        (m) =>
          m.kind === "River" &&
          ((m.widthM ?? 0) * s.canvas.width) / span >= 0.5,
      ),
      play,
      tilt,
      sun,
      relief: relief / 100,
      hour,
      cycle,
      clouds: clouds / 100,
      waves: waves / 100,
      flow: texture.flow,
      shore: texture.shore,
      foam: foam / 100,
      speed: speed / 100,
    }),
    [
      view,
      detail,
      play,
      tilt,
      sun,
      relief,
      hour,
      cycle,
      clouds,
      waves,
      texture,
      foam,
      speed,
      physical,
      painted,
      s,
      span,
    ],
  );
  const subject = entries.find((e) => e.id === selected);
  const riverLore = loreMetres(subject?.properties, "river width");
  const riverWidth = width ?? riverLore ?? 12;
  const canopyM = loreMetres(subject?.properties, "canopy width");
  const hits = entries.filter((e) =>
    (e.name + " " + e.type).toLowerCase().includes(query.toLowerCase()),
  );
  const links = useMemo(
    () => (selected ? relationships(marks, selected) : null),
    [marks, selected],
  );
  const w = art.width,
    h = art.height,
    brush = !["Pan", "Pin", "Boundary"].includes(tool),
    diameter = tool === "River" ? brushUnits(riverWidth, span, w, h) : size,
    px = (diameter * Math.max(w, h)) / 960;
  useEffect(() => {
    if (!full) return;
    const esc = (e: KeyboardEvent) => {
      if (e.key === "Escape") expand(false);
    };
    window.addEventListener("keydown", esc);
    return () => window.removeEventListener("keydown", esc);
  }, [full]);
  function add(mark: Mark) {
    if (hidden.includes(layerOf(mark)))
      hide(hidden.filter((k) => k !== layerOf(mark)));
    if (mark.kind === "Biome") {
      mark.recipe = biome;
      mark.entry = selected || undefined;
    }
    setHistory((prev) => [...prev, mark]);
    setRedo([]);
  }
  function choose(id: string) {
    select(id);
    setWidth(null);
    const hit = marks
      .slice()
      .reverse()
      .find((m) => m.entry === id);
    if (!hit && tool === "Pan") setTool("Pin");
    if (hit?.points.length) api.current?.focus(hit.points[0], 2);
  }
  function pin(p: Point, id: string) {
    if (!entries.some((e) => e.id === id)) {
      inspect(true);
      return;
    }
    select(id);
    setWidth(null);
    add({ kind: "Pin", points: [p], entry: id });
    setTool("Pan");
    inspect(true);
  }
  function tap(p: Point) {
    if (p.some((v) => v < 0 || v > 1)) return;
    if (tool === "Pin") return pin(p, selected);
    if (tool !== "Pan" && tool !== "Boundary" && tool !== "River")
      add({
        kind: tool,
        shore: tool === "Shore" ? shore : undefined,
        points: [p],
        size: diameter,
        strength,
        feather,
        canopyM,
      });
    if (tool === "Pan") {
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
      if (hit?.entry) {
        select(hit.entry);
        setWidth(null);
        inspect(true);
      }
    }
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
    add({
      kind: tool,
      shore: tool === "Shore" ? shore : undefined,
      points,
      size: diameter,
      canopyM,
      widthM: tool === "River" ? riverWidth : undefined,
      strength,
      feather,
      entry:
        tool === "Boundary" || tool === "River"
          ? selected || undefined
          : undefined,
    });
  }
  function changeTool(t: Tool) {
    setTool(t);
    over(null);
    toggle(false);
    if (t === "Shore") show("Compare");
    if (t === "Pin" && !selected) inspect(true);
    if (t !== "Pan" && t !== "Pin" && mode === "3D") show("Compare");
  }
  return (
    <div className={"tl" + (full ? " tl-full" : "")}>
      <div className="tl-save">
        <input
          aria-label="World name"
          maxLength={60}
          value={title}
          onChange={(e) => name(e.target.value)}
        />
        {workspace.editable ? (
          <>
            <button disabled={!title.trim()} onClick={() => commit(false)}>
              Save version
            </button>
            <button disabled={!title.trim()} onClick={() => commit(true)}>
              Duplicate
            </button>
          </>
        ) : (
          <small>Read-only project</small>
        )}
        <button aria-expanded={layerMenu} onClick={() => manage(!layerMenu)}>
          Layers
        </button>
        <small role="status">
          {changed ? "Unsaved edits · " : ""}
          {changed && message === "Version saved" ? "" : message}
        </small>
      </div>
      {layerMenu && (
        <div className="tl-palette">
          <div className="tl-save">
            {layers.map((l) => (
              <button
                key={l}
                aria-pressed={!hidden.includes(l)}
                onClick={() =>
                  hide(
                    hidden.includes(l)
                      ? hidden.filter((k) => k !== l)
                      : [...hidden, l],
                  )
                }
              >
                {l} · {hidden.includes(l) ? "hidden" : "visible"}
              </button>
            ))}
          </div>
          <small>Visible biome coverage · last painted texture per pixel</small>
          <div className="tl-ledger">
            {coverage.map((c) => (
              <small key={c.stroke}>
                {c.mark.recipe?.biome} ·{" "}
                {c.areaM2 >= 1e6
                  ? (c.areaM2 / 1e6).toLocaleString(undefined, {
                      maximumSignificantDigits: 4,
                    }) + " km²"
                  : Math.round(c.areaM2) + " m²"}{" "}
                · {c.mark.recipe?.moisture}% moisture{" "}
                {c.mark.recipe?.protect ? " · protected" : ""}
              </small>
            ))}
          </div>
          <button
            onClick={() => {
              setHistory(
                history.map((m) =>
                  m.recipe?.protect
                    ? { ...m, recipe: { ...m.recipe, protect: false } }
                    : m,
                ),
              );
              setRedo([]);
              hide([...hidden]);
            }}
          >
            Unlock biome paint
          </button>
        </div>
      )}
      <div className="tl-bar">
        <div className="tl-group">
          {modes.map((m) => (
            <button
              key={m}
              aria-pressed={mode === m}
              onClick={() => {
                show(m);
                if (m === "3D" && tool !== "Pin") setTool("Pan");
              }}
            >
              {m}
            </button>
          ))}
        </div>
        <button aria-expanded={lore} onClick={() => inspect(!lore)}>
          <BookOpen /> Lore
        </button>
        <button
          title="Undo"
          aria-label="Undo"
          disabled={!history.length}
          onClick={() => {
            setRedo([...redo, history[history.length - 1]]);
            setHistory(history.slice(0, -1));
          }}
        >
          <Undo2 />
        </button>
        <button
          title="Redo"
          aria-label="Redo"
          disabled={!redo.length}
          onClick={() => {
            setHistory([...history, redo[redo.length - 1]]);
            setRedo(redo.slice(0, -1));
          }}
        >
          <Redo2 />
        </button>
        <span />
        {mode !== "2D" && (
          <button
            aria-label={play ? "Pause motion" : "Play motion"}
            title={play ? "Pause motion" : "Play motion"}
            onClick={() => setPlay(!play)}
          >
            {play ? <Pause /> : <Play />}
          </button>
        )}
        <button aria-expanded={panel} onClick={() => toggle(!panel)}>
          <SlidersHorizontal /> Scene
        </button>
        <button
          title={full ? "Exit full screen" : "Full screen"}
          aria-label={full ? "Exit full screen" : "Full screen"}
          onClick={() => expand(!full)}
        >
          {full ? <Minimize /> : <Maximize />}
        </button>
      </div>
      <div className="tl-scale-row">
        <button
          aria-expanded={calibrate}
          onClick={() => setCalibrate(!calibrate)}
        >
          Scale · {lengthLabel(span)} wide
        </button>
        <small>
          {physical.frame.source} · {lengthLabel(span / s.canvas.width)} per
          texture pixel
        </small>
      </div>
      {calibrate && (
        <ScalePanel
          key={JSON.stringify(physical)}
          base={defaults}
          physical={physical}
          apply={apply}
          reset={() => apply(null)}
        />
      )}
      {panel && (
        <div className="tl-controls">
          <button
            aria-pressed={satellite}
            onClick={() => setSatellite(!satellite)}
          >
            Satellite detail
          </button>
          <label>
            Base shoreline
            <select
              value={baseShore}
              onChange={(e) => setBaseShore(e.target.value as Shore)}
            >
              {shores.map((style) => (
                <option key={style}>{style}</option>
              ))}
            </select>
          </label>
          {mode === "2D" ? (
            <button onClick={() => show("Compare")}>
              Show animated relief
            </button>
          ) : (
            <>
              <Range name="Tilt" value={tilt} set={setTilt} max={70} unit="°" />
              <Range name="Height" value={relief} set={setRelief} max={200} />
              <Range name="Sun" value={sun} set={setSun} max={360} unit="°" />
              <Range name="Clouds" value={clouds} set={setClouds} />
              <Range
                name="Surf speed"
                value={speed}
                set={setSpeed}
                min={10}
                max={200}
              />
              <Range name="Foam" value={foam} set={setFoam} />
              <Range name="Waves" value={waves} set={setWaves} />
              <Range
                name="Time"
                value={hour}
                set={(n) => {
                  setHour(n);
                  setCycle(false);
                }}
                max={23}
                unit=":00"
              />
              <button
                aria-pressed={cycle}
                onClick={() => {
                  setCycle(!cycle);
                  if (!cycle) setPlay(true);
                }}
              >
                Day / night cycle
              </button>
            </>
          )}
        </div>
      )}
      <div className="tl-body">
        {lore && (
          <aside>
            <div className="tl-row">
              <strong>Lore inspector</strong>
              <button aria-label="Collapse lore" onClick={() => inspect(false)}>
                <X />
              </button>
            </div>
            <input
              placeholder="Search name or type"
              aria-label="Search lore"
              value={query}
              onChange={(e) => search(e.target.value)}
            />
            <small>Drag onto either map or select and tap Pin.</small>
            <div className="tl-list">
              {hits.slice(0, 60).map((e) => (
                <button
                  key={e.id}
                  draggable
                  onDragStart={(ev) => {
                    ev.dataTransfer.setData("application/x-lab-lore", e.id);
                    ev.dataTransfer.effectAllowed = "copy";
                  }}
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
                <p>{subject.summary?.slice(0, 180)}</p>
                {links &&
                  (["within", "contains"] as const).map(
                    (key) =>
                      links[key].length > 0 && (
                        <div key={key}>
                          <small>
                            {key === "within" ? "Inside" : "Contains"} ·
                            inferred
                          </small>
                          {links[key].map((id) => (
                            <button key={id} onClick={() => choose(id)}>
                              {entries.find((e) => e.id === id)?.name}
                            </button>
                          ))}
                        </div>
                      ),
                  )}
                {open && (
                  <button onClick={() => open(subject.id)}>Open lore ↗</button>
                )}
                <button
                  onClick={() => {
                    select("");
                    if (tool === "Pin") setTool("Pan");
                  }}
                >
                  Unselect
                </button>
              </div>
            )}
          </aside>
        )}
        <div className="tl-work">
          <div className="tl-hint" role="status">
            {selected && ["River", "Boundary", "Pin"].includes(tool)
              ? subject?.name + " · "
              : ""}
            {hints[tool]}
          </div>
          {tool === "Biome" &&
            history.at(-1)?.kind === "Biome" &&
            !hidden.includes("Biomes") &&
            !coverage.some((c) => c.stroke === painted.length) && (
              <small role="status">
                No matching surface here. Check land or water, brush limits and
                protected areas.
              </small>
            )}
          {tool === "Biome" && (
            <TerrainPalette
              b={biome}
              set={configure}
              texture={texture}
              art={art}
              span={span}
              marks={painted}
              entries={entries}
              subject={subject}
              s={s}
              z={z}
            />
          )}
          {brush && (
            <div className="tl-controls">
              {tool === "Shore" && (
                <label>
                  Shore brush
                  <select
                    value={shore}
                    onChange={(e) => setShore(e.target.value as Shore)}
                  >
                    {shores.map((style) => (
                      <option key={style}>{style}</option>
                    ))}
                  </select>
                </label>
              )}
              {tool === "River" ? (
                <label>
                  River width (m)
                  <input
                    type="number"
                    min=".1"
                    max="100000"
                    step="any"
                    value={width ?? ""}
                    placeholder={String(riverLore ?? 12)}
                    onChange={(e) =>
                      setWidth(
                        e.target.value
                          ? Math.max(
                              0.1,
                              Math.min(100000, Number(e.target.value)),
                            )
                          : null,
                      )
                    }
                  />
                  <small>
                    {lengthLabel(riverWidth)}{" "}
                    {width === null && riverLore ? "from lore" : ""}
                    {px < 1 ? " · below texture resolution" : ""}
                  </small>
                </label>
              ) : (
                <div>
                  <Range
                    name="Size"
                    min={10}
                    max={180}
                    value={size}
                    set={setSize}
                    unit=""
                  />
                  <small>
                    {lengthLabel((px * span) / w)} across
                    {tool === "Forest" && canopyM
                      ? " · " + lengthLabel(canopyM) + " canopy from lore"
                      : ""}
                  </small>
                </div>
              )}
              {tool !== "River" && (
                <>
                  {!(tool === "Shore" && shore === "Automatic") && (
                    <Range
                      name="Strength"
                      min={1}
                      value={strength}
                      set={setStrength}
                    />
                  )}
                  <Range name="Feather" value={feather} set={setFeather} />
                </>
              )}
            </div>
          )}
          <div className="tl-stage">
            <div className="tl-tools" role="toolbar" aria-label="Drawing">
              {(Object.keys(tools) as Tool[]).map((t) => {
                const Icon = tools[t];
                return (
                  <button
                    key={t}
                    aria-pressed={tool === t}
                    onClick={() => changeTool(t)}
                  >
                    <Icon />
                    {t}
                  </button>
                );
              })}
            </div>
            <div
              className={"tl-views " + (mode === "Compare" ? "tl-pair" : "")}
            >
              <section
                className={mode === "3D" ? "tl-hidden" : ""}
                aria-hidden={mode === "3D"}
              >
                <header>
                  Atlas · Flat <small>Draw here</small>
                </header>
                <div
                  className="tl-frame"
                  onDragOver={(e) => e.preventDefault()}
                  onDrop={(e) => {
                    e.preventDefault();
                    const p = api.current?.pointAt(e.clientX, e.clientY);
                    if (p)
                      pin(p, e.dataTransfer.getData("application/x-lab-lore"));
                  }}
                >
                  <ScaleBar metres={span} aspect={w / h} zoom={view.zoom} />
                  <MapViewport
                    ref={api}
                    W={w}
                    H={h}
                    under={<Flat art={art} detail={detail} />}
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
                    onTap={tap}
                    onHover={brush ? over : undefined}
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
                      <>
                        {hover && brush && (
                          <circle
                            cx={hover[0] * w}
                            cy={hover[1] * h}
                            r={px / 2}
                            vectorEffect="non-scaling-stroke"
                            stroke="white"
                            fill="#ffffff22"
                          />
                        )}
                        {line.length > 0 && (
                          <polyline
                            fill="none"
                            strokeLinecap="round"
                            strokeLinejoin="round"
                            stroke={tool === "River" ? "#71dcff" : "#ffe59499"}
                            strokeWidth={brush ? px : 4}
                            points={line
                              .map(([x, y]) => x * w + "," + y * h)
                              .join(" ")}
                          />
                        )}
                      </>
                    }
                  />
                </div>
              </section>
              {mode !== "2D" && (
                <Relief
                  drag={pin}
                  press={(p) => {
                    if (tool === "Pan" || tool === "Pin") tap(p);
                  }}
                  pan={(dx, dy) => {
                    const a = api.current;
                    if (a) {
                      const v = a.getView();
                      a.setView({ ...v, x: v.x + dx, y: v.y + dy });
                    }
                  }}
                  s={s}
                  art={art}
                  z={z}
                  settings={settings}
                />
              )}
            </div>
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
        </div>
      </div>
      <small>
        {s.source} · {history.length} edits ·{" "}
        {detail ? detail.factor + "× local surface detail" : "Base detail"}
      </small>
    </div>
  );
}
