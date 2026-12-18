import {
  useCallback,
  useMemo,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type PointerEvent as ReactPointer,
  type ReactNode,
} from "react";
import {
  Brush as BrushIcon,
  Check,
  ChevronDown,
  Eraser,
  Grid2X2,
  Hand,
  Lock,
  Maximize,
  Minus,
  MountainSnow,
  Waves,
  Pentagon,
  Plus,
  Redo2,
  Settings2,
  Trash2,
  Undo2,
  VectorSquare,
  X,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { cn } from "@/lib/utils";
import { pointInPolygon, type Pt } from "@/lib/ek/geometry";
import { paintDistance, paintGrid } from "@/lib/ek/atlas-paint-scale";
import { PaintGridLines } from "./PaintGridLines";
import {
  cleanRing,
  naturalise,
  validateLand,
  type Brush,
  type DrawLand,
  type Stroke,
} from "@/lib/ek/atlas-drawing";
import {
  brushCenters,
  brushStamp,
  paintLand,
  type LandBrush,
  type LandStroke,
} from "@/lib/ek/atlas-land-brush";
import {
  DRAW_BRUSH_COLOURS,
  DRAW_LAND_FILL,
  TERRAIN_LABELS as labels,
} from "@/lib/ek/ai/atlas-draw-palette";
import {
  DEFAULT_GROUND,
  terrainInk,
  type TerrainTextures,
  paintTerrainStroke,
  renderTerrain,
  renderedPrefix,
  textureUrl,
  useTerrainTextures,
} from "@/lib/ek/atlas-textures";

type Props = {
  coastOnly?:boolean;
  startPainting?: boolean;
  spanKm?: number | null;
  lands: DrawLand[];
  onChange: (lands: DrawLand[]) => void;
  selected: string | null;
  onSelect: (id: string | null) => void;
  imageUrl: string | null;
  rendered: Record<string, string>;
  lockedIds: ReadonlySet<string>;
  retainedIds?: ReadonlySet<string>;
  restoredWater?: ReactNode;
  disabled: boolean;
  relief?: ReactNode;
  onDraft?: (active: boolean) => void;
  focusMode?: boolean;
};
const tools = [
  ["land", "Land", MountainSnow],
  ["points", "Points", Pentagon],
  ["edit", "Edit", VectorSquare],
  ["paint", "Terrain", BrushIcon],
  ["pan", "Pan", Hand],
] as const;
type Tool = (typeof tools)[number][0];
type Material = Exclude<Brush, "erase">;
const materialGroups: { name: string; items: Material[] }[] = [
  {
    name: "Woodland & grass",
    items: ["grassland", "meadow", "heather", "moss", "forest", "jungle", "taiga", "autumn"],
  },
  {
    name: "Earth & rock",
    items: ["mountain", "cliff", "volcano", "basalt", "earth", "scree", "badlands", "saltflat"],
  },
  {
    name: "Water, ice & wetlands",
    items: ["river", "lake", "marsh", "mangrove", "beach", "peat", "snow", "glacier"],
  },
  { name: "Drylands & tundra", items: ["desert", "redsand", "savanna", "tundra"] },
  { name: "Worked & enchanted", items: ["farmland", "cobblestone", "blight", "crystal"] },
];
const brushTips = ["soft", "crisp", "scatter"] as const;
type BrushTip = (typeof brushTips)[number];

function Swatch({ material, compact = false }: { material: Material; compact?: boolean }) {
  const url = textureUrl(material);
  return (
    <span
      aria-hidden
      className={cn(
        "shrink-0 rounded border border-black/20 bg-cover bg-center",
        compact ? "size-8" : "h-10 w-full sm:h-12",
      )}
      style={{
        backgroundColor: DRAW_BRUSH_COLOURS[material],
        backgroundImage: url ? `url(${url})` : undefined,
      }}
    />
  );
}

const centered = { x: 0.5, y: 0.5, k: 1 };
type View = typeof centered;
type Gesture =
  | { kind: "pan"; at: Pt; view: View }
  | { kind: "pinch"; anchor: Pt; span: number; view: View }
  | { kind: "land"; stroke: LandStroke }
  | { kind: "points"; from: Pt }
  | { kind: "vertex"; land: DrawLand; index: number; ring: Pt[] }
  | { kind: "paint"; land: DrawLand; stroke: Stroke };
type Snapshot = { lands: DrawLand[]; selected: string | null };
type Change = { before: Snapshot; after: Snapshot };
const presets: { id: LandBrush; name: string; description: string }[] = [
  { id: "round", name: "Round", description: "Paint smooth land. Overlap strokes to join them." },
  { id: "coast", name: "Coast", description: "Tap for an island. Drag to grow a coastline." },
  { id: "rugged", name: "Rugged", description: "Paint craggy shores with sharp headlands." },
  {
    id: "water",
    name: "Water",
    description: "Carve bays from the shore or cut a channel through land.",
  },
];

const clamp = (x: number, low = 0, high = 1) => Math.max(low, Math.min(high, x));
const dist = (p: Pt, q: Pt) => Math.hypot(p[0] - q[0], p[1] - q[1]);
const mid = (p: Pt, q: Pt): Pt => [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2];
const limit = (p: Pt): Pt => [clamp(p[0]), clamp(p[1])];
const onMap = (p: Pt) => p.every((n) => n >= 0 && n <= 1);
const path = (pts: Pt[]) => pts.map((p) => p[0] * 2000 + "," + p[1] * 1000).join(" ");

// Blank worlds are 2:1. Both brush diameters are stored as fractions of height.
function brushLabel(spanKm: number | null | undefined, size: number, irregular: boolean) {
  if (!spanKm || spanKm <= 0 || !Number.isFinite(spanKm)) return size + "%";
  return (irregular ? "≈" : "") + paintDistance((spanKm * size) / 200);
}

// Show the bounding size on the flat map. Brush extents are approximate because
// a stroke can be feathered, scattered or clipped at the coast.
function drawingExtent(points: Pt[], spanKm: number, diameter = 0) {
  if (!points.length) return "";
  let left = 1, top = 1, right = 0, bottom = 0;
  for (const [x, y] of points) {
    left = Math.min(left, x);
    right = Math.max(right, x);
    top = Math.min(top, y);
    bottom = Math.max(bottom, y);
  }
  const w = clamp(right + diameter / 4) - clamp(left - diameter / 4);
  const h = clamp(bottom + diameter / 2) - clamp(top - diameter / 2);
  return paintDistance(w * spanKm) + " × " + paintDistance((h * spanKm) / 2);
}

// Handles are picked by screen distance. Use the closest point on the section
// between two handles when inserting a new one, including the closing edge.
function nearest(ring: Pt[], p: Pt, height: number) {
  let vertex = -1,
    edge = -1,
    bestV = 14,
    bestE = 10;
  for (let i = 0; i < ring.length; i++) {
    const a = ring[i],
      b = ring[(i + 1) % ring.length];
    const x = (p[0] - a[0]) * 2,
      y = p[1] - a[1],
      dx = (b[0] - a[0]) * 2,
      dy = b[1] - a[1];
    const d = Math.hypot(x, y) * height;
    if (d < bestV) {
      bestV = d;
      vertex = i;
    }
    const t = clamp((x * dx + y * dy) / (dx * dx + dy * dy || 1));
    const e = Math.hypot(x - t * dx, y - t * dy) * height;
    if (e < bestE) {
      bestE = e;
      edge = i;
    }
  }
  return { vertex, edge };
}

export function DrawCanvas({
  coastOnly,
  startPainting,
  spanKm,
  lands,
  onChange,
  selected,
  onSelect,
  imageUrl,
  rendered,
  lockedIds,
  retainedIds,
  restoredWater,
  disabled,
  relief,
  onDraft,
  focusMode = false,
}: Props) {
  const stage = useRef<HTMLDivElement>(null),
    canvas = useRef<HTMLCanvasElement>(null),
    preview = useRef<HTMLCanvasElement>(null);
  const [size, setSize] = useState({ w: 1, h: 1 }),
    [view, setView] = useState<View>(centered);
  const [tool, setTool] = useState<Tool>(!coastOnly && startPainting && lands.length ? "paint" : "land");
  const [brushOpen, setBrushOpen] = useState(false);
  useEffect(() => { if (focusMode) setBrushOpen(false); }, [focusMode]);
  const [landBrush, setLandBrush] = useState<LandBrush>("coast");
  const [landSize, setLandSize] = useState(14);
  const [material, setMaterial] = useState<Material>("mountain"),
    [brushTip, setBrushTip] = useState<BrushTip>("soft"),
    [softFeather, setSoftFeather] = useState(50),
    [scatterFeather, setScatterFeather] = useState(0),
    [eraseFeather, setEraseFeather] = useState(0),
    [query, setQuery] = useState(""),
    [erasing, setErasing] = useState(false),
    [paletteOpen, setPaletteOpen] = useState(false),
    [width, setWidth] = useState(4);
  const feather = erasing
    ? eraseFeather
    : brushTip === "scatter"
      ? scatterFeather
      : brushTip === "crisp"
        ? 0
        : softFeather;
  function changeFeather(value: number) {
    if (erasing) setEraseFeather(value);
    else if (brushTip === "scatter") setScatterFeather(value);
    else {
      setBrushTip(value ? "soft" : "crisp");
      if (value) setSoftFeather(value);
    }
    setMessage("");
  }
  const brush: Brush = erasing ? "erase" : material;
  const activeTexture = tool === "paint" && !erasing ? material : null;
  const needle = query.trim().toLowerCase();
  const materials = needle
    ? materialGroups
        .map((group) => ({
          ...group,
          items: group.items.filter((id) =>
            [id, labels[id], group.name].some((text) => text.toLowerCase().includes(needle)),
          ),
        }))
        .filter((g) => g.items.length)
    : materialGroups;
  const previewWater = tool === "land" && landBrush === "water";
  const textures = useTerrainTextures(
    useMemo(() => {
      const needed = new Set<Brush>([DEFAULT_GROUND]);
      if (previewWater) needed.add("lake");
      for (const item of lands) for (const stroke of item.strokes) needed.add(stroke.brush);
      if (activeTexture) needed.add(activeTexture);
      return [...needed];
    }, [lands, activeTexture, previewWater]),
  );
  const [grid, setGrid] = useState(true),
    [message, setMessage] = useState("");
  const [polygon, setPolygon] = useState<Pt[]>([]),
    [undone, setUndone] = useState<Pt[]>([]);
  const [vertex, setVertex] = useState<number | null>(null),
    [amount, setAmount] = useState(0);
  const [past, setPast] = useState<Change[]>([]),
    [future, setFuture] = useState<Change[]>([]);
  const [gesture, setGesture] = useState<Gesture | null>(null),
    active = useRef<Gesture | null>(null);
  const pointers = useRef(new Map<number, Pt>());
  const [hover, setHover] = useState<Pt | null>(null);
  const land = lands.find((l) => l.id === selected);
  const isLocked = (id: string) => lockedIds.has(id);
  const retained = (id: string) => !!rendered[id] || !!retainedIds?.has(id);
  const protectedCoast = !!land && isLocked(land.id);
  const shaping =
    gesture?.kind === "vertex" || gesture?.kind === "paint" || gesture?.kind === "land";
  const pending = !!polygon.length || !!amount || shaping;
  const fitted = Math.max(1, Math.min((size.w - 12) / 2, size.h - 12));
  const h = fitted * view.k,
    w = 2 * h,
    left = size.w / 2 - view.x * w,
    top = size.h / 2 - view.y * h;
  const normal = (p: Pt): Pt => [(p[0] - left) / w, (p[1] - top) / h];
  const pixels = (a: Pt, b: Pt) => Math.hypot((a[0] - b[0]) * w, (a[1] - b[1]) * h);
  const draftRing = useMemo(
    () => (land && !protectedCoast && amount ? naturalise(land.ring, amount / 100) : null),
    [land, protectedCoast, amount],
  );
  const status =
    tool === "points"
      ? polygon.length
        ? "Tap the first dot or finish the outline."
        : "Tap around the coast to add points."
      : tool === "land"
        ? presets.find((p) => p.id === landBrush)!.description
        : tool === "paint"
          ? brush === "erase"
            ? "Erase painted terrain. The coast stays fixed."
            : brushTip === "scatter"
              ? "Tap or drag to scatter patches inside the brush."
              : brushTip === "crisp"
                ? "Raise Feather to soften the edge."
                : "Higher Feather blends a wider edge."
          : tool === "pan"
            ? "Drag to pan. Pinch or scroll to zoom."
            : protectedCoast
              ? "Coast protected. You can still paint terrain."
              : "Select land, then drag a dot or tap an edge to add one.";

  function track(next: Gesture | null) {
    active.current = next;
    setGesture(next);
  }
  const cancelGesture = useCallback(() => {
    pointers.current.clear();
    active.current = null;
    setGesture(null);
    setHover(null);
  }, []);
  function resetPending() {
    cancelGesture();
    setPolygon([]);
    setUndone([]);
    setAmount(0);
    setMessage("");
  }
  useEffect(() => {
    onDraft?.(pending);
  }, [pending, onDraft]);
  useEffect(() => {
    setVertex(null);
    setAmount(0);
  }, [selected]);
  useEffect(() => {
    if (disabled) cancelGesture();
  }, [disabled, cancelGesture]);
  useEffect(() => {
    window.addEventListener("blur", cancelGesture);
    return () => window.removeEventListener("blur", cancelGesture);
  }, [cancelGesture]);
  useLayoutEffect(() => {
    const el = stage.current!;
    let initial = true;
    const resize = () => {
      const w = el.clientWidth, h = el.clientHeight;
      setSize({ w, h });
      if (initial && w > 0 && h > 0) {
        initial = false;
        // A 2:1 world fitted to a portrait phone is only a narrow strip.
        // Start with a useful working zoom; Fit world still shows the entire map.
        if (w < 600 && h > w) setView({ ...centered, k: Math.min(2.5, Math.max(1, h * 1.4 / Math.max(1, w - 12))) });
      }
    };
    resize();
    const observer = new ResizeObserver(resize);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  // Keep pan, pinch and pointer samples off the saved terrain canvas.
  useLayoutEffect(() => {
    const ctx = canvas.current?.getContext("2d");
    if (!ctx) return;
    ctx.clearRect(0, 0, 2000, 1000);
    for (const item of lands)
      renderTerrain(ctx, item, textures, imageUrl ? rendered[item.id] : undefined);
  }, [lands, imageUrl, rendered, textures]);
  const painting = gesture?.kind === "paint" ? gesture : null;
  // To preview an eraser above finished art, punch through a temporary copy
  // of the paint overlay. Cancelling reveals the untouched saved canvas.
  const eraseOverArt = useMemo(
    () =>
      !!(
        painting?.stroke.brush === "erase" &&
        imageUrl &&
        rendered[painting.land.id] &&
        renderedPrefix(painting.land, rendered[painting.land.id]) !== null
      ),
    [painting?.stroke.brush, painting?.land, imageUrl, rendered],
  );
  useLayoutEffect(() => {
    if (!painting) return;
    const ctx = preview.current?.getContext("2d");
    if (!ctx) return;
    ctx.clearRect(0, 0, 2000, 1000);
    if (eraseOverArt && canvas.current) {
      ctx.drawImage(canvas.current, 0, 0);
      paintTerrainStroke(ctx, painting.land, painting.stroke, textures, true);
    } else paintTerrainStroke(ctx, painting.land, painting.stroke, textures);
  }, [painting, textures, eraseOverArt, lands]);
  function zoom(anchor: Pt, at: Pt, value: number) {
    const k = clamp(value, 1, 16);
    setView(
      k === 1
        ? centered
        : {
            x: clamp(anchor[0] - (at[0] - size.w / 2) / (fitted * 2 * k)),
            y: clamp(anchor[1] - (at[1] - size.h / 2) / (fitted * k)),
            k,
          },
    );
  }
  function local(e: { clientX: number; clientY: number }): Pt {
    const rect = stage.current!.getBoundingClientRect();
    return [e.clientX - rect.left, e.clientY - rect.top];
  }
  useEffect(() => {
    const el = stage.current!;
    function wheel(e: WheelEvent) {
      e.preventDefault();
      if (disabled || active.current) return;
      const at = local(e);
      zoom(normal(at), at, view.k * Math.exp(-clamp(e.deltaY, -200, 200) * 0.003));
    }
    el.addEventListener("wheel", wheel, { passive: false });
    return () => el.removeEventListener("wheel", wheel);
  });

  // One stroke can join islands or cut a continent in two. Keep the whole
  // change together, sharing untouched objects across the undo stack.
  function canApply(snapshot: Snapshot) {
    return lands.every(
      (l) =>
        (!isLocked(l.id) && !retained(l.id)) ||
        snapshot.lands.some((other) => other.id === l.id && (!isLocked(l.id) || other.ring === l.ring)),
    );
  }
  function apply(snapshot: Snapshot, message = "") {
    if (disabled) return false;
    if (!canApply(snapshot)) {
      setMessage("Keep a part of each rendered continent. You can change its shape or carve bays.");
      return false;
    }
    // Preserve changes to names and links made outside the canvas.
    const next = snapshot.lands.map((l) => {
      const current = lands.find((item) => item.id === l.id);
      return current && current !== l ? { ...l, name: current.name, loreId: current.loreId } : l;
    });
    onChange(next);
    onSelect(snapshot.selected);
    setVertex(null);
    setMessage(message);
    setAmount(0);
    return true;
  }
  function record(after: Snapshot, message = "") {
    if (after.lands === lands) {
      if (after.selected !== selected) onSelect(after.selected);
      return false;
    }
    if (!apply(after, message)) return false;
    setPast((list) => [...list.slice(-49), { before: { lands, selected }, after }]);
    setFuture([]);
    return true;
  }
  function commit(before: DrawLand | null, after: DrawLand | null) {
    if (after) {
      const issue = validateLand(after, lands);
      if (issue) {
        setMessage(issue);
        return false;
      }
    }
    const next = lands.slice();
    next.splice(
      before ? lands.indexOf(before) : lands.length,
      before ? 1 : 0,
      ...(after ? [after] : []),
    );
    return record({ lands: next, selected: after?.id ?? null });
  }
  const previous = past.at(-1),
    next = future.at(-1);
  function history(redo: boolean) {
    if (disabled || shaping) return;
    if (amount) {
      setAmount(0);
      return;
    }
    if (tool === "points" && (polygon.length || undone.length)) {
      if (redo && undone.length) {
        setPolygon([...polygon, undone[undone.length - 1]]);
        setUndone(undone.slice(0, -1));
      }
      if (!redo && polygon.length) {
        setUndone([...undone, polygon[polygon.length - 1]]);
        setPolygon(polygon.slice(0, -1));
      }
      return;
    }
    if (redo && next && apply(next.after)) {
      setPast([...past, { ...next, before: { lands, selected } }]);
      setFuture(future.slice(0, -1));
    }
    if (!redo && previous && apply(previous.before)) {
      setPast(past.slice(0, -1));
      setFuture([...future, { ...previous, after: { lands, selected } }]);
    }
  }
  function finishLand(points: Pt[]) {
    const ring = cleanRing(points);
    if (ring.length < 3) {
      setMessage("Draw a wider shape with at least three corners.");
      return;
    }
    let n = lands.length + 1;
    while (lands.some((l) => l.name === "Continent " + n)) n++;
    const newLand = { id: crypto.randomUUID(), name: "Continent " + n, ring, strokes: [] };
    if (commit(null, newLand)) {
      setPolygon([]);
      setUndone([]);
    }
  }

  function down(e: ReactPointer<HTMLDivElement>) {
    if (disabled || e.button !== 0 || pointers.current.size >= 2) return;
    const at = local(e),
      point = normal(at);
    e.currentTarget.focus({ preventScroll: true });
    e.currentTarget.setPointerCapture(e.pointerId);
    pointers.current.set(e.pointerId, at);
    setMessage("");
    setHover(null);
    if (pointers.current.size === 2) {
      const [a, b] = [...pointers.current.values()];
      track({ kind: "pinch", anchor: normal(mid(a, b)), span: Math.max(1, dist(a, b)), view });
      return;
    }
    if (tool === "pan" || !onMap(point) || e.shiftKey) {
      track({ kind: "pan", at, view });
      return;
    }
    if (tool === "points") {
      track({ kind: "points", from: at });
      return;
    }
    if (tool === "land") {
      track({ kind: "land", stroke: { brush: landBrush, width: landSize / 100, points: [point] } });
      return;
    }
    const hit = lands.find((item) => pointInPolygon(point, item.ring));
    if (tool === "paint") {
      if (!hit) {
        setMessage("Start the brush inside a continent.");
        return;
      }
      onSelect(hit.id);
      track({
        kind: "paint",
        land: hit,
        stroke: {
          brush,
          ...(feather ? { feather } : {}),
          width: width / 100,
          points: [point],
          ...(activeTexture
            ? { texture: true as const, ...(brushTip !== "soft" ? { tip: brushTip } : {}) }
            : {}),
        },
      });
      return;
    }
    if (draftRing) return;
    setVertex(null);
    if (land && !protectedCoast) {
      const match = nearest(land.ring, point, h);
      if (match.vertex !== -1) {
        setVertex(match.vertex);
        track({ kind: "vertex", land, index: match.vertex, ring: land.ring });
        return;
      }
      if (match.edge !== -1) {
        const ring = [...land.ring],
          index = match.edge + 1;
        ring.splice(index, 0, point);
        setVertex(index);
        track({ kind: "vertex", land, index, ring });
        return;
      }
    }
    onSelect(hit?.id ?? null);
    if (!hit) track({ kind: "pan", at, view });
  }
  function move(e: ReactPointer<HTMLDivElement>) {
    if (disabled) return;
    const at = local(e),
      point = normal(at);
    if (e.pointerType !== "touch" && (tool === "land" || tool === "paint"))
      setHover(onMap(point) ? point : null);
    if (!pointers.current.has(e.pointerId)) return;
    pointers.current.set(e.pointerId, at);
    const g = active.current;
    if (!g) return;
    const p = limit(point);
    if (g.kind === "pinch") {
      const [a, b] = [...pointers.current.values()];
      if (a && b) zoom(g.anchor, mid(a, b), (g.view.k * dist(a, b)) / g.span);
    } else if (g.kind === "pan") {
      if (view.k > 1)
        setView({
          ...g.view,
          x: clamp(g.view.x + (g.at[0] - at[0]) / w),
          y: clamp(g.view.y + (g.at[1] - at[1]) / h),
        });
    } else if (g.kind === "vertex") {
      const ring = [...g.ring];
      ring[g.index] = p;
      track({ ...g, ring });
    } else if (g.kind === "land" || g.kind === "paint") {
      const points = g.stroke.points;
      if (pixels(p, points[points.length - 1]) < 2) return;
      const next = [...points, p];
      if (g.kind === "land") track({ ...g, stroke: { ...g.stroke, points: next } });
      else track({ ...g, stroke: { ...g.stroke, points: next } });
    }
  }
  function up(e: ReactPointer<HTMLDivElement>) {
    if (!pointers.current.delete(e.pointerId)) return;
    const g = active.current;
    track(null);
    if (!g || disabled) return;
    if (g.kind === "pinch") {
      const [at] = [...pointers.current.values()];
      if (at) track({ kind: "pan", at, view });
      return;
    }
    const at = local(e),
      p = limit(normal(at));
    if (g.kind === "points" && dist(at, g.from) < 10) {
      if (polygon.length >= 3 && pixels(p, polygon[0]) <= 14) finishLand(polygon);
      else {
        setPolygon([...polygon, p]);
        setUndone([]);
      }
    }
    if (g.kind === "land") {
      try {
        const stroke = { ...g.stroke, points: [...g.stroke.points, p] };
        const edit = paintLand(lands, selected, stroke, isLocked);
        record(edit, edit.message);
      } catch (error) {
        setMessage(
          error instanceof Error && !/segment|ring|queue|sweep/i.test(error.message)
            ? error.message
            : "That stroke was too intricate. Try a shorter one.",
        );
      }
    }
    if (g.kind === "vertex" && g.ring !== g.land.ring) {
      const ring = g.ring.slice();
      ring[g.index] = p;
      if (commit(g.land, { ...g.land, ring })) setVertex(g.index);
    }
    if (g.kind === "paint") {
      const points = g.stroke.points.slice();
      if (pixels(p, points[points.length - 1]) > 1) points.push(p);
      const samples =
        points.length > 1024
          ? Array.from(
              { length: 1024 },
              (_, i) => points[Math.round((i * (points.length - 1)) / 1023)],
            )
          : points;
      commit(g.land, { ...g.land, strokes: [...g.land.strokes, { ...g.stroke, points: samples }] });
    }
  }

  function changeTool(choice: Tool) {
    if (pending || disabled) return;
    resetPending();
    setPaletteOpen(false);
    setVertex(null);
    setTool(choice);
  }
  const editing = tool === "edit" && land;
  const sketch = polygon;
  const paintingLand = gesture?.kind === "land" ? gesture.stroke : null;
  const tip = paintingLand ? paintingLand.points.at(-1) : hover;
  const brushCursor = tool === "land" && tip ? brushStamp(landBrush, tip, landSize / 100) : null;
  const water = landBrush === "water";
  // An uncalibrated canvas can only measure in percentages of map width.
  const calibrated = !!spanKm && spanKm > 0 && Number.isFinite(spanKm);
  const scale = grid ? paintGrid(calibrated ? spanKm : 100, w) : null;
  const sizeLabel = brushLabel(spanKm, landSize, landBrush === "coast" || landBrush === "rugged");
  const widthLabel = brushLabel(spanKm, width, brushTip === "scatter" && !erasing);
  const stroke = paintingLand ?? painting?.stroke ?? (tool === "paint" ? land?.strokes.at(-1) : null);
  const outline = gesture?.kind === "vertex" ? gesture.ring : draftRing ?? land?.ring;
  const extent = scale && calibrated && (
    stroke ? "Stroke ≈ " + drawingExtent(stroke.points, spanKm, stroke.width)
    : sketch.length > 1 ? "Outline " + drawingExtent(sketch, spanKm)
    : outline && tool !== "points" ? "Land " + drawingExtent(outline, spanKm)
    : ""
  );
  const controlsOpen = brushOpen || !!polygon.length || !!amount;
  const pointHistory = tool === "points" && !!(polygon.length || undone.length);
  const canUndo =
    amount > 0 || (pointHistory ? !!polygon.length : previous && canApply(previous.before));
  const canRedo = !amount && (pointHistory ? !!undone.length : next && canApply(next.after));
  const zoomBy = (factor: number) =>
    zoom([view.x, view.y], [size.w / 2, size.h / 2], view.k * factor);

  return (
    <div
      className="atlas-draw-workspace relative flex min-h-0 min-w-0 flex-1 overflow-hidden"
      onKeyDown={(e) => {
        if (disabled) return;
        if (e.key === "Escape" && (pending || active.current)) {
          e.preventDefault();
          e.stopPropagation();
          resetPending();
        }
        if (e.key === "Enter" && e.target === stage.current && polygon.length >= 3)
          finishLand(polygon);
        if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "z") {
          e.preventDefault();
          history(e.shiftKey);
        }
      }}
    >
      <div
        role="group"
        aria-label="Drawing tools"
        className="atlas-draw-toolrail"
      >
        {tools.filter(([id])=>!coastOnly||id!=="paint").map(([id, name, Icon]) => (
          <Button
            key={id}
            type="button"
            title={name}
            aria-label={name}
            aria-pressed={tool === id}
            disabled={disabled || pending || (!lands.length && (id === "paint" || id === "edit"))}
            variant={tool === id ? "secondary" : "ghost"}
            className={cn(
              "atlas-draw-tool h-10 min-w-10 shrink-0 gap-1 px-2 text-xs",
              tool === id && "text-primary ring-1 ring-inset ring-primary/60",
            )}
            onClick={() => changeTool(id)}
          >
            <Icon />
            <span className="atlas-draw-tool-label">{name}</span>
          </Button>
        ))}
        <Button type="button" size="icon" variant={controlsOpen ? "secondary" : "ghost"} className="size-10 shrink-0" aria-label="Brush settings" title="Brush settings" aria-expanded={controlsOpen} aria-controls="atlas-draw-brush-panel" onClick={() => setBrushOpen(!brushOpen)}><Settings2 /></Button>
        {land && <Button type="button" size="icon" variant="ghost" aria-label="Delete continent" title={protectedCoast ? "Resolve political boundaries first" : retained(land.id) ? "Rendered continents can be reshaped, not removed" : "Remove continent"} className="size-10 shrink-0 text-destructive" disabled={disabled || pending || protectedCoast || retained(land.id)} onClick={() => {
          if (window.confirm("Remove " + land.name + " and its terrain from the drawing? Linked lore will stay.")) commit(land, null);
        }}><Trash2 /></Button>}
        <div className="atlas-draw-history flex shrink-0 gap-0.5">
          <Button
            type="button"
            title="Undo"
            aria-label="Undo"
            variant="ghost"
            size="icon"
            className="size-10"
            disabled={disabled || shaping || !canUndo}
            onClick={() => history(false)}
          >
            <Undo2 />
          </Button>
          <Button
            type="button"
            title="Redo"
            aria-label="Redo"
            variant="ghost"
            size="icon"
            className="size-10"
            disabled={disabled || shaping || !canRedo}
            onClick={() => history(true)}
          >
            <Redo2 />
          </Button>
        </div>
      </div>
      <div
        ref={stage}
        role="application"
        aria-label="World drawing canvas"
        tabIndex={0}
        className={cn(
          "atlas-draw-surface relative min-h-0 min-w-0 flex-1 touch-none select-none overflow-hidden bg-canvas focus-visible:ring-1 focus-visible:ring-primary",
          tool === "pan" ? "cursor-grab active:cursor-grabbing" : "cursor-crosshair",
        )}
        onPointerDown={down}
        onPointerMove={move}
        onPointerUp={up}
        onPointerLeave={() => setHover(null)}
        onPointerCancel={cancelGesture}
        onLostPointerCapture={(e) => {
          if (pointers.current.has(e.pointerId)) cancelGesture();
        }}
        onContextMenu={(e) => e.preventDefault()}
      >
        <div
          className="pointer-events-none absolute overflow-hidden shadow-md"
          style={{
            width: w,
            height: h,
            left,
            top,
            background: "linear-gradient(#255675,#32849d,#255675)",
          }}
        >
          {imageUrl && (
            <img src={imageUrl} alt="" draggable={false} className="absolute inset-0 size-full" />
          )}
          {restoredWater}
          <canvas
            ref={canvas}
            hidden={eraseOverArt}
            width={2000}
            height={1000}
            className="absolute inset-0 size-full"
            aria-hidden
          />
          {paintingLand && <LandPreview stroke={paintingLand} textures={textures} />}
          {tool === "paint" && (
            <canvas
              ref={preview}
              width={2000}
              height={1000}
              hidden={!painting}
              className="absolute inset-0 size-full"
              aria-hidden
            />
          )}
          {relief}
          <svg className="absolute inset-0 size-full" viewBox="0 0 2000 1000" aria-hidden>
            {scale && <PaintGridLines width={2000} height={1000} grid={scale} />}
            {lands.map((item) => {
              const focus = item.id === selected;
              const ring = focus
                ? gesture?.kind === "vertex"
                  ? gesture.ring
                  : (draftRing ?? item.ring)
                : item.ring;
              // Thin dense handles at overview zoom without simplifying the stored coast.
              const handles = focus && tool === "edit" && !protectedCoast && !draftRing;
              let last: Pt | undefined;
              return (
                <g key={item.id}>
                  <polygon
                    points={path(ring)}
                    fill={focus && draftRing ? "#f5ce835c" : "none"}
                    stroke={focus ? "#ffe595" : "#332d24"}
                    strokeWidth={focus ? 2 : 1}
                    vectorEffect="non-scaling-stroke"
                  />
                  {handles &&
                    ring.map((p, i) => {
                      if (i !== vertex && last && pixels(p, last) < 14) return null;
                      last = p;
                      return (
                        <circle
                          key={i}
                          cx={p[0] * 2000}
                          cy={p[1] * 1000}
                          r={((i === vertex ? 6 : 3.5) * 1000) / h}
                          fill={i === vertex ? "#ffaf44" : "white"}
                          stroke="#4b3117"
                          strokeWidth={1.3}
                          vectorEffect="non-scaling-stroke"
                        />
                      );
                    })}
                </g>
              );
            })}

            {brushCursor && (
              <polygon
                points={path(brushCursor)}
                fill={water ? "#2b86a757" : "#ffeba34a"}
                stroke="white"
                strokeWidth={1.5}
                vectorEffect="non-scaling-stroke"
              />
            )}
            {!!sketch.length && (
              <g>
                <polygon
                  points={path(sketch)}
                  fill="#fed79c77"
                  stroke="#ffeeae"
                  strokeDasharray="5 4"
                  strokeWidth={2}
                  vectorEffect="non-scaling-stroke"
                />
                {tool === "points" &&
                  sketch.map(([x, y], i) => (
                    <circle
                      key={i}
                      cx={x * 2000}
                      cy={y * 1000}
                      r={((i ? 4 : 7) * 1000) / h}
                      fill={i ? "white" : "#ffd386"}
                      stroke="#3f3227"
                      vectorEffect="non-scaling-stroke"
                    />
                  ))}
              </g>
            )}
            {hover && tool === "paint" && (
              <>
                {feather > 0 && feather < 100 && (brushTip !== "scatter" || erasing) && (
                  <circle
                    cx={hover[0] * 2000}
                    cy={hover[1] * 1000}
                    r={width * 5 * (1 - feather / 100)}
                    fill="none"
                    stroke="white"
                    strokeDasharray="3 3"
                    strokeOpacity={0.8}
                    vectorEffect="non-scaling-stroke"
                  />
                )}
                <circle
                  cx={hover[0] * 2000}
                  cy={hover[1] * 1000}
                  r={width * 5}
                  fill="none"
                  stroke="white"
                  vectorEffect="non-scaling-stroke"
                />
              </>
            )}
          </svg>
        </div>
        {scale && (
          <div className="pointer-events-none absolute bottom-2 left-2 rounded bg-popover/90 px-2 py-1 text-[11px] tabular-nums shadow">
            <p>{calibrated ? "Square " + scale.label + " · equator" : "Square side · " + scale.sideKm + "% of map width"}</p>
            {extent && <p className="font-medium">{extent}</p>}
          </div>
        )}
      </div>
      <div id="atlas-draw-brush-panel" className="atlas-draw-brush-panel" data-open={controlsOpen}>
        <div className="flex items-center justify-between gap-1 px-2">
          <span className="text-xs font-medium">Tool options</span>
          <Button type="button" size="icon" variant="ghost" aria-label="Close brush settings" disabled={!!polygon.length || !!amount} onClick={() => setBrushOpen(false)}><X /></Button>
        </div>
      {tool === "land" && (
        <div
          role="group"
          aria-label="Land brushes"
          className="flex shrink-0 items-center gap-1 overflow-x-auto px-1 pb-1 sm:px-2"
        >
          {presets.map(({ id, name, description }) => (
            <Button
              key={id}
              type="button"
              size="sm"
              aria-pressed={landBrush === id}
              title={description}
              disabled={disabled || shaping}
              variant={landBrush === id ? "secondary" : "ghost"}
              className={cn(
                "h-10 min-w-0 flex-1 gap-1 px-1 text-xs sm:flex-none sm:px-3",
                landBrush === id && "ring-1 ring-inset ring-primary",
              )}
              onClick={() => {
                setLandBrush(id);
                setMessage("");
                setHover(null);
              }}
            >
              {id === "water" ? (
                <Waves className="text-sky-500" />
              ) : (
                <svg aria-hidden="true" viewBox="0 0 100 100" className="!size-5">
                  <polygon
                    points={brushStamp(id, [0.5, 0.5], 0.89)
                      .map(([x, y]) => [(x - 0.5) * 200 + 50, y * 100].join(","))
                      .join(" ")}
                    fill={DRAW_LAND_FILL}
                    stroke="#927343"
                    strokeWidth={4}
                  />
                </svg>
              )}
              {name}
            </Button>
          ))}
        </div>
      )}
      {tool === "paint" && (
        <div
          role="group"
          aria-label="Terrain brushes"
          className="flex shrink-0 items-center gap-1 px-1 pb-1 sm:gap-2 sm:px-2"
        >
          <Popover
            modal
            open={paletteOpen}
            onOpenChange={(open) => {
              setQuery("");
              setPaletteOpen(open);
            }}
          >
            <PopoverTrigger asChild>
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={disabled || shaping}
                aria-label="Choose terrain"
                aria-description={labels[material]}
                className="h-11 min-w-0 flex-1 justify-start gap-1 px-1 text-xs sm:max-w-60 sm:gap-2 sm:pr-2"
              >
                <Swatch material={material} compact />
                <span className="min-w-0 text-left leading-tight">
                  <span className="block text-[10px] text-muted-foreground">Texture</span>
                  <span className="block truncate">{labels[material]}</span>
                </span>
                <ChevronDown className="ml-auto" />
              </Button>
            </PopoverTrigger>
            <PopoverContent
              aria-label="Terrain textures"
              collisionPadding={8}
              onOpenAutoFocus={(event) => {
                // Keep the phone keyboard closed until the search box is tapped.
                const target =
                  (event.currentTarget as HTMLElement)?.querySelector<HTMLButtonElement>(
                    'button[aria-pressed="true"]',
                  ) ??
                  (event.currentTarget as HTMLElement)?.querySelector<HTMLButtonElement>("button");
                if (target) {
                  event.preventDefault();
                  target.focus({ preventScroll: true });
                  target.scrollIntoView?.({ block: "nearest" });
                }
              }}
              className="flex max-h-[min(70vh,var(--radix-popover-content-available-height,70vh))] w-[min(25rem,calc(100vw-1rem))] flex-col gap-2 p-2"
            >
              <input
                type="search"
                aria-label="Search textures"
                placeholder="Search textures"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                className="h-10 w-full shrink-0 rounded-md border bg-background px-3 text-base sm:text-sm"
              />
              <div className="min-h-0 space-y-3 overflow-y-auto overscroll-contain p-1">
                {!materials.length && (
                  <p role="status" className="p-2 text-sm text-muted-foreground">
                    No matching textures.
                  </p>
                )}
                {materials.map(({ name, items }) => (
                  <div key={name} role="group" aria-label={name}>
                    <p className="mb-1 text-xs font-medium text-muted-foreground">{name}</p>
                    <div className="grid grid-cols-3 gap-1 min-[390px]:grid-cols-4">
                      {items.map((key) => (
                        <Button
                          type="button"
                          key={key}
                          variant="ghost"
                          disabled={disabled || shaping}
                          aria-pressed={brush === key}
                          className="h-auto min-w-0 flex-col gap-1 whitespace-normal break-words px-1 py-1 text-[11px] leading-4 aria-pressed:bg-secondary aria-pressed:ring-1 aria-pressed:ring-inset aria-pressed:ring-primary sm:text-xs"
                          onClick={() => {
                            setMaterial(key);
                            setErasing(false);
                            setMessage("");
                            setPaletteOpen(false);
                          }}
                        >
                          <Swatch material={key} />
                          <span className="max-w-full">{labels[key]}</span>
                        </Button>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            </PopoverContent>
          </Popover>
          <label className="relative flex h-11 w-24 shrink-0 flex-col justify-center rounded-md border px-2 text-xs sm:w-32">
            <span className="pointer-events-none absolute top-1.5 text-[10px] leading-tight text-muted-foreground">
              Brush tip
            </span>
            <select
              aria-label="Brush tip"
              value={brushTip}
              disabled={disabled || shaping || erasing}
              className="h-full w-full cursor-pointer bg-transparent pt-3 text-xs font-medium disabled:opacity-50 [&>option]:bg-background"
              onChange={(e) => {
                setBrushTip(e.target.value as BrushTip);
                setMessage("");
              }}
            >
              {brushTips.map((id) => (
                <option key={id} value={id}>
                  {id[0].toUpperCase() + id.slice(1)}
                </option>
              ))}
            </select>
          </label>
          <Button
            type="button"
            variant={erasing ? "secondary" : "ghost"}
            aria-label="Eraser"
            aria-pressed={erasing}
            disabled={disabled || shaping}
            className="h-11 min-w-11 shrink-0 gap-1 px-2 text-xs aria-pressed:ring-1 aria-pressed:ring-inset aria-pressed:ring-primary"
            onClick={() => {
              setErasing(!erasing);
              setMessage("");
            }}
          >
            <Eraser />
            <span className="hidden sm:inline">Eraser</span>
          </Button>
        </div>
      )}
      <div className="flex flex-col gap-1 px-2 py-1">
        {tool === "land" && (
          <label className="flex min-h-10 w-full items-center gap-3 text-xs">
            <span className="shrink-0 font-medium">Brush size</span>
            <input
              type="range"
              className="h-10 min-w-16 flex-1 accent-primary"
              min={1}
              max={36}
              step={1}
              aria-label="Land brush size"
              aria-valuetext={sizeLabel}
              disabled={disabled || shaping}
              value={landSize}
              onChange={(e) => setLandSize(+e.target.value)}
            />
            <span className="shrink-0 text-end tabular-nums">{sizeLabel}</span>
          </label>
        )}
        {(tool === "paint" || tool === "edit" || !!polygon.length) && (
          <div className="flex items-center gap-1 overflow-x-auto">
            {tool === "paint" && (
              <div className="grid w-full max-w-4xl min-w-0 grid-cols-2 gap-4 text-xs sm:gap-6">
                <label className="min-w-0">
                  <span className="flex flex-wrap items-center justify-between gap-x-1 font-medium">
                    {erasing ? "Eraser size" : "Brush width"}
                    <span className="tabular-nums text-muted-foreground">{widthLabel}</span>
                  </span>
                  <input
                    type="range"
                    className="block h-10 w-full min-w-0 accent-primary"
                    min={0.5}
                    max={25}
                    step={0.5}
                    aria-label="Brush width"
                    aria-valuetext={widthLabel}
                    disabled={disabled || shaping}
                    value={width}
                    onChange={(e) => setWidth(+e.target.value)}
                  />
                </label>
                <label className="min-w-0">
                  <span className="flex items-center justify-between font-medium">
                    <span className="flex items-center gap-1.5">
                      <span
                        aria-hidden
                        className="size-4 rounded-full ring-1 ring-foreground/20"
                        style={{
                          background:
                            "radial-gradient(circle closest-side, currentColor " +
                            (100 - feather) +
                            "%, transparent 100%)",
                        }}
                      />
                      Feather
                    </span>
                    <span className="tabular-nums text-muted-foreground">{feather}%</span>
                  </span>
                  <input
                    type="range"
                    className="block h-10 w-full min-w-0 accent-primary"
                    min={0}
                    max={100}
                    step={1}
                    aria-label="Feather"
                    aria-valuetext={feather + "%"}
                    disabled={disabled || shaping}
                    value={feather}
                    onChange={(e) => changeFeather(+e.target.value)}
                  />
                </label>
              </div>
            )}
            {tool === "edit" && (
              <>
                <select
                  aria-label="Selected continent"
                  value={selected ?? ""}
                  disabled={disabled || pending}
                  onChange={(e) => {
                    onSelect(e.target.value || null);
                    setMessage("");
                  }}
                  className="h-10 min-w-24 max-w-40 shrink-0 rounded-md border bg-background px-1 text-xs"
                >
                  <option value="">Select land</option>
                  {lands.map((item) => (
                    <option key={item.id} value={item.id}>
                      {item.name}
                    </option>
                  ))}
                </select>
                {editing && protectedCoast && (
                  <Lock aria-label="Coast locked" className="mx-2 size-4 text-muted-foreground" />
                )}
                {editing && !protectedCoast && (
                  <>
                    {vertex !== null ? (
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        disabled={disabled || shaping || land.ring.length <= 3}
                        onClick={() =>
                          commit(land, { ...land, ring: land.ring.filter((_, i) => i !== vertex) })
                        }
                        className="h-10 text-xs"
                      >
                        Remove point
                      </Button>
                    ) : (
                      <label className="mx-1 flex min-w-32 max-w-md flex-1 items-center gap-2 text-xs">
                        <span>Roughness</span>
                        <input
                          type="range"
                          className="h-10 min-w-14 flex-1 accent-primary"
                          min={0}
                          max={100}
                          disabled={disabled || shaping}
                          aria-label="Coast roughness"
                          value={amount}
                          onChange={(e) => setAmount(+e.target.value)}
                        />
                      </label>
                    )}
                    {draftRing ? (
                      <>
                        <Button
                          type="button"
                          size="icon"
                          aria-label="Apply roughness"
                          className="size-10 shrink-0"
                          disabled={disabled}
                          onClick={() => commit(land, { ...land, ring: draftRing })}
                        >
                          <Check />
                        </Button>
                        <Button
                          type="button"
                          size="icon"
                          aria-label="Cancel roughness"
                          className="size-10 shrink-0"
                          variant="ghost"
                          disabled={disabled}
                          onClick={resetPending}
                        >
                          <X />
                        </Button>
                      </>
                    ) : null}
                  </>
                )}
              </>
            )}
            {!!polygon.length && (
              <>
                <span className="mr-auto text-xs">{polygon.length} points</span>
                <Button
                  type="button"
                  size="sm"
                  className="h-10"
                  disabled={disabled || polygon.length < 3}
                  onClick={() => finishLand(polygon)}
                >
                  Finish outline
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="h-10"
                  disabled={disabled}
                  onClick={resetPending}
                >
                  Cancel
                </Button>
              </>
            )}
          </div>
        )}
      </div>
      </div>
      <div className="atlas-draw-viewbar">
        <div className="flex items-center justify-between gap-1">
          <p
            className={cn(
              "min-w-0 text-xs atlas-draw-status",
              message ? "text-destructive" : "text-muted-foreground",
            )}
            role={message ? "alert" : "status"}
          >
            {message || status}
          </p>
          <div className="atlas-draw-zoom flex shrink-0">
            <Button
              variant="ghost"
              type="button"
              size="icon"
              aria-label="Grid"
              aria-pressed={grid}
              title="Grid"
              className={cn("size-10", grid && "bg-secondary text-primary")}
              onClick={() => setGrid(!grid)}
            >
              <Grid2X2 />
            </Button>
            <Button
              variant="ghost"
              type="button"
              size="icon"
              aria-label="Zoom out"
              className="size-10"
              disabled={view.k <= 1 || shaping}
              onClick={() => zoomBy(0.75)}
            >
              <Minus />
            </Button>
            <Button
              variant="ghost"
              type="button"
              size="sm"
              title="Fit world"
              aria-label="Fit world"
              className="h-10 min-w-12 px-1 text-xs tabular-nums"
              disabled={shaping}
              onClick={() => setView(centered)}
            >
              {view.k === 1 ? <Maximize /> : Math.round(view.k * 100) + "%"}
            </Button>
            <Button
              variant="ghost"
              type="button"
              size="icon"
              aria-label="Zoom in"
              className="size-10"
              disabled={view.k >= 16 || shaping}
              onClick={() => zoomBy(4 / 3)}
            >
              <Plus />
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}

// Stamp only new samples into a temporary overlay. Cancelling or pinching
// discards it without changing saved land. Geometry is merged on release.
function LandPreview({ stroke, textures }: { stroke: LandStroke; textures: TerrainTextures }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const painted = useRef(0);
  const lastTextures = useRef(textures);
  useLayoutEffect(() => {
    const ctx = ref.current?.getContext("2d");
    if (!ctx) return;
    const centers = brushCenters(stroke, false);
    if (lastTextures.current !== textures) {
      ctx.clearRect(0, 0, 2000, 1000);
      lastTextures.current = textures;
      painted.current = 0;
    }
    ctx.fillStyle = terrainInk(ctx, stroke.brush === "water" ? "lake" : DEFAULT_GROUND, textures);
    for (let i = painted.current; i < centers.length; i++) {
      const ring = brushStamp(stroke.brush, centers[i], stroke.width);
      ctx.beginPath();
      for (const [x, y] of ring) ctx.lineTo(x * 2000, y * 1000);
      ctx.closePath();
      ctx.fill();
    }
    painted.current = centers.length;
  }, [stroke, textures]);
  return (
    <canvas
      ref={ref}
      width={2000}
      height={1000}
      aria-hidden
      className="absolute inset-0 size-full"
    />
  );
}
