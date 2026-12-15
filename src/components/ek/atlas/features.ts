import { useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { qk, type Feature } from "@/lib/ek/api";
import { pointInPolygon, bbox, type Pt } from "@/lib/ek/geometry";
import { markerScale } from '@/lib/ek/marker-editing';
import { stampInfo, stampSize } from "@/lib/ek/atlas-stamps";

export type Op =
  | { t: "create"; f: Feature }
  | { t: "delete"; f: Feature }
  | { t: "update"; id: string; before: Partial<Feature>; after: Partial<Feature> };

const toRow = (f: Partial<Feature>) => ({ ...f, geometry: f.geometry as never, style: f.style as never });

/** Feature persistence with optimistic cache updates and an undo/redo history. */
export function useFeatureStore(mapId: string) {
  const qc = useQueryClient();
  const key = qk.features(mapId);
  const set = (fn: (l: Feature[]) => Feature[]) => qc.setQueryData<Feature[]>(key, (old) => fn(old ?? []));
  const touchLinks = () => qc.invalidateQueries({ predicate: (q) => ["entryFeatures","childFeatures","enclosingAreas","ingredient-placements","atlas-shared-context"].includes(String(q.queryKey[0])) });

  async function apply(op: Op) {
    await qc.cancelQueries({ queryKey: key });
    const rollback = () => {
      if (op.t === "create") set((l) => l.filter((x) => x.id !== op.f.id));
      else if (op.t === "delete") set((l) => [...l.filter((x) => x.id !== op.f.id), op.f]);
      else set((l) => l.map((x) => x.id === op.id ? { ...x, ...op.before } : x));
    };
    try {
    if (op.t === "create") {
      set((l) => [...l.filter((x) => x.id !== op.f.id), op.f]);
      const { error } = await supabase.from("map_features").insert(toRow(op.f) as never).select('id').single();
      if (error) throw error;
    } else if (op.t === "delete") {
      set((l) => l.filter((x) => x.id !== op.f.id));
      const { data, error } = await supabase.from("map_features").delete().eq("id", op.f.id).eq('map_id', mapId).select('id');
      if (error) throw error;
      if (!data?.length) throw new Error('Marker no longer exists or editing is not permitted.');
    } else {
      set((l) => l.map((x) => (x.id === op.id ? { ...x, ...op.after } : x)));
      const { error } = await supabase.from("map_features").update(toRow(op.after) as never).eq("id", op.id).eq('map_id', mapId).select('id').single();
      if (error) throw error;
    }
    touchLinks();
    } catch (error) { rollback(); throw error; }
  }
  function invert(op: Op): Op {
    if (op.t === "create") return { t: "delete", f: op.f };
    if (op.t === "delete") return { t: "create", f: op.f };
    return { t: "update", id: op.id, before: op.after, after: op.before };
  }
  return { apply, invert };
}

function pointHitRadius(f: Feature, W: number, H: number, k: number) {
  if (f.kind !== "marker") return 16 / k;
  const scale = markerScale(f);
  // A tiny, zoomed-out stamp still needs a usable touch target.
  return stampInfo(f.style?.icon)
    ? Math.max(16 / k, stampSize(W, H, scale) / 2)
    : Math.max(16, 17 * scale) / k;
}

export function hitTest(features: Feature[], p: Pt, W: number, H: number, k: number): Feature | null {
  const tol = 16 / k; // screen px -> image px
  const px = [p[0] * W, p[1] * H];
  const dist = (a: Pt) => Math.hypot(a[0] * W - px[0], a[1] * H - px[1]);
  const pts = features.filter((f) => f.kind === "marker" || f.kind === "label");
  let best: Feature | null = null, bd = Infinity;
  for (const f of pts) { const d = dist(f.geometry[0]); if (d < pointHitRadius(f, W, H, k) && d < bd) { bd = d; best = f; } }
  if (best) return best;
  for (const f of features.filter((x) => x.kind === "line")) {
    for (let i = 0; i < f.geometry.length - 1; i++) {
      const a = f.geometry[i], b = f.geometry[i + 1];
      const ax = a[0] * W, ay = a[1] * H, bx = b[0] * W, by = b[1] * H;
      const l2 = (bx - ax) ** 2 + (by - ay) ** 2 || 1;
      const t = Math.max(0, Math.min(1, ((px[0] - ax) * (bx - ax) + (px[1] - ay) * (by - ay)) / l2));
      const d = Math.hypot(px[0] - (ax + t * (bx - ax)), px[1] - (ay + t * (by - ay)));
      if (d < tol * 0.7) return f;
    }
  }
  const areas = features.filter((x) => x.kind === "area" && pointInPolygon(p, x.geometry))
    .sort((a, b) => { const A = bbox(a.geometry), B = bbox(b.geometry); return (A.x1 - A.x0) * (A.y1 - A.y0) - (B.x1 - B.x0) * (B.y1 - B.y0); });
  return areas[0] ?? null;
}

/** Every feature under the tap, most specific first (points, then routes, then smallest areas). */
export function hitTestAll(features: Feature[], p: Pt, W: number, H: number, k: number): Feature[] {
  const tol = 16 / k;
  const px = [p[0] * W, p[1] * H];
  const out: { f: Feature; s: number }[] = [];
  for (const f of features) {
    if (f.kind === "marker" || f.kind === "label") {
      const d = Math.hypot(f.geometry[0][0] * W - px[0], f.geometry[0][1] * H - px[1]);
      if (d < pointHitRadius(f, W, H, k)) out.push({ f, s: d });
    } else if (f.kind === "line") {
      let m = Infinity;
      for (let i = 0; i < f.geometry.length - 1; i++) {
        const a = f.geometry[i], b = f.geometry[i + 1];
        const ax = a[0] * W, ay = a[1] * H, bx = b[0] * W, by = b[1] * H;
        const l2 = (bx - ax) ** 2 + (by - ay) ** 2 || 1;
        const t = Math.max(0, Math.min(1, ((px[0] - ax) * (bx - ax) + (px[1] - ay) * (by - ay)) / l2));
        m = Math.min(m, Math.hypot(px[0] - (ax + t * (bx - ax)), px[1] - (ay + t * (by - ay))));
      }
      if (m < tol * 0.7) out.push({ f, s: 1e6 + m });
    } else if (f.kind === "area" && pointInPolygon(p, f.geometry)) {
      const B = bbox(f.geometry); out.push({ f, s: 2e6 + (B.x1 - B.x0) * (B.y1 - B.y0) * 1e5 });
    }
  }
  return out.sort((a, b) => a.s - b.s).map((x) => x.f);
}

export function defaultTypeFor(kind: Feature["kind"], layerCategory?: string): string {
  if (kind === "marker" && (layerCategory === "fauna" || layerCategory === "flora")) return layerCategory;
  if (kind === "marker") return layerCategory === "natural" ? "landmark" : layerCategory === "magical" ? "landmark" : "settlement";
  if (kind === "area") return layerCategory === "biomes" ? "biome" : layerCategory === "political" ? "territory" : layerCategory === "settlements" ? "settlement" : "region";
  if (kind === "line") return layerCategory === "natural" || layerCategory === "magical" ? "landmark" : "road";
  return "lore";
}
