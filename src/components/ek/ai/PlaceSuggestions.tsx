import { SparkIcon as Sparkles } from "@/components/ek/SparkIcon";
import { useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { Check, TriangleAlert, X } from "lucide-react";
import { matchContinents, placeExistingLore, suggestPlaces } from "@/lib/ek/ai/maps-ai.functions";
import { annotateMap, downscale } from "@/lib/ek/ai/map-gen-client";
import { areaCategory, cleanRing, continentDrafts, habitatDrafts, interiorPoint, landmassMarks, loreBoundary, type DraftArea, type DraftEntry, type LoreDraft } from "@/lib/ek/lore-drafts";
import { clipTo, limitPoints } from "@/lib/ek/clip";
import { placementBatch, placementBlockReason, canAcceptPlacement } from "@/lib/ek/atlas-placement-review";
import { mapGrid } from "@/lib/ek/map-grid";
import { polygonArea } from "@/lib/ek/placement";
import { pointInPolygon, type Pt } from "@/lib/ek/geometry";
import { supabase } from "@/integrations/supabase/client";
import { createEntry, createRelationship, qk, useInvalidateLore, type Feature, type Layer, type MapRow } from "@/lib/ek/api";
import { useQueryClient } from "@tanstack/react-query";
import type { Op } from "../atlas/features";
import { Button } from "@/components/ui/button";
import { toast } from "sonner";
import { libraryLayer } from "@/lib/ek/marker-library";
import { archetype, lensOf } from "@/lib/ek/lenses";

export type DraftPlace = { habitatAreaId?:string; name: string; kind: "town" | "poi" | "district" | "landmark"; x: number; y: number; summary: string; entryId?: string; type?: string; areaId?: string; geometry?: Pt[]; relink?: boolean; warning?: string };
const TYPE = { town: "settlement", poi: "landmark", district: "landmark", landmark: "landmark" } as const;
const asPlace = (p: LoreDraft): DraftPlace => ({ ...p, kind: p.type === "settlement" ? "town" : "landmark" });
/** Lore types whose outline can contain other places. */
const PARENT_TYPES = ["continent", "kingdom", "region", "territory"];

/** What the map currently holds, as the review tools need it. */
export type MapDraftContext = {
  /** Every outlined area on the map, with its layer archetype. */
  areas: (DraftArea & { layer: string })[];
  entries: DraftEntry[];
  /** Lore already on this map. */
  placed: Set<string>;
  /** Named things on the map and the squares they occupy, as reference points for Spark. */
  anchors: { name: string; type: string; cells: string }[];
  /** Trace the coastline when the map has no landmass outlines yet. */
  outline: () => Promise<DraftArea[]>;
  /** Zones the world plan drew for the author's own biomes, when this map was made from one. */
  planZones?: () => Promise<{ entryId: string; name: string; geometry: Pt[] }[]>;
};
type Parent = { entryId: string; geometry: Pt[]; confirmed: boolean };

/** Draft place suggestions for a map: shown as ghost markers, each accepted or dismissed by the user. */
export function usePlaceSuggestions(map: MapRow, imageUrl: string | undefined, existing: string[], unplaced: string[] = []) {
  const fn = useServerFn(suggestPlaces);
  const placeFn = useServerFn(placeExistingLore);
  const matchFn = useServerFn(matchContinents);
  const [drafts, setDrafts] = useState<DraftPlace[]>([]);
  const [busy, setBusy] = useState(false);
  const grid = mapGrid(map.width, map.height);
  async function run() {
    if (busy) return;
    if (!imageUrl) { toast.error("Map artwork is not ready. Reload it before running Spark."); return; }
    setBusy(true);
    try {
      const r = await fn({ data: { mapId: map.id, imageDataUrl: await downscale(imageUrl, 1280), existing } });
      if (!r.ok) throw new Error(r.error);
      setDrafts(r.places); if (!r.places.length) toast.message("No clear places found on this map.");
    } catch (e) { toast.error((e as Error).message); } finally { setBusy(false); }
  }
  /** Outlined places already on the map: anything lore says lies within them belongs inside that outline. */
  function confirmedParents(ctx: MapDraftContext): Parent[] {
    const byEntry = new Map<string, Pt[]>();
    for (const a of ctx.areas) {
      const type = ctx.entries.find((e) => e.id === a.lore_entry_id)?.type;
      if (!a.lore_entry_id || !type || !PARENT_TYPES.includes(type) || a.geometry.length < 3) continue;
      const current = byEntry.get(a.lore_entry_id);
      if (!current || polygonArea(a.geometry) > polygonArea(current)) byEntry.set(a.lore_entry_id, a.geometry);
    }
    return [...byEntry].map(([entryId, geometry]) => ({ entryId, geometry, confirmed: true }));
  }
  /** Draft pins and borders for lore the author already wrote but hasn't put on this map yet. */
  async function loreDrafts(ctx: MapDraftContext, exclude = new Set<string>(), proposed: Parent[] = [], land: DraftArea[] = ctx.areas.filter((a) => a.layer === "landmass"), only?: string[]): Promise<DraftPlace[]> {
    const batch = placementBatch(only ?? unplaced, exclude);
    const entryIds = batch.ids;
    if (!imageUrl || !entryIds.length) return [];
    if (batch.remaining) toast.message(`Spark reviews up to 40 places at a time. ${batch.remaining} remain for a later review.`);
    const parents = [...confirmedParents(ctx).filter((p) => !proposed.some((d) => d.entryId === p.entryId)), ...proposed]
      .sort((a, b) => polygonArea(b.geometry) - polygonArea(a.geometry)).slice(0, 60);
    const nameOf = (id: string) => ctx.entries.find((e) => e.id === id)?.name ?? "";
    const imageDataUrl = await annotateMap(imageUrl, 1280, { grid, tags: parents.slice(0, 24).flatMap((p) => nameOf(p.entryId) ? [{ text: nameOf(p.entryId), at: interiorPoint(p.geometry), geometry: p.geometry, dashed: !p.confirmed }] : []) });
    const r = await placeFn({ data: { mapId: map.id, imageDataUrl, grid, entryIds,
      parents: parents.map((p) => ({ ...p, geometry: limitPoints(p.geometry, 200) })),
      land: [...land].sort((a, b) => polygonArea(b.geometry) - polygonArea(a.geometry)).slice(0, 24).map((a) => limitPoints(a.geometry, 200)),
      placed: ctx.anchors.slice(0, 60).map(a => ({ ...a, name: a.name.slice(0, 80), type: a.type.slice(0, 40) })) } });
    if (!r.ok) throw new Error(r.error);
    return r.places.map(asPlace);
  }
  async function placeLore(ctx: MapDraftContext) {
    if (busy || !unplaced.length) return;
    if (!imageUrl) { toast.error("Map artwork is not ready. Reload it before running Spark."); return; }
    setBusy(true);
    try {
      const d = await loreDrafts(ctx);
      setDrafts(d);
      if (!d.length) toast.message("Spark couldn't find a fitting spot for your places on this map.");
    } catch (e) { toast.error((e as Error).message); } finally { setBusy(false); }
  }
  /** Split one outlined continent or country into the states/regions its lore says lie within it, as reviewable borders. */
  async function splitRegions(ctx: MapDraftContext, parent: { entryId: string; geometry: Pt[] }, childIds: string[]) {
    if (busy) return;
    if (!imageUrl) { toast.error("Map artwork is not ready. Reload it before running Spark."); return; }
    if (!childIds.length) { toast.message("No states or regions in your lore lie within this place yet. Add them in lore with “Found in”, or use Add state / region."); return; }
    setBusy(true);
    try {
      const d = await loreDrafts(ctx, new Set(), [{ ...parent, confirmed: true }], undefined, childIds);
      const inside = d.filter((x) => x.geometry);
      setDrafts(inside);
      if (!inside.length) toast.message("Spark couldn't draw borders for these regions on this map.");
    } catch (e) { toast.error((e as Error).message); } finally { setBusy(false); }
  }
  /** Ask Spark which continent each traced landmass shows; with `recheck`, propose corrections to existing links. */
  async function continentMatches(ctx: MapDraftContext, recheck: boolean): Promise<{ drafts: DraftPlace[]; land: DraftArea[] }> {
    const continents = ctx.entries.filter((e) => e.type === "continent");
    let land: DraftArea[] = ctx.areas.filter((a) => a.layer === "landmass");
    if (!land.length) land = await ctx.outline();
    if (!imageUrl) return { drafts: [], land };
    // Landmasses linked to something other than a continent (a region, an island realm) are the author's and stay as they are.
    const marks = landmassMarks(land.filter((a) => !a.lore_entry_id || continents.some((c) => c.id === a.lore_entry_id)), grid, { recheck });
    const wanted = continents.filter((c) => recheck || !ctx.placed.has(c.id));
    if (!marks.length || (recheck && !wanted.length)) return { drafts: [], land };
    const imageDataUrl = await annotateMap(imageUrl, 1280, { grid, marks: marks.map((m) => ({ label: `L${m.n}`, at: m.at, geometry: m.geometry })) });
    const r = await matchFn({ data: { mapId: map.id, imageDataUrl, grid, marks: marks.map(({ n, cells, share }) => ({ n, cells, share })), entryIds: wanted.map((c) => c.id).slice(0, 60), wantNames: !recheck,
      placed: recheck ? [] : ctx.anchors.filter((a) => a.type === "continent").slice(0, 40).map(({ name, cells }) => ({ name: name.slice(0, 80), cells })) } });
    if (!r.ok) throw new Error(r.error);
    // A continent Spark could not see is said plainly, never guessed onto leftover land.
    const seen = new Set(r.matches.flatMap((m) => m.continents.map((c) => c.entryId)));
    const missing = wanted.filter((c) => !seen.has(c.id)).map((c) => c.name);
    if (missing.length) toast.message(`${missing.slice(0, 3).join(", ")}${missing.length > 3 ? ` and ${missing.length - 3} more` : ""} ${missing.length === 1 ? "wasn't" : "weren't"} found on the outlined land. If part of this map isn't outlined yet, use Outline missing land and try again.`);
    return { drafts: continentDrafts(marks, ctx.entries, r.matches, ctx.placed, { recheck, pieces: land }).map(asPlace), land };
  }
  /** New-map seeding: identify the continents by sight, then place existing lore. One review list; nothing is written until accepted. */
  async function seedAll(ctx: MapDraftContext) {
    if (busy) return;
    if (!imageUrl) { toast.error("Map artwork is not ready. Reload it before running Spark."); return; }
    setBusy(true);
    try {
      let conts: DraftPlace[] = []; let land: DraftArea[] = ctx.areas.filter((a) => a.layer === "landmass");
      // A failed continent reading must not stop the author's other lore from being offered.
      try { ({ drafts: conts, land } = await continentMatches(ctx, false)); } catch (e) { toast.error((e as Error).message); }
      setDrafts(conts);
      const claimed = new Set(conts.flatMap((d) => d.entryId ? [d.entryId] : []));
      // Proposed continents guide Spark but never lock their contents in: the author has not confirmed them.
      const proposed = conts.flatMap((d): Parent[] => {
        const geometry = d.geometry ?? land.find((a) => a.id === d.areaId)?.geometry;
        return d.entryId && geometry ? [{ entryId: d.entryId, geometry, confirmed: false }] : [];
      });
      // Biomes the map was planned around are outlined where the plan put them, trimmed to the traced coast.
      const zones = (await ctx.planZones?.().catch(() => [])) ?? [];
      const biomes = zones.filter((z) => unplaced.includes(z.entryId) && !claimed.has(z.entryId)).flatMap((z): DraftPlace[] => {
        const drawn = cleanRing(z.geometry, 240);
        if (!drawn) return [];
        const coast = land.find((a) => pointInPolygon(interiorPoint(drawn), a.geometry));
        const geometry = (coast && clipTo(drawn, coast.geometry)) || drawn;
        const at = interiorPoint(geometry);
        return [{ entryId: z.entryId, name: z.name, type: "biome", kind: "landmark", x: at[0], y: at[1], geometry, summary: "Outlined where the world plan placed it — this map was drawn around it" }];
      });
      biomes.forEach((b) => claimed.add(b.entryId!));
      if (biomes.length) setDrafts([...conts, ...biomes]);
      const all = [...conts, ...biomes, ...(await loreDrafts(ctx, claimed, proposed, land))];
      setDrafts(all);
      if (!all.length) toast.message("Nothing to place yet — the Spark tools are here whenever you add lore.");
    } catch (e) { toast.error((e as Error).message); } finally { setBusy(false); }
  }
  /** Habitat-matched fauna/flora pins: free, computed from areas already on the map. */
  function placeHabitats(entries: DraftEntry[], areas: DraftArea[], placed: Set<string>) {
    const d = habitatDrafts(entries, areas, placed);
    if (!d.length) return toast.message("No unplaced creatures or plants have a habitat matching an area on this map.");
    setDrafts(d.map(asPlace));
  }
  /** Continents: match lore continents to traced landmasses by sight; Spark proposes names for the rest. */
  async function findContinents(ctx: MapDraftContext, recheck = false) {
    if (busy) return;
    if (!imageUrl) { toast.error("Map artwork is not ready. Reload it before running Spark."); return; }
    setBusy(true);
    try {
      const { drafts: d } = await continentMatches(ctx, recheck);
      if (!d.length) toast.message(recheck ? "Spark agrees with the continents already linked on this map." : "Spark found no continent to add: every landmass is linked, or none matches your lore.");
      setDrafts(d);
    } catch (e) { toast.error((e as Error).message); } finally { setBusy(false); }
  }
  return { drafts, setDrafts, busy, run, placeLore, splitRegions, placeHabitats, findContinents, seedAll };
}

export function PlaceSuggestionsPanel({ projectId, map, drafts, setDrafts, layers, featureCount, run, generating = false }: {
  projectId: string; map: MapRow; drafts: DraftPlace[]; setDrafts: (d: DraftPlace[]) => void; layers: Layer[]; featureCount: number; run: (op: Op) => Promise<void>; generating?: boolean;
}) {
  const [all, setAll] = useState(false);
  const qc = useQueryClient();
  const invalidate = useInvalidateLore(projectId);
  const [busy, setBusy] = useState<number | null>(null);
  async function accept(i: number) {
    const d = drafts[i];
    if (!d || busy !== null || all || !canAcceptPlacement(d, generating)) return;
    setBusy(i);
    try {
      await place(d);
      setDrafts(drafts.filter((_, j) => j !== i));
    } catch (err) { toast.error((err as Error).message); } finally { setBusy(null); }
  }
  /** A visible, unlocked layer of this archetype; created once when the world has none. */
  async function layerFor(category: string): Promise<string> {
    const available = layers.filter((l) => l.category === category);
    const usable = available.find((l) => l.visible && !l.locked);
    if (usable) return usable.id;
    if (available.length) throw new Error(`Make the ${archetype(category).label} layer visible and unlock it first.`);
    // Reuse a layer created by an earlier item in this same batch.
    const { data: existing, error: readError } = await supabase.from("overlay_layers").select("id, locked, visible").eq("project_id", projectId).eq("category", category);
    if (readError) throw readError;
    const active = existing?.find((l) => l.visible && !l.locked);
    if (active) return active.id;
    if (existing?.length) throw new Error(`Unlock the ${archetype(category).label} layer first.`);
    const definition = archetype(category);
    const { data: created, error } = await supabase.from("overlay_layers").insert({ project_id: projectId, category, name: definition.label, color: definition.color }).select("id").single();
    if (error) throw error;
    await qc.invalidateQueries({ queryKey: qk.layers(projectId) });
    return created.id;
  }
  async function place(d: DraftPlace, sort = featureCount) {
      const blocked = placementBlockReason(d);
      if (blocked) throw new Error(blocked);
      if(d.habitatAreaId){const r=await supabase.from("map_features").select("geometry,kind,layer_id,is_secret").eq("project_id",projectId).eq("map_id",map.id).eq("id",d.habitatAreaId).maybeSingle();const area=r.data,layer=layers.find(l=>l.id===area?.layer_id);if(r.error||!area||area.kind!=="area"||area.is_secret||!layer?.visible||!Array.isArray(area.geometry)||!pointInPolygon([d.x,d.y],area.geometry as unknown as Pt[]))throw Error("Habitat area changed or is unavailable. Refresh the placement proposals.");}
      if (d.entryId) {
        const { data: placed, error } = await supabase.from("map_features").select("id, lore_entry_id, label, layer_id").eq("map_id", map.id).eq("lore_entry_id", d.entryId);
        if (error) throw error;
        const others = (placed ?? []).filter((f) => f.id !== d.areaId);
        if (!d.relink && placed?.length) return;
        // A corrected link moves the continent: its old outline stays on the map, unnamed, and nothing is deleted.
        for (const f of d.relink ? others : []) {
          const layer = layers.find((l) => l.id === f.layer_id);
          if (layer && (layer.locked || !layer.visible)) throw new Error(`Make the ${layer.name} layer visible and unlock it first.`);
          await run({ t: "update", id: f.id, before: { lore_entry_id: f.lore_entry_id, label: f.label }, after: { lore_entry_id: null, label: null } });
        }
      }
      if (d.areaId) {
        // Continent drafts link the traced landmass itself; existing lore keeps its own entry.
        const e = d.entryId ? { id: d.entryId } : await createEntry({ project_id: projectId, name: d.name, type: "continent", summary: null, realm_id: map.realm_id });
        if (!d.entryId && map.lore_entry_id) await createRelationship({ project_id: projectId, source_id: e.id, target_id: map.lore_entry_id, rel_type: "located_within" });
        const { data: cur, error } = await supabase.from("map_features").select("lore_entry_id, label, layer_id").eq("id", d.areaId).eq("map_id", map.id).single();
        if (error) throw error;
        if (cur.lore_entry_id === e.id) return;
        if (cur.lore_entry_id && !d.relink) throw new Error("This landmass is already linked. Refresh the suggestions.");
        const sourceLayer = layers.find((l) => l.id === cur.layer_id);
        if (sourceLayer && (sourceLayer.locked || !sourceLayer.visible)) throw new Error("Make the Landmasses layer visible and unlock it first.");
        await run({ t: "update", id: d.areaId, before: { lore_entry_id: cur?.lore_entry_id ?? null, label: cur?.label ?? null }, after: { lore_entry_id: e.id, label: null } }); invalidate();
        return;
      }
      const geometry = d.geometry ? loreBoundary(d.type ?? "", d.geometry, 240) : undefined;
      if (geometry && d.entryId) {
        const layerId = await layerFor(areaCategory(d.type ?? ""));
        const now = new Date().toISOString();
        await run({ t: "create", f: { id: crypto.randomUUID(), project_id: projectId, map_id: map.id, layer_id: layerId, lore_entry_id: d.entryId,
          kind: "area", geometry, style: { fill: 0.18 }, label: null, note: null, valid_from: null, valid_to: null, sort, created_at: now, updated_at: now } });
        invalidate(); return;
      }
      const layer = libraryLayer(layers, lensOf("all"), { id: d.entryId ?? "", project_id: projectId, name: d.name, type: d.type ?? TYPE[d.kind], properties: [], summary: null, tags: [] }, "");
      if (!layer) throw new Error(`Make the ${d.type ?? TYPE[d.kind]} marker layer visible and unlock it before placing.`);
      // Existing lore keeps its own entry: the pin only points at it.
      const e = d.entryId ? { id: d.entryId } : await createEntry({ project_id: projectId, name: d.name, type: TYPE[d.kind], summary: d.summary, realm_id: map.realm_id });
      if (!d.entryId && map.lore_entry_id) await createRelationship({ project_id: projectId, source_id: e.id, target_id: map.lore_entry_id, rel_type: "located_within" });
      const now = new Date().toISOString();
      const f: Feature = { id: crypto.randomUUID(), project_id: projectId, map_id: map.id, layer_id: layer?.id ?? null, lore_entry_id: e.id, kind: "marker", geometry: [[d.x, d.y]], style: {}, label: null, note: null, valid_from: null, valid_to: null, sort, created_at: now, updated_at: now };
      await run({ t: "create", f }); invalidate();
  }
  // Anything Spark flagged waits for an individual decision; "Accept all" never waves it through.
  const clear = drafts.filter((d) => canAcceptPlacement(d, generating, true));
  async function acceptAll() {
    if (generating || all || busy !== null || !clear.length) return;
    setAll(true);
    let remaining = drafts;
    try {
      for (const [i, d] of clear.entries()) { await place(d, featureCount + i); remaining = remaining.filter((x) => x !== d); setDrafts(remaining); }
      if (remaining.length) toast.message(`${remaining.length} ${remaining.length === 1 ? "suggestion needs" : "suggestions need"} individual review or a new boundary.`);
    } catch (err) { toast.error((err as Error).message); } finally { setAll(false); }
  }
  if (!drafts.length && !generating) return null;
  const title = drafts.some((d) => d.relink) ? "Continent links — review changes" : drafts.some((d) => d.entryId) ? "Your lore on this map — review" : "Suggested places — review each";
  return (
    <div role="region" aria-label="Spark suggestions" aria-busy={generating || all || busy !== null} className="fixed inset-x-0 bottom-0 z-40 max-h-[60dvh] overflow-y-auto rounded-t-2xl border bg-popover p-4 shadow-panel md:absolute md:inset-x-auto md:bottom-3 md:right-3 md:top-auto md:w-96 md:rounded-xl">
      <div className="mb-2 grid grid-cols-[minmax(0,1fr)_auto_auto] items-center gap-2"><span className="eyebrow flex min-w-0 items-center gap-2"><Sparkles className="h-4 w-4 shrink-0 text-primary" /><span className="min-w-0">{title}</span></span>
        <Button size="sm" variant="ghost" disabled={generating || all || busy !== null || !drafts.length} onClick={() => setDrafts([])}>Dismiss all</Button>
        <Button size="sm" disabled={generating || all || busy !== null || !clear.length} onClick={acceptAll}>Accept {clear.length === drafts.length ? "all" : clear.length}</Button></div>
      {generating && <p role="status" className="mb-3 text-sm text-muted-foreground">Spark is studying the map and connected lore. Review will unlock when generation finishes.</p>}
      <ul className="space-y-2">{drafts.map((d, i) => (
        <li key={i} className={`grid grid-cols-[auto_minmax(0,1fr)_auto_auto] items-start gap-2 rounded-lg border p-2.5 text-sm ${d.warning || placementBlockReason(d) ? "border-destructive/60" : ""}`}>
          <span className="mt-0.5 grid h-5 w-5 shrink-0 place-items-center rounded-full border border-dashed border-primary text-[10px] text-primary">{i + 1}</span>
          <div className="min-w-0"><p className="font-medium">{d.name} <span className="text-xs capitalize text-muted-foreground">· {d.entryId ? `your ${d.type}` : d.kind}</span></p><p className="text-xs text-muted-foreground">{d.summary}</p>
            {d.warning && <p className="mt-1 flex items-start gap-1 text-xs text-destructive"><TriangleAlert aria-hidden className="mt-0.5 h-3.5 w-3.5 shrink-0" /><span>{d.warning}</span></p>}
            {placementBlockReason(d) && <p className="mt-1 text-xs text-destructive">{placementBlockReason(d)}</p>}</div>
          <Button size="icon" variant="ghost" aria-label={`Dismiss ${d.name}`} disabled={generating || busy !== null || all} onClick={() => setDrafts(drafts.filter((_, j) => j !== i))} className="h-11 w-11 shrink-0"><X className="h-4 w-4" /></Button>
          <Button size="icon" aria-label={`Add ${d.name}`} disabled={busy !== null || all || !canAcceptPlacement(d, generating)} onClick={() => accept(i)} className="h-11 w-11 shrink-0"><Check className="h-4 w-4" /></Button>
        </li>))}</ul>
    </div>
  );
}
