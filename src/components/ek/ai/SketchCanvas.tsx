import { useEffect, useRef, useState } from "react";
import { Undo2, Trash2, Mountain, Waves, TreePine, Castle, Home, Anchor, MapPin, Triangle, Brush, Eraser } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
export { SKETCH_LEGEND } from "@/lib/ek/sketch-legend";

// Fixed sketch palette: these colours are a legend the renderer reads, not UI theme colours.
export const SKETCH = { sea: "#9cc3de", land: "#d8c79a", river: "#2f6fb0", ridge: "#6b4a2b", forest: "#2f7a3a", hill: "#9a7b4f", town: "#c0392b", castle: "#7d3c98", port: "#1f4e79", poi: "#d35400", peak: "#4a3420" };

type Pt = [number, number];
type Stroke = { tool: "land" | "sea" | "river" | "ridge"; pts: Pt[]; w: number };
type Stamp = { tool: StampKind; p: Pt; s: number };
export type StampKind = "forest" | "peak" | "hill" | "town" | "castle" | "port" | "poi";
type Item = ({ k: "stroke" } & Stroke) | ({ k: "stamp" } & Stamp);

const BRUSHES = [
  { id: "land", label: "Land", icon: Brush },
  { id: "sea", label: "Sea", icon: Eraser },
  { id: "river", label: "River", icon: Waves },
  { id: "ridge", label: "Ridge", icon: Mountain },
] as const;
const STAMPS: { id: StampKind; label: string; icon: typeof TreePine }[] = [
  { id: "forest", label: "Forest", icon: TreePine }, { id: "peak", label: "Peak", icon: Triangle }, { id: "hill", label: "Hills", icon: Mountain },
  { id: "town", label: "Town", icon: Home }, { id: "castle", label: "Castle", icon: Castle }, { id: "port", label: "Port", icon: Anchor }, { id: "poi", label: "Landmark", icon: MapPin },
];
function draw(g: CanvasRenderingContext2D, W: number, H: number, items: Item[]) {
  g.fillStyle = SKETCH.sea; g.fillRect(0, 0, W, H);
  g.lineCap = "round"; g.lineJoin = "round";
  for (const it of items) {
    if (it.k === "stroke") {
      const pts = it.pts.map(([x, y]) => [x * W, y * H] as Pt);
      if (pts.length === 0) continue;
      if (it.tool === "land" || it.tool === "sea") {
        g.strokeStyle = g.fillStyle = it.tool === "land" ? SKETCH.land : SKETCH.sea;
        g.lineWidth = it.w * W;
        g.beginPath(); pts.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y)));
        if (pts.length > 2) { g.closePath(); g.fill(); }
        g.stroke();
      } else if (it.tool === "river") {
        g.strokeStyle = SKETCH.river; g.lineWidth = Math.max(2, W * 0.004);
        g.beginPath(); pts.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y))); g.stroke();
      } else {
        g.strokeStyle = SKETCH.ridge; g.lineWidth = Math.max(2, W * 0.003);
        g.beginPath();
        let flip = 1, acc = 0;
        pts.forEach(([x, y], i) => {
          if (!i) return g.moveTo(x, y);
          const [px, py] = pts[i - 1]; acc += Math.hypot(x - px, y - py);
          if (acc > W * 0.012) { acc = 0; const dx = x - px, dy = y - py, l = Math.hypot(dx, dy) || 1; g.lineTo(x - (dy / l) * W * 0.008 * flip, y + (dx / l) * W * 0.008 * flip); flip = -flip; }
          else g.lineTo(x, y);
        });
        g.stroke();
      }
    } else {
      const x = it.p[0] * W, y = it.p[1] * H, r = it.s * W;
      g.lineWidth = Math.max(1.5, r * 0.15);
      if (it.tool === "forest") { g.fillStyle = SKETCH.forest; for (const [dx, dy] of [[0, 0], [-0.7, 0.4], [0.7, 0.4], [-0.35, -0.5], [0.35, -0.5]]) { g.beginPath(); g.arc(x + dx * r, y + dy * r, r * 0.45, 0, 7); g.fill(); } }
      else if (it.tool === "peak") { g.fillStyle = SKETCH.peak; g.beginPath(); g.moveTo(x, y - r); g.lineTo(x + r * 0.8, y + r * 0.6); g.lineTo(x - r * 0.8, y + r * 0.6); g.closePath(); g.fill(); }
      else if (it.tool === "hill") { g.strokeStyle = SKETCH.hill; for (const dx of [-0.5, 0.5]) { g.beginPath(); g.arc(x + dx * r, y + r * 0.3, r * 0.45, Math.PI, 0); g.stroke(); } }
      else if (it.tool === "town") { g.fillStyle = SKETCH.town; g.fillRect(x - r * 0.5, y - r * 0.2, r, r * 0.7); g.beginPath(); g.moveTo(x - r * 0.65, y - r * 0.2); g.lineTo(x, y - r * 0.75); g.lineTo(x + r * 0.65, y - r * 0.2); g.closePath(); g.fill(); }
      else if (it.tool === "castle") { g.fillStyle = SKETCH.castle; g.fillRect(x - r * 0.6, y - r * 0.3, r * 1.2, r * 0.9); for (const dx of [-0.6, -0.1, 0.4]) g.fillRect(x + dx * r, y - r * 0.6, r * 0.2, r * 0.3); }
      else if (it.tool === "port") { g.strokeStyle = SKETCH.port; g.beginPath(); g.moveTo(x, y - r * 0.7); g.lineTo(x, y + r * 0.6); g.moveTo(x - r * 0.4, y - r * 0.35); g.lineTo(x + r * 0.4, y - r * 0.35); g.moveTo(x - r * 0.6, y + r * 0.1); g.quadraticCurveTo(x, y + r * 1.0, x + r * 0.6, y + r * 0.1); g.stroke(); }
      else { g.fillStyle = SKETCH.poi; g.beginPath(); g.arc(x, y - r * 0.3, r * 0.4, 0, 7); g.fill(); g.beginPath(); g.moveTo(x - r * 0.3, y - r * 0.1); g.lineTo(x, y + r * 0.6); g.lineTo(x + r * 0.3, y - r * 0.1); g.fill(); }
    }
  }
}

export type SketchHandle = { toFile: (w: number, h: number) => Promise<File>; summary: () => string; isEmpty: () => boolean };

/** Rough blockout canvas: paint land/sea, draw rivers and ridges, drop stamps. Spark renders it in a style. */
export function SketchCanvas({ aspect, handle }: { aspect: number; handle: React.MutableRefObject<SketchHandle | null> }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const [items, setItems] = useState<Item[]>([]);
  const [tool, setTool] = useState<Stroke["tool"] | StampKind>("land");
  const [size, setSize] = useState(2);
  const live = useRef<Item | null>(null);

  const redraw = (extra?: Item | null) => {
    const c = ref.current; if (!c) return;
    draw(c.getContext("2d")!, c.width, c.height, extra ? [...items, extra] : items);
  };
  useEffect(() => { redraw(); });

  handle.current = {
    isEmpty: () => items.length === 0,
    summary: () => {
      const n: Record<string, number> = {};
      for (const it of items) if (it.k === "stamp") n[it.tool] = (n[it.tool] ?? 0) + 1;
      const rivers = items.filter((i) => i.k === "stroke" && i.tool === "river").length, ridges = items.filter((i) => i.k === "stroke" && i.tool === "ridge").length;
      return [rivers && `${rivers} river${rivers > 1 ? "s" : ""}`, ridges && `${ridges} mountain ridge${ridges > 1 ? "s" : ""}`, ...Object.entries(n).map(([k, v]) => `${v} ${k} stamp${v > 1 ? "s" : ""}`)].filter(Boolean).join(", ");
    },
    toFile: async (w, h) => {
      const c = document.createElement("canvas"); c.width = w; c.height = h;
      draw(c.getContext("2d")!, w, h, items);
      const blob: Blob = await new Promise((res, rej) => c.toBlob((b) => (b ? res(b) : rej(new Error("Sketch export failed"))), "image/png"));
      return new File([blob], "sketch.png", { type: "image/png" });
    },
  };

  const pos = (e: React.PointerEvent): Pt => { const r = ref.current!.getBoundingClientRect(); return [Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)), Math.min(1, Math.max(0, (e.clientY - r.top) / r.height))]; };
  const brushW = [0.01, 0.025, 0.05, 0.09][size];
  const stampS = [0.012, 0.018, 0.026, 0.036][size];

  function down(e: React.PointerEvent) {
    e.preventDefault(); (e.target as Element).setPointerCapture(e.pointerId);
    const p = pos(e);
    if (STAMPS.some((s) => s.id === tool)) { setItems((l) => [...l, { k: "stamp", tool: tool as StampKind, p, s: stampS }]); return; }
    live.current = { k: "stroke", tool: tool as Stroke["tool"], pts: [p], w: brushW }; redraw(live.current);
  }
  function move(e: React.PointerEvent) {
    const s = live.current; if (!s || s.k !== "stroke") return;
    const p = pos(e), last = s.pts[s.pts.length - 1];
    if (Math.hypot(p[0] - last[0], p[1] - last[1]) > 0.003) { s.pts.push(p); redraw(s); }
  }
  function up() { const s = live.current; live.current = null; if (s) setItems((l) => [...l, s]); }

  const W = 1200, H = Math.round(W / aspect);
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-1">
        {[...BRUSHES, ...STAMPS].map((b) => (
          <Button key={b.id} type="button" size="sm" variant={tool === b.id ? "default" : "outline"} className="h-8 px-2" onClick={() => setTool(b.id)} aria-label={b.label} title={b.label}>
            <b.icon className="h-4 w-4" /><span className="ml-1 hidden text-xs sm:inline">{b.label}</span>
          </Button>
        ))}
      </div>
      <div className="flex items-center gap-2 text-xs text-muted-foreground">
        Size {[0, 1, 2, 3].map((i) => <button key={i} type="button" onClick={() => setSize(i)} aria-label={`Size ${i + 1}`} className={cn("grid h-7 w-7 place-items-center rounded-md border", size === i && "border-primary")}><span className="rounded-full bg-foreground" style={{ width: 4 + i * 4, height: 4 + i * 4 }} /></button>)}
        <span className="flex-1" />
        <Button type="button" size="sm" variant="ghost" disabled={!items.length} onClick={() => setItems((l) => l.slice(0, -1))}><Undo2 className="mr-1 h-4 w-4" />Undo</Button>
        <Button type="button" size="sm" variant="ghost" disabled={!items.length} onClick={() => setItems([])}><Trash2 className="mr-1 h-4 w-4" />Clear</Button>
      </div>
      <canvas ref={ref} width={W} height={H} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up}
        className="w-full touch-none cursor-crosshair rounded-xl border" aria-label="Sketch canvas" />
      <p className="text-xs text-muted-foreground">Paint land, carve sea, trace rivers and ridges, then tap to drop stamps. Spark keeps your coastlines and places where you put them.</p>
    </div>
  );
}
