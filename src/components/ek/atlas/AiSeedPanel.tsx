import { SparkButton } from "@/components/ek/SparkButton";
import { SparkIcon as Sparkles } from "@/components/ek/SparkIcon";
import { useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { X, Hexagon, Leaf, Castle, Landmark, RefreshCw, Check } from "lucide-react";
import { suggestMapSeed, type SeedKind } from "@/lib/ek/ai/seed.functions";
import { createEntry, createRelationship, useInvalidateLore, type Feature, type Layer, type MapRow, type Property } from "@/lib/ek/api";
import { centroid, type Pt } from "@/lib/ek/geometry";
import type { Op } from "./features";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { libraryLayer } from "@/lib/ek/marker-library";
import { archetype, lensOf } from "@/lib/ek/lenses";

const KINDS: { key: SeedKind; label: string; icon: typeof Leaf; type: string; layerCat: string; shape: "area" | "marker" }[] = [
  { key: "area", label: "Area", icon: Hexagon, type: "region", layerCat: "natural", shape: "area" },
  { key: "biome", label: "Biome", icon: Leaf, type: "biome", layerCat: "biomes", shape: "area" },
  { key: "town", label: "Town", icon: Castle, type: "settlement", layerCat: "settlements", shape: "marker" },
  { key: "poi", label: "Point of interest", icon: Landmark, type: "landmark", layerCat: "settlements", shape: "marker" },
];

type Suggestion = { name: string; summary: string; properties: Property[]; rationale: string };

/** Crop the map image around the selection so the AI can see the terrain. Returns null if the image can't be read. */
async function cropAround(url: string, geom: Pt[]): Promise<string | null> {
  try {
    const img = new Image(); img.crossOrigin = "anonymous"; img.src = url; await img.decode();
    const W = img.naturalWidth, H = img.naturalHeight;
    const xs = geom.map((p) => p[0] * W), ys = geom.map((p) => p[1] * H);
    const span = Math.max(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys), Math.min(W, H) * 0.25) * 1.3;
    const [cx, cy] = [(Math.max(...xs) + Math.min(...xs)) / 2, (Math.max(...ys) + Math.min(...ys)) / 2];
    const c = document.createElement("canvas"); c.width = c.height = 640;
    const g = c.getContext("2d")!; g.fillStyle = "#000"; g.fillRect(0, 0, 640, 640);
    g.drawImage(img, cx - span / 2, cy - span / 2, span, span, 0, 0, 640, 640);
    return c.toDataURL("image/jpeg", 0.8);
  } catch { return null; }
}

function circle(p: Pt, r = 0.04): Pt[] {
  return Array.from({ length: 10 }, (_, i) => { const a = (i / 10) * Math.PI * 2; return [Math.min(1, Math.max(0, p[0] + Math.cos(a) * r)), Math.min(1, Math.max(0, p[1] + Math.sin(a) * r))] as Pt; });
}

export function AiSeedPanel({ projectId, map, imageUrl, geom, layers, nearby, featureCount, run, onClose, onPlaced }: {
  projectId: string; map: MapRow; imageUrl?: string; geom: Pt[]; layers: Layer[]; nearby: string[]; featureCount: number;
  run: (op: Op) => Promise<void>; onClose: () => void; onPlaced: (id: string) => void;
}) {
  const suggest = useServerFn(suggestMapSeed);
  const invalidate = useInvalidateLore(projectId);
  const [kind, setKind] = useState<SeedKind | null>(null);
  const [busy, setBusy] = useState(false);
  const [s, setS] = useState<Suggestion | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const outlined = geom.length >= 3;

  async function ask(k: SeedKind) {
    setKind(k); setBusy(true); setErr(null); setS(null);
    try {
      const imageDataUrl = imageUrl ? await cropAround(imageUrl, geom) : null;
      const r = await suggest({ data: { mapId: map.id, kind: k, point: centroid(geom) as [number, number], nearby, imageDataUrl } });
      if (r.ok) setS(r.suggestion); else setErr(r.error);
    } catch (e) { setErr((e as Error).message || "Something went wrong."); }
    finally { setBusy(false); }
  }

  async function accept() {
    if (!s || !kind || !s.name.trim()) return;
    const K = KINDS.find((x) => x.key === kind);
    if (!K) return;
    setBusy(true);
    try {
      const layer = K.shape === "marker"
        ? libraryLayer(layers, lensOf("all"), { id: "", project_id: projectId, name: s.name, type: K.type, properties: [], tags: [], summary: null }, "")
        : layers.find((l) => l.category === K.layerCat && l.visible && !l.locked) ?? layers.find((l) => l.visible && !l.locked && archetype(l.category).tools.includes(K.shape));
      if (!layer) throw new Error("Choose a visible, unlocked layer for this placement.");
      const e = await createEntry({ project_id: projectId, name: s.name.trim(), type: K.type, summary: s.summary || null, realm_id: map.realm_id, properties: s.properties });
      if (map.lore_entry_id) await createRelationship({ project_id: projectId, source_id: e.id, target_id: map.lore_entry_id, rel_type: "located_within" });
      const shape = K.shape === "marker" ? [centroid(geom)] : outlined ? geom : circle(geom[0]);
      const now = new Date().toISOString();
      const f: Feature = {
        id: crypto.randomUUID(), project_id: projectId, map_id: map.id, layer_id: layer?.id ?? null, lore_entry_id: e.id, kind: K.shape, geometry: shape,
        style: K.shape === "area" ? { fill: 0.25 } : {}, label: null, note: null, valid_from: null, valid_to: null, sort: featureCount, created_at: now, updated_at: now,
      };
      await run({ t: "create", f });
      invalidate(); toast.success(`${e.name} added to the map`); onPlaced(f.id);
    } catch (e) { toast.error((e as Error).message); setBusy(false); }
  }

  const setProp = (i: number, value: string) => s && setS({ ...s, properties: s.properties.map((p, j) => (j === i ? { ...p, value } : p)) });

  return (
    <div className="fixed inset-x-0 bottom-0 z-40 flex max-h-[75dvh] flex-col rounded-t-2xl border bg-popover shadow-panel md:absolute md:inset-x-auto md:bottom-3 md:right-3 md:top-3 md:max-h-none md:w-96 md:rounded-xl">
      <div className="flex items-center gap-2 border-b px-4 py-3">
        <Sparkles className="h-4 w-4 text-primary" />
        <span className="eyebrow flex-1"><Sparkles className="mr-1 inline h-3.5 w-3.5 text-ember" />Spark · {outlined ? "outlined area" : "selected spot"}</span>
        <button aria-label="Close" onClick={onClose} className="grid h-8 w-8 place-items-center rounded hover:bg-accent"><X className="h-4 w-4" /></button>
      </div>
      <div className="flex-1 overflow-y-auto p-4 pb-[calc(1rem+env(safe-area-inset-bottom))]">
        <p className="text-sm text-muted-foreground">What belongs here?{!outlined && " Keep tapping the map to outline an area instead."}</p>
        <div className="mt-3 grid grid-cols-2 gap-2">
          {KINDS.map((k) => (
            <SparkButton actions={["text"]} variant="outline" key={k.key} disabled={busy} onClick={() => ask(k.key)}
              className={cn("flex h-14 items-center gap-2 rounded-lg border px-3 text-sm transition disabled:opacity-50", kind === k.key ? "border-primary bg-primary/10" : "hover:bg-accent")}>
              <k.icon className="h-4 w-4 shrink-0" />{k.label}
            </SparkButton>
          ))}
        </div>
        {busy && !s && <p className="mt-5 animate-pulse text-sm text-muted-foreground">Studying the map and your lore…</p>}
        {err && <p className="mt-5 rounded-md border border-destructive/40 p-3 text-sm text-destructive">{err}</p>}
        {s && (
          <div className="mt-5 space-y-3 border-t pt-4">
            <p className="eyebrow">Suggested — review before adding</p>
            <Input aria-label="Name" value={s.name} onChange={(e) => setS({ ...s, name: e.target.value })} className="h-11 font-display text-lg" />
            <Textarea aria-label="Summary" value={s.summary} onChange={(e) => setS({ ...s, summary: e.target.value })} rows={4} />
            {s.properties.map((p, i) => (
              <div key={p.key} className="grid grid-cols-[7rem_1fr] items-center gap-2 text-sm"><span className="text-muted-foreground">{p.key}</span><Input value={p.value} onChange={(e) => setProp(i, e.target.value)} className="h-9" /></div>
            ))}
            {s.rationale && <p className="text-xs italic text-muted-foreground">{s.rationale}</p>}
            <div className="flex gap-2 pt-1">
              <SparkButton actions={["text"]} variant="outline" className="h-11" disabled={busy} onClick={() => kind && ask(kind)}><RefreshCw className="mr-1.5 h-4 w-4" />Another</SparkButton>
              <Button className="h-11 flex-1" disabled={busy || !s.name.trim()} onClick={accept}><Check className="mr-1.5 h-4 w-4" />Add to map & lore</Button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
