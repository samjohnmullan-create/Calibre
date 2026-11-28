import { mapCoinActions } from "@/lib/ek/coins";
import { SparkButton } from "@/components/ek/SparkButton";
import { SparkIcon as Sparkles } from "@/components/ek/SparkIcon";
import { useEffect, useMemo, useState } from "react";
import { useNavigate } from "@tanstack/react-router";
import { useQueryClient } from "@tanstack/react-query";
import { X, RefreshCw, Check, Castle } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { createEntry, createRelationship, qk, uploadMapImage, useLoreIndex, useLayers, type Feature, type MapRow, type Property } from "@/lib/ek/api";
import { markerLink } from "@/lib/ek/marker-library";
import { coverageFromAffine, rectToAffine, type Rect } from "@/lib/ek/geometry";
import { DEFAULT_STYLE_REF } from "@/lib/ek/map-styles";
import { parsePopulation, planSettlement } from "@/lib/ek/settlement";
import { MAP_SCALES } from "@/lib/ek/lore-types";
import { carryOver, cropRegion, dataUrlToFile, generateMap, sizeForAspect, useStyles } from "@/lib/ek/ai/map-gen-client";
import { StylePicker } from "./StylePicker";
import { cleanModel, elevationPath, matchesMapArtwork, resampleElevation } from "@/lib/ek/elevation";
import { EntryPicker } from "../EntryPicker";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Slider } from "@/components/ui/slider";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { toast } from "sonner";
import { cn } from "@/lib/utils";

const NEXT_SCALE: Record<string, string> = { world: "continent", continent: "kingdom", kingdom: "region", region: "province", province: "settlement", settlement: "district", district: "building" };
const prop = (props: unknown, key: string) => (Array.isArray(props) ? (props as Property[]) : []).find((p) => p.key.toLowerCase() === key.toLowerCase())?.value ?? "";

export function DetailRegionPanel({ projectId, parent, parentUrl, rect, features, presetEntryId, onClose }: {
  projectId: string; parent: MapRow; parentUrl: string; rect: Rect; features: Feature[]; presetEntryId?: string | null; onClose: () => void;
}) {
  const navigate = useNavigate();
  const qc = useQueryClient();
  const { data: lore = [] } = useLoreIndex(projectId);
  const { data: layers = [] } = useLayers(projectId);
  const { data: styles = [] } = useStyles(projectId);
  const [entryId, setEntryId] = useState<string | null>(presetEntryId ?? null);
  const entry = lore.find((e) => e.id === entryId);
  const [name, setName] = useState("");
  const [picking, setPicking] = useState(false);
  const [scale, setScale] = useState(NEXT_SCALE[parent.scale] ?? "region");
  const [styleRef, setStyleRef] = useState(parent.style_ref ?? DEFAULT_STYLE_REF);
  const [brief, setBrief] = useState("");
  const isTown = entry?.type === "settlement" || scale === "settlement";
  const [population, setPopulation] = useState("");
  const [busy, setBusy] = useState(false);
  const [img, setImg] = useState<string | null>(null); const [final, setFinal] = useState(false);
  const [crop, setCrop] = useState<string | null>(null);
  const [fade, setFade] = useState(1);
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => { if (entry) { setName(entry.name); if (entry.type === "settlement") { setScale("settlement"); setPopulation(String(parsePopulation(prop(entry.properties, "Population")) ?? "")); } } }, [entry?.id]); // eslint-disable-line react-hooks/exhaustive-deps
  const sz = sizeForAspect(((rect.x1 - rect.x0) * (parent.width ?? 1)) / ((rect.y1 - rect.y0) * (parent.height ?? 1)));
  const [outW, outH] = sz.size.split("x").map(Number);
  const pop = Number(population);
  const plan = useMemo(() => (isTown && pop > 0 ? planSettlement({ population: pop, terrain: `${(prop(entry?.properties, "Settlement type") || prop(entry?.properties, "Settlement tier"))} ${entry?.summary ?? ""}`, type: (prop(entry?.properties, "Settlement type") || prop(entry?.properties, "Settlement tier")) }) : null), [isTown, pop, entry]);
  const m = rectToAffine(rect);
  const inside = useMemo(() => carryOver(features, m, "preview", null), [features, rect]); // eslint-disable-line react-hooks/exhaustive-deps
  const nameOf = (f: Feature) => lore.find((e) => e.id === f.lore_entry_id)?.name ?? f.label ?? "";

  async function generate() {
    setBusy(true); setErr(null); setImg(null); setFinal(false);
    try {
      const inR = (p: [number, number]) => p[0] >= rect.x0 && p[0] <= rect.x1 && p[1] >= rect.y0 && p[1] <= rect.y1;
      const guides = features.filter((f) => (f.lore_entry_id || f.label) && f.geometry.some(inR)).map((f) => f.geometry);
      const { file, preview } = await cropRegion(parentUrl, rect, outW, outH, guides);
      setCrop(preview);
      const form = new FormData();
      form.set("project_id", projectId); form.set("kind", plan ? "settlement" : "region"); form.set("style_ref", styleRef); form.set("size", sz.size);
      form.set("brief", brief); form.set("place_name", name); form.set("place_summary", entry?.summary ?? "");
      form.set("context", [parent.name, ...inside.map(nameOf)].filter(Boolean).join(", "));
      if (plan) { form.set("population", String(plan.population)); form.set("settlement_type", (prop(entry?.properties, "Settlement type") || prop(entry?.properties, "Settlement tier"))); form.set("terrain", entry?.summary ?? ""); }
      form.append("image", file);
      await generateMap(form, (src, isFinal) => { setImg(src); setFinal(isFinal); });
    } catch (e) { setErr((e as Error).message); } finally { setBusy(false); }
  }

  async function accept() {
    if (!img || !final || !name.trim()) return;
    setBusy(true);
    try {
      // Validate all carried markers before saving the new map or any related lore.
      const carriedPreview = carryOver(features.filter((f) => f.lore_entry_id !== entryId), m, "preview", null).map((f) => {
        const linked = lore.find((e) => e.id === f.lore_entry_id);
        return f.kind === "marker" && linked ? { ...f, ...markerLink(f, linked, layers) } : f;
      });
      let eid = entryId;
      if (!eid) {
        const typ = scale === "settlement" ? "settlement" : scale === "kingdom" ? "kingdom" : scale === "continent" ? "continent" : "region";
        const e = await createEntry({ project_id: projectId, name: name.trim(), type: typ, realm_id: parent.realm_id });
        eid = e.id;
        if (parent.lore_entry_id) await createRelationship({ project_id: projectId, source_id: e.id, target_id: parent.lore_entry_id, rel_type: "located_within" });
      }
      const { data: row, error } = await supabase.from("maps").insert({
        project_id: projectId, name: name.trim(), scale, realm_id: parent.realm_id, parent_map_id: parent.id, lore_entry_id: eid,
        transform: m as never, coverage: coverageFromAffine(m) as never, calibration_status: "approximate", calibration_error: null,
        style_ref: styleRef, generated: true, description: entry?.summary ?? null,
      }).select("id").single();
      if (error) throw error;
      let childPath: string;
      try { childPath = (await uploadMapImage(projectId, row.id, await dataUrlToFile(img, `${name}.png`))).path; }
      catch (e) { await supabase.from("maps").delete().eq("id", row.id); throw e; }
      await carryElevation(row.id, childPath);
      const style = styles.find((s) => s.ref === styleRef);
      await supabase.from("map_generations").insert({ project_id: projectId, map_id: row.id, kind: plan ? "settlement" : "region", style_ref: styleRef, style_version: style?.version ?? 1, brief: brief || null, settlement_plan: (plan as never) ?? null });
      const carried = carriedPreview.filter((f) => f.lore_entry_id !== eid).map((f) => ({ ...f, map_id: row.id, geometry: f.geometry as never, style: f.style as never }));
      if (carried.length) { const { error: ce } = await supabase.from("map_features").insert(carried as never); if (ce) toast.error(`Map saved, but existing places couldn't be copied: ${ce.message}`); }
      qc.invalidateQueries({ queryKey: qk.maps(projectId) }); qc.invalidateQueries({ queryKey: qk.lore(projectId) });
      toast.success(`${name} map created${carried.length ? ` with ${carried.length} existing place${carried.length > 1 ? "s" : ""}` : ""}`);
      navigate({ to: "/p/$projectId/atlas/$mapId", params: { projectId, mapId: row.id }, search: { focus: undefined } });
    } catch (e) { toast.error((e as Error).message); setBusy(false); }
  }

  /** The child opens with the parent's terrain for this region, so its Physical view is never flat. */
  async function carryElevation(childId: string, childPath: string) {
    try {
      const { data: blob } = await supabase.storage.from("project-files").download(elevationPath(projectId, parent.id));
      if (!blob) return;
      const saved = cleanModel(JSON.parse(await blob.text()));
      if (!matchesMapArtwork(saved, parent.image_path)) return;
      const child = resampleElevation(saved, m, childPath); if (!child) return;
      const path = elevationPath(projectId, childId);
      const up = await supabase.storage.from("project-files").upload(path, new Blob([JSON.stringify(child)], { type: "application/json" }), { upsert: true, contentType: "application/json" });
      if (!up.error) qc.setQueryData(["elevation", path], child);
    } catch { /* the parent has no terrain yet; the child can still read its own */ }
  }

  return (
    <div className="fixed inset-x-0 bottom-0 z-40 flex max-h-[85dvh] flex-col rounded-t-2xl border bg-popover shadow-panel md:absolute md:inset-x-auto md:bottom-3 md:right-3 md:top-3 md:max-h-none md:w-[26rem] md:rounded-xl">
      <div className="flex items-center gap-2 border-b px-4 py-3">
        <Sparkles className="h-4 w-4 text-primary" /><span className="eyebrow flex-1">Detail this region with Spark</span>
        <button aria-label="Close" onClick={onClose} className="grid h-8 w-8 place-items-center rounded hover:bg-accent"><X className="h-4 w-4" /></button>
      </div>
      <div className="flex-1 space-y-4 overflow-y-auto p-4 pb-[calc(1rem+env(safe-area-inset-bottom))]">
        <div className="space-y-1.5"><Label>Name</Label>
          {entry ? <div className="flex items-center justify-between rounded-md border px-3 py-2 text-sm"><span>{entry.name} <span className="text-muted-foreground">· linked lore</span></span><button onClick={() => setEntryId(null)} className="text-xs text-muted-foreground hover:text-foreground">Unlink</button></div>
            : <><Input placeholder="e.g. Graymarch" value={name} onChange={(e) => setName(e.target.value)} className="h-11" />
              <button type="button" onClick={() => setPicking(!picking)} className="text-xs text-muted-foreground underline">{picking ? "Cancel" : "Or link existing lore"}</button>
              {picking && <EntryPicker entries={lore} onPick={(e) => { setEntryId(e.id); setPicking(false); }} />}</>}
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div className="space-y-1.5"><Label>Scale</Label><Select value={scale} onValueChange={setScale}><SelectTrigger className="h-11"><SelectValue /></SelectTrigger><SelectContent>{MAP_SCALES.map((s) => <SelectItem key={s.key} value={s.key}>{s.label}</SelectItem>)}</SelectContent></Select></div>
          <div className="space-y-1.5"><Label>Output</Label><p className="flex h-11 items-center text-sm text-muted-foreground">{sz.label}</p></div>
        </div>
        <div className="space-y-1.5"><Label>Style</Label><StylePicker projectId={projectId} value={styleRef} onChange={setStyleRef} parent={parent} parentUrl={parentUrl} /></div>
        {isTown && (
          <div className="space-y-2 rounded-lg border p-3">
            <p className="flex items-center gap-1.5 text-sm font-medium"><Castle className="h-4 w-4" />Settlement layout</p>
            <div className="flex items-center gap-2"><Label className="shrink-0 text-xs">Population</Label><Input inputMode="numeric" value={population} onChange={(e) => setPopulation(e.target.value.replace(/[^\d]/g, ""))} className="h-9" placeholder="e.g. 8400" /></div>
            {plan ? <p className="text-xs text-muted-foreground"><span className="capitalize">{plan.tier}</span> · {plan.summary}<br />{plan.features.join(", ")}</p>
              : <p className="text-xs text-muted-foreground">Add a population so the town is drawn at a believable size.</p>}
          </div>
        )}
        <div className="space-y-1.5"><Label>Brief <span className="text-muted-foreground">(optional)</span></Label><Textarea rows={2} value={brief} onChange={(e) => setBrief(e.target.value)} placeholder="e.g. misty river valleys, old watchtowers on the ridges" /></div>
        {inside.some((f) => f.lore_entry_id !== entryId) && <p className="text-xs text-muted-foreground">Kept in place and carried onto the new map: {inside.filter((f) => f.lore_entry_id !== entryId).map(nameOf).filter(Boolean).join(", ")}</p>}
        {err && <p className="rounded-md border border-destructive/40 p-3 text-sm text-destructive">{err}</p>}
        {(img || busy) && (
          <div className="space-y-2">
            <div className="relative overflow-hidden rounded-lg border bg-canvas" style={{ aspectRatio: `${outW}/${outH}` }}>
              {crop && <img src={crop} alt="Original region" className="absolute inset-0 h-full w-full object-cover" />}
              {img && <img src={img} alt="Generated map" style={{ opacity: final ? fade : 1 }} className={cn("absolute inset-0 h-full w-full object-cover transition-[filter]", final ? "blur-0" : "blur-2xl")} />}
              {!img && <p className="absolute inset-0 grid animate-pulse place-items-center text-sm text-muted-foreground">Drawing the region…</p>}
            </div>
            {img && final && <div className="flex items-center gap-3 text-xs text-muted-foreground"><span>Original</span><Slider value={[fade]} min={0} max={1} step={0.01} onValueChange={([v]) => setFade(v)} /><span>New</span></div>}
          </div>
        )}
        <div className="flex gap-2">
          {img && final ? <>
            <SparkButton actions={mapCoinActions(sz.size)} variant="outline" className="h-11" disabled={busy} onClick={generate}><RefreshCw className="mr-1.5 h-4 w-4" />Again</SparkButton>
            <Button className="h-11 flex-1" disabled={busy || !name.trim()} onClick={accept}><Check className="mr-1.5 h-4 w-4" />Use this map</Button>
          </> : <SparkButton actions={mapCoinActions(sz.size)} variant="spark" className="h-11 w-full" disabled={busy || !name.trim() || (isTown && !plan)} onClick={generate}><Sparkles className="mr-1.5 h-4 w-4" />{busy ? "Generating…" : "Generate detailed map"}</SparkButton>}
        </div>
        <p className="text-xs text-muted-foreground">Nothing is saved until you choose “Use this map”.</p>
      </div>
    </div>
  );
}
