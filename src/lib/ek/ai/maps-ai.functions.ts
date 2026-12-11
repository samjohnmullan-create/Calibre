import { createServerFn } from "@tanstack/react-start";
import { effortFor, modelFor } from "@/lib/ek/spark-modes";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import type { StyleRules } from "@/lib/ek/map-styles";
import { z } from "zod";
import { cleanRing, MAP_AREA_TYPES, roughBoundary } from "@/lib/ek/lore-drafts";
import { pointInPolygon, type Pt } from "@/lib/ek/geometry";
import {scopedAtlasLore,validSparkPoint,validatedSparkRoute} from "@/lib/ek/atlas-spark-validation";
import { resolveGridPoint } from "@/lib/ek/map-grid";

const checkImage = (u: unknown) => typeof u === "string" && u.startsWith("data:image/") && u.length < 3_000_000;

/** Study an imported map and write a strict style rulebook that copies its look. */
export const deriveStyle = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { mapId: string; imageDataUrl: string }) => { if (!checkImage(d.imageDataUrl)) throw new Error("Bad image"); return d; })
  .handler(async ({ data, context }) => {
    const {editableSparkMap}=await import("./map-context.server");
    const map=await editableSparkMap(context.supabase,data.mapId);
    if(!map)return {ok:false as const,error:"Map unavailable or editor access required."};
    return (await import("./coins.server")).charged(context.userId, "text", async(mode)=>{
    const { runStructured, GatewayError } = await import("./seed.server");
    const schema = z.object({
      palette: z.object({ land: z.string(), water: z.string(), ink: z.string(), accent: z.string(), paper: z.string() }),
      linework: z.string(), terrain: z.string(), texture: z.string(), view: z.string(), forbidden: z.array(z.string()), notes: z.string(),
    });
    try {
      const r = await runStructured(schema,
        "You are a cartography art director. Describe the attached map's visual style as a strict, reproducible rulebook so another artist could draw matching maps. " +
        "Palette: hex colours sampled from the image. Linework, terrain (how each terrain type is symbolised), texture/lighting, view: one or two precise sentences each. " +
        "Forbidden: 4-6 things that would break this style (always include 'any text, letters or labels'). Notes: anything else distinctive.",
        `Map name: ${map.name}`, data.imageDataUrl, modelFor("vision", mode), effortFor(mode));
      const rules: StyleRules = { ...r, typography: "none" };
      return { ok: true as const, rules };
    } catch (e) { return { ok: false as const, error: e instanceof GatewayError ? e.message : "Couldn't study that map." }; }
    });
  });

/** After generation, propose places visible on the new map, as drafts for review. */
export const suggestPlaces = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { mapId: string; imageDataUrl: string; existing: string[] }) => { if (!checkImage(d.imageDataUrl)) throw new Error("Bad image"); return { ...d, existing: (d.existing ?? []).slice(0, 60) }; })
  .handler(async ({ data, context }) => {
    const {editableSparkMap}=await import("./map-context.server");
    const map=await editableSparkMap(context.supabase,data.mapId);
    if(!map)return {ok:false as const,error:"Map unavailable or editor access required."};
    return (await import("./coins.server")).charged(context.userId, "text", async(mode)=>{
    const { data: nameRows,error:nameError } = await context.supabase.from("lore_entries").select("name,realm_id,is_secret,properties").eq("project_id", map.project_id).eq("is_secret",false).limit(200);
    if(nameError)return {ok:false as const,error:"Could not read map lore."};const names=scopedAtlasLore(nameRows??[],map.realm_id).slice(0,80);
    const { runStructured, GatewayError } = await import("./seed.server");
    const schema = z.object({ places: z.array(z.object({ name: z.string(), kind: z.enum(["town", "poi", "district", "landmark"]), x: z.number(), y: z.number(), summary: z.string() })) });
    try {
      const r = await runStructured(schema,
        "You annotate fictional maps. Look at the image and propose 4-8 places clearly visible on it (settlements, districts, ruins, bridges, temples, landmarks). " +
        "x and y are the place's position as fractions of image width and height (0 = left/top, 1 = right/bottom) — place them precisely on the visible feature. Invent fitting names in the world's style; never reuse existing names. Summary: one sentence.",
        `Map: ${map.name} (${map.scale}). Already placed here: ${data.existing.join(", ") || "nothing"}. Existing lore names: ${(names ?? []).map((n) => n.name).join(", ")}`, data.imageDataUrl, modelFor("vision", mode), effortFor(mode));
      return { ok: true as const, places: r.places.filter((p) => p.x >= 0 && p.x <= 1 && p.y >= 0 && p.y <= 1).slice(0, 8) };
    } catch (e) { return { ok: false as const, error: e instanceof GatewayError ? e.message : "Couldn't study the map." }; }
    });
  });

const gridInput = z.object({ cols: z.number().int().min(1).max(26), rows: z.number().int().min(1).max(26) });
const ring = z.array(z.tuple([z.number(), z.number()])).min(3).max(400);
const imageInput = z.string().refine(checkImage, "Bad image");
const placeInput = z.object({
  mapId: z.string().uuid(), imageDataUrl: imageInput, grid: gridInput,
  entryIds: z.array(z.string().uuid()).max(200),
  /** Outlined places already on the map (confirmed) or only proposed in this review (not confirmed). */
  parents: z.array(z.object({ entryId: z.string().uuid(), geometry: ring, confirmed: z.boolean() })).max(60).default([]),
  /** Traced coastlines, so borders can follow the land instead of an estimate. */
  land: z.array(ring).max(24).default([]),
  placed: z.array(z.object({ name: z.string().max(80), type: z.string().max(40), cells: z.string().max(12) })).max(60).default([]),
});

/** Existing lore becomes reviewable pins or independent boundaries; never canonical lore copies. */
export const placeExistingLore = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => { const v = placeInput.parse(d); return { ...v, entryIds: [...new Set(v.entryIds)].slice(0, 40) }; })
  .handler(async ({ data, context }) => {
    const {editableSparkMap}=await import("./map-context.server");
    const map=await editableSparkMap(context.supabase,data.mapId);
    if(!map)return {ok:false as const,error:"Map unavailable or editor access required."};
    return (await import("./coins.server")).charged(context.userId, "text", async(mode)=>{
    if (!data.entryIds.length) return { ok: true as const, places: [] };
    const { data: rows, error } = await context.supabase.from("lore_entries").select("id, name, type, summary, properties, realm_id, is_secret").eq("project_id", map.project_id).eq("is_secret",false).in("id", data.entryIds);
    if (error) return { ok: false as const, error: "Couldn't read your places." };
    const entries = scopedAtlasLore(rows??[],map.realm_id);
    if (!entries.length) return { ok: true as const, places: [] };
    const { runStructured, GatewayError } = await import("./seed.server");
    const { readLatitudes, geoFacts, mapReadingGuide, REAL_WORLD_NOTE } = await import("./map-context.server");
    const { data: links, error: linkError } = await context.supabase.from("entity_relationships").select("source_id, target_id").eq("project_id", map.project_id).eq("rel_type", "located_within").in("source_id", data.entryIds);
    if (linkError) return { ok: false as const, error: "Couldn't read your place relationships." };
    const parents = data.parents.flatMap((a) => { const geometry = cleanRing(a.geometry); return geometry ? [{ ...a, geometry }] : []; });
    const parentIds = [...new Set([...(links ?? []).map((l) => l.target_id), ...parents.map((a) => a.entryId)])].filter((id) => !entries.some((e) => e.id === id));
    const { data: parentRows } = parentIds.length ? await context.supabase.from("lore_entries").select("id, name, type, realm_id, is_secret, properties").eq("project_id", map.project_id).eq("is_secret",false).in("id", parentIds) : { data: [] };
    const nameOf = (id: string) => entries.find((e) => e.id === id)?.name ?? scopedAtlasLore(parentRows??[],map.realm_id).find((e) => e.id === id)?.name;
    const parentOf = (id: string) => (links ?? []).filter((l) => l.source_id === id).map((l) => l.target_id);
    const latitudes = await readLatitudes(context.supabase, map.project_id, map.id);
    const schema = z.object({ places: z.array(z.object({ ref: z.number(), cell: z.string(), x: z.number(), y: z.number(), reason: z.string(), outline: z.array(z.object({ x: z.number(), y: z.number() })) })).max(40) });
    const list = entries.map((e, i) => {
      const within = parentOf(e.id).map(nameOf).filter(Boolean);
      const facts = geoFacts(e.properties);
      return `${i + 1}. ${e.name} (${e.type})${within.length ? ` — lies within ${within.join(", ")}` : ""}${e.summary ? ` — ${String(e.summary).slice(0, 160)}` : ""}${facts ? ` [${facts}]` : ""}`;
    }).join("\n");
    const tagged = parents.flatMap((a) => { const name = nameOf(a.entryId); return name ? [`${name}${a.confirmed ? "" : " (proposed, not yet confirmed)"}`] : []; });
    try {
      const r = await runStructured(schema,
        "You place an author's existing places onto their map image, as proposals the author will review. " + REAL_WORLD_NOTE + " " +
        "For each numbered place choose the spot that best fits everything known about it: a town symbol for settlements, mountains for peaks, forest for woods, a harbour for ports, and the right continent, coast, latitude and neighbours for countries and regions. " +
        "cell: the grid square containing the place (its centre for an outlined place). x and y: the point as fractions of image width and height. " +
        "For continents, kingdoms/states, regions, territories and biomes also return outline: a rough polygon of 6–16 {x,y} points drawn generously around the whole extent. It will be trimmed to the coast and to its parent afterwards, so favour full coverage over a tight fit, and let neighbours meet along natural divides (ranges, rivers, isthmuses). For every other type outline is empty. " +
        "Outlines tagged on the image with a name show where that place already is: anything that lies within it belongs inside that outline. A tag marked proposed is only a suggestion — if the artwork plainly shows the place elsewhere, put it where it truly belongs and say so in the reason. " +
        "Include each place that fits this map's scale and subject; skip ones that do not belong on it. Never invent places, names or ownership. reason: a few words on why that spot.",
        `Map: ${map.name} (${map.scale}).\n${mapReadingGuide(data.grid, latitudes)}\nPlaces to position:\n${list}\nTagged on the image: ${tagged.join("; ") || "nothing"}\nAlready on this map: ${data.placed.map((p) => `${p.name} (${p.type}) at ${p.cells}`).join("; ") || "nothing"}`,
        data.imageDataUrl, modelFor("vision", mode), effortFor(mode));
      const { clipTo, cutOut } = await import("@/lib/ek/clip");
      const land = data.land.flatMap((g) => { const geometry = cleanRing(g); return geometry ? [geometry] : []; });
      const seen = new Set<string>(); const drawn: { key: string; geometry: Pt[] }[] = [];
      const places = r.places.flatMap((p) => {
        const e = Number.isInteger(p.ref) ? entries[p.ref - 1] : undefined;
        const at = resolveGridPoint(data.grid, p.cell, p.x, p.y);
        if (!e || !at || seen.has(e.id)) return [];
        seen.add(e.id);
        const area = MAP_AREA_TYPES.includes(e.type);
        let geometry = area ? roughBoundary(e.type, p.outline.map((v): Pt => [v.x, v.y])) : undefined;
        const parent = parents.find((a) => !!nameOf(a.entryId)&&parentOf(e.id).includes(a.entryId));
        const parentName = parent ? nameOf(parent.entryId) ?? "its parent" : "";
        let warning: string | undefined;
        if (parent && !pointInPolygon(at, parent.geometry)) {
          // A confirmed parent is authoritative; a proposed one never locks its contents in.
          warning = parent.confirmed ? `Spark put this outside ${parentName}, where your lore says it lies — check the spot.` : `Outside the proposed outline of ${parentName} — review both before accepting.`;
          if (parent.confirmed) geometry = undefined;
        } else if (geometry) {
          const within = parent?.geometry ?? (e.type === "continent" ? undefined : land.find((g) => pointInPolygon(at, g)));
          if (within) geometry = clipTo(geometry, within);
        }
        if (geometry) {
          // Sibling borders meet rather than overlap.
          const key = `${e.type}:${parent?.entryId ?? ""}`;
          geometry = cutOut(geometry, drawn.filter((d) => d.key === key).map((d) => d.geometry));
          drawn.push({ key, geometry });
        }
        const reason = p.reason.trim().slice(0, 130);
        return [{ entryId: e.id, name: e.name, type: e.type, x: at[0], y: at[1],
          summary: area ? (geometry ? `Proposed boundary${parent && !warning ? ` inside ${parentName}` : ""}${reason ? ` — ${reason}` : ""}` : "Proposed location only — no usable boundary found") : reason || "Proposed location",
          ...(geometry ? { geometry } : {}), ...(warning ? { warning } : {}) }];
      });
      return { ok: true as const, places };
    } catch (e) { return { ok: false as const, error: e instanceof GatewayError ? e.message : "Couldn't study the map." }; }
    });
  });

/** Trace a route across the map image between the user's points, following terrain sensibly. */
export const traceRoute = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { mapId: string; imageDataUrl: string; points: [number, number][]; routeHint: string; water: boolean }) => {
    if (!checkImage(d.imageDataUrl)) throw new Error("Bad image");
    if (!Array.isArray(d.points) || d.points.length < 2 || d.points.length > 40 || !d.points.every(validSparkPoint)) throw new Error("A route needs 2–40 points");
    return { ...d, routeHint: String(d.routeHint).slice(0, 200), points: d.points.map(([x, y]) => [Number(x), Number(y)] as [number, number]) };
  })
  .handler(async ({ data, context }) => {
    const {editableSparkMap}=await import("./map-context.server");
    const map=await editableSparkMap(context.supabase,data.mapId);
    if(!map)return {ok:false as const,error:"Map unavailable or editor access required."};
    return (await import("./coins.server")).charged(context.userId, "text", async(mode)=>{
    const { runStructured, GatewayError } = await import("./seed.server");
    const schema = z.object({ points: z.array(z.object({ x: z.number(), y: z.number() })) });
    const fmt = (p: [number, number]) => `(${p[0].toFixed(3)}, ${p[1].toFixed(3)})`;
    try {
      const r = await runStructured(schema,
        "You are a cartographer plotting a believable route on a fictional map image. Coordinates are fractions of image width/height (0,0 = top-left). " +
        "Return 8-40 points forming the route in order. It MUST start exactly at the first given point, end exactly at the last, and pass through every given waypoint in order. " +
        (data.water
          ? "This is a water route: stay entirely on sea, lake or navigable river; hug coasts where sensible and round headlands; never cross land."
          : "This is a land route: follow valleys, coasts and passes; avoid crossing mountains, open water and dense swamp; cross rivers at narrow points or fords; gentle natural curves, no zig-zags."),
        `Map: ${map.name} (${map.scale}). Route type: ${data.routeHint}. Given points in order: ${data.points.map(fmt).join(" → ")}`, data.imageDataUrl, modelFor("vision", mode), effortFor(mode));
      const pts=validatedSparkRoute(r.points.map(p=>[p.x,p.y]),data.points);
      if(!pts)return {ok:false as const,error:"Spark could not retain every route waypoint in order. The original route is unchanged; try the terrain planner."};
      return {ok:true as const,points:pts};
    } catch (e) { return { ok: false as const, error: e instanceof GatewayError ? e.message : "Couldn't trace the route." }; }
    });
  });

const matchInput = z.object({
  mapId: z.string().uuid(), imageDataUrl: imageInput, grid: gridInput,
  marks: z.array(z.object({ n: z.number().int().min(1).max(24), cells: z.string().max(12), share: z.number().min(0).max(1) })).min(1).max(24),
  entryIds: z.array(z.string().uuid()).max(60),
  wantNames: z.boolean(),
  placed: z.array(z.object({ name: z.string().max(80), cells: z.string().max(12) })).max(40).default([]),
});

/**
 * Read which of the author's continents each numbered landmass shows. Size order is never used: a
 * landmass may hold one continent, several that share its coast, or none. Drafts only.
 */
export const matchContinents = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => matchInput.parse(d))
  .handler(async ({ data, context }) => {
    const {editableSparkMap}=await import("./map-context.server");
    const map=await editableSparkMap(context.supabase,data.mapId);
    if(!map)return {ok:false as const,error:"Map unavailable or editor access required."};
    return (await import("./coins.server")).charged(context.userId, "quick", async(mode)=>{
    const ids = [...new Set(data.entryIds)];
    const { data: rows, error } = ids.length
      ? await context.supabase.from("lore_entries").select("id, name, summary, properties, realm_id, is_secret").eq("project_id", map.project_id).eq("is_secret",false).eq("type", "continent").in("id", ids)
      : { data: [], error: null };
    if (error) return { ok: false as const, error: "Couldn't read your continents." };
    const continents = scopedAtlasLore(rows??[],map.realm_id);
    if (!continents.length && !data.wantNames) return { ok: true as const, matches: [] };
    const { data: inside } = continents.length
      ? await context.supabase.from("entity_relationships").select("source_id, target_id").eq("project_id", map.project_id).eq("rel_type", "located_within").in("target_id", continents.map((c) => c.id)).limit(200)
      : { data: [] };
    const insideIds = [...new Set((inside ?? []).map((l) => l.source_id))].slice(0, 120);
    const { data: insideRows } = insideIds.length ? await context.supabase.from("lore_entries").select("id, name, type, realm_id, is_secret, properties").eq("project_id", map.project_id).eq("is_secret",false).in("id", insideIds) : { data: [] };
    const {data:toneRows,error:toneError}=await context.supabase.from("lore_entries").select("name,type,realm_id,is_secret,properties").eq("project_id",map.project_id).eq("is_secret",false).limit(200);
    if(toneError)return {ok:false as const,error:"Could not read map naming context."};const tone=scopedAtlasLore(toneRows??[],map.realm_id).slice(0,80);
    const { runStructured, GatewayError } = await import("./seed.server");
    const { readLatitudes, geoFacts, mapReadingGuide, REAL_WORLD_NOTE } = await import("./map-context.server");
    const latitudes = await readLatitudes(context.supabase, map.project_id, map.id);
    const list = continents.map((c, i) => {
      const holds = (inside ?? []).filter((l) => l.target_id === c.id).map((l) => scopedAtlasLore(insideRows??[],map.realm_id).find((e) => e.id === l.source_id)).filter((e): e is NonNullable<typeof e> => !!e).slice(0, 10).map((e) => `${e.name} (${e.type})`);
      const facts = geoFacts(c.properties);
      return `${i + 1}. ${c.name}${c.summary ? ` — ${String(c.summary).slice(0, 220)}` : ""}${facts ? ` [${facts}]` : ""}${holds.length ? ` Contains: ${holds.join(", ")}.` : ""}`;
    }).join("\n");
    const schema = z.object({ landmasses: z.array(z.object({
      n: z.number(), name: z.string(), reason: z.string(),
      continents: z.array(z.object({ ref: z.number(), cell: z.string(), x: z.number(), y: z.number(), outline: z.array(z.object({ x: z.number(), y: z.number() })) })),
    })).max(24) });
    try {
      const r = await runStructured(schema,
        "You identify which continents a map shows, for an author's worldbuilding atlas. " + REAL_WORLD_NOTE + " " +
        "Landmasses traced from the coastline are outlined in magenta and numbered L1, L2… on the image. For each numbered landmass, decide which of the author's continents it is, judging by shape, position, relative size, latitude and climate, what the lore says about it (north, south, east, west, frozen, desert, island, largest, smallest…), and the places known to lie within each continent. " +
        "Rules: a continent appears at most once. Never pair by size order alone, and never force a match — leave continents empty when none plausibly fits. " +
        "Several continents may share ONE landmass when they are joined by land. Then list every one of them under that landmass and give each an outline: 6–14 {x,y} points drawn generously around that continent's part (it may spill over the sea; it is trimmed to the coast afterwards), meeting its neighbours along the natural divide such as a mountain range, isthmus, river or narrowest neck. When a landmass is exactly one continent, outline is empty. " +
        "cell is the grid square at the heart of that continent and x, y the same point as fractions of image width and height. " +
        (data.wantNames ? "For a continent-sized landmass that matches none of the author's continents, propose one new name in the style of the world's existing names (1–3 words, never an existing name); leave name empty for small islands and for matched landmasses. " : "Always leave name empty. ") +
        "reason: a few words.",
        `Map: ${map.name} (${map.scale}).\n${mapReadingGuide(data.grid, latitudes)}\nNumbered landmasses: ${data.marks.map((m) => `L${m.n} spans ${m.cells || "?"}, ${(m.share * 100).toFixed(1)}% of the map`).join("; ")}\nAuthor's continents:\n${list || "none written yet"}\nAlready identified on this map: ${data.placed.map((p) => `${p.name} at ${p.cells}`).join("; ") || "nothing"}\nExisting names, for style only: ${(tone ?? []).map((e) => e.name).join(", ")}`,
        data.imageDataUrl, modelFor("continents", mode), effortFor(mode));
      const taken = new Set((tone ?? []).map((e) => e.name.toLowerCase())); const used = new Set<string>(); const numbers = new Set<number>();
      const matches = r.landmasses.flatMap((l) => {
        if (!data.marks.some((m) => m.n === l.n) || numbers.has(l.n)) return [];
        numbers.add(l.n);
        const found = l.continents.flatMap((c) => {
          const entry = Number.isInteger(c.ref) ? continents[c.ref - 1] : undefined;
          if (!entry || used.has(entry.id)) return [];
          const at = resolveGridPoint(data.grid, c.cell, c.x, c.y);
          if(!at)return [];
          used.add(entry.id);
          const geometry = roughBoundary("continent", c.outline.map((v): Pt => [v.x, v.y]));
          return [{ entryId: entry.id, x: at[0], y: at[1], ...(geometry ? { geometry } : {}) }];
        });
        const name = l.name.trim().slice(0, 60);
        return [{ n: l.n, continents: found, reason: l.reason.trim().slice(0, 160), ...(data.wantNames && !found.length && name && !taken.has(name.toLowerCase()) ? { name } : {}) }];
      });
      return { ok: true as const, matches };
    } catch (e) { return { ok: false as const, error: e instanceof GatewayError ? e.message : "Couldn't read the continents on this map." }; }
    });
  });
