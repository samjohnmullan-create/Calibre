import { Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { BookOpen, History, MapPin, Quote } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useEntryFeatures, useLoreIndex, useMaps, useRelationships, type LoreEntry } from "@/lib/ek/api";
import { fmtDays, fmtDist, footprint, lengthKm, spanOf } from "@/lib/ek/distance";
import { enclosingAreas, placementVerb } from "@/lib/ek/token";
import { chapterRoles, historyFor, mentionSnippet, publicMentionText } from "@/lib/ek/entry-points";
import { relLabel } from "@/lib/ek/lore-types";
import { mapGrid, refRange } from "@/lib/ek/map-grid";

/** Every way into this entry from the rest of the world — atlas, writing, history and other lore. All derived live. */
export function EntryPoints({ projectId, entry, name, type, includeMaps=true }: { projectId: string; entry: Pick<LoreEntry, "id" | "start_year" | "end_year">; name: string; type: string; includeMaps?:boolean }) {
  return (
    <section aria-label="Where it appears" className="scroll-mt-20 space-y-6">
      {includeMaps&&<EntryAtlasFacts projectId={projectId} entryId={entry.id} type={type} />}
      <InWriting projectId={projectId} entryId={entry.id} />
      <InHistory projectId={projectId} entry={entry} type={type} />
      <MentionedIn projectId={projectId} entryId={entry.id} name={name} />
    </section>
  );
}

function Heading({ icon: Icon, children }: { icon: typeof MapPin; children: React.ReactNode }) {
  return <p className="eyebrow inline-flex items-center gap-1.5"><Icon className="h-3.5 w-3.5" />{children}</p>;
}

export function EntryAtlasFacts({ projectId, entryId, type }: { projectId: string; entryId: string; type: string }) {
  const featuresQuery = useEntryFeatures(entryId);
  const mapsQuery = useMaps(projectId);
  const maps=mapsQuery.data??[];
  const feats=(featuresQuery.data??[]).filter(f=>maps.some(m=>m.id===f.map_id));
  const { data: lore = [] } = useLoreIndex(projectId);
  const mapIds = [...new Set(feats.filter((f) => f.kind === "marker").map((f) => f.map_id))];
  const { data: areas = [] } = useQuery({
    queryKey: ["enclosingAreas", entryId, mapIds.join(",")], enabled: mapIds.length > 0,
    queryFn: async () => { const { data, error } = await supabase.from("map_features").select("id,map_id,kind,geometry,lore_entry_id,label").in("map_id", mapIds).eq("kind", "area"); if (error) throw error; return (data ?? []) as unknown as { id: string; map_id: string; kind: string; geometry: [number, number][]; lore_entry_id: string | null; label: string | null }[]; },
  });
  const linkedMap = maps.filter((m) => m.lore_entry_id === entryId);
  if(featuresQuery.isError||mapsQuery.isError)return <p role="alert" className="text-sm text-muted-foreground">Atlas links could not be loaded.</p>;
  if(featuresQuery.isPending||mapsQuery.isPending)return <p role="status" className="text-sm text-muted-foreground">Loading Atlas links…</p>;
  if (!feats.length && !linkedMap.length) return <div><Heading icon={MapPin}>On the atlas</Heading><p className="mt-2 text-sm text-muted-foreground">Not placed on a map yet — open a map, add a marker or area and link it to this entry.</p></div>;
  const placeOf = (f: (typeof feats)[number]) => {
    if (f.kind !== "marker") return null;
    const hit = enclosingAreas(f.geometry[0] as [number, number], areas.filter((a) => a.map_id === f.map_id && a.lore_entry_id !== entryId && (a.lore_entry_id || a.label)))[0];
    return hit ? (lore.find((e) => e.id === hit.lore_entry_id)?.name ?? hit.label) : null;
  };
  const places = [...new Set(feats.map(placeOf).filter((x): x is string => !!x))];
  /** Where to look on that map's reference grid: a pin's square, or the span an area or route covers. */
  const squares = (f: (typeof feats)[number], m: (typeof maps)[number] | undefined) => (m?.width && m.height ? refRange(mapGrid(m.width, m.height), (f.kind === "marker" ? f.geometry.slice(0, 1) : f.geometry) as [number, number][]) : null);
  const ratio = (m: (typeof maps)[number]) => (m.width && m.height ? m.height / m.width : 1);
  const sizes = feats.filter((f) => f.kind === "area").map((f) => {
    const m = maps.find((x) => x.id === f.map_id); const span = m ? spanOf(m.id, maps) : null;
    const fp = m && span ? footprint(f.geometry as [number, number][], span, ratio(m)) : null;
    return fp ? { id: f.id, map: m!.name, fp } : null;
  }).filter((x): x is NonNullable<typeof x> => !!x);
  const lengths = feats.filter((f) => f.kind === "line" && f.geometry.length > 1).map((f) => {
    const m = maps.find((x) => x.id === f.map_id); const span = m ? spanOf(m.id, maps) : null;
    return m && span ? { id: f.id, map: m.name, km: lengthKm(f.geometry as [number, number][], span, ratio(m)) } : null;
  }).filter((x): x is NonNullable<typeof x> => !!x);
  return (
    <div>
      <Heading icon={MapPin}>On the atlas</Heading>
      <p className="mt-2 text-xs text-muted-foreground">Live map references and approximate map-derived measurements. A map placement or enclosing shape is not automatically a canonical containment or political relationship.</p>
      {lengths.map(({ id, map, km }) => <p key={id} className="mt-2 text-sm"><span className="text-muted-foreground">Length on {map}: </span>{fmtDist(km)} · about {fmtDays(km / 30)} on foot</p>)}
      {places.length > 0 && <p className="mt-2 text-sm"><span className="text-muted-foreground">{placementVerb(type)} </span>{places.join(", ")}</p>}
      {sizes.map(({ id, map, fp }) => <p key={id} className="mt-2 text-sm"><span className="text-muted-foreground">Size on {map}: </span>{fmtDist(fp.widthKm)} × {fmtDist(fp.heightKm)} · ~{Math.round(fp.areaKm2).toLocaleString()} km² · about {fmtDays(fp.footDays)} to cross on foot</p>)}
      <ul className="mt-2 space-y-1">
        {linkedMap.map((m) => <li key={m.id}><Link to="/p/$projectId/atlas/$mapId" params={{ projectId, mapId: m.id }} className="inline-flex items-center gap-1.5 text-sm text-primary hover:underline"><MapPin className="h-3.5 w-3.5" />Open the {m.name} map</Link></li>)}
        {feats.map((f) => { const m = maps.find((x) => x.id === f.map_id); const place = placeOf(f); return (
          <li key={f.id}><Link to="/p/$projectId/atlas/$mapId" params={{ projectId, mapId: f.map_id }} search={{ focus: f.id }} className="inline-flex items-center gap-1.5 text-sm text-primary hover:underline"><MapPin className="h-3.5 w-3.5" />Fly to {f.kind === "marker" ? "pin" : f.kind === "area" ? "area" : "route"}{place ? ` in ${place}` : ""} on {m?.name ?? "map"}</Link>{squares(f, m) && <span className="ml-1.5 text-xs tabular-nums text-muted-foreground" title="Square on the map's reference grid">· grid {squares(f, m)}</span>}</li>); })}
      </ul>
    </div>
  );
}

function InWriting({ projectId, entryId }: { projectId: string; entryId: string }) {
  const { data } = useQuery({
    queryKey: ["entry-chapters", entryId],
    queryFn: async () => {
      const { data: chapters, error } = await supabase.from("chapters").select("id,title,manuscript_id,word_count,sort_order,pov_character_id,location_id,mentions")
        .eq("project_id", projectId).or(`pov_character_id.eq.${entryId},location_id.eq.${entryId},mentions.cs.{${entryId}}`).order("sort_order").limit(60);
      if (error) throw error;
      const ids = [...new Set((chapters ?? []).map((c) => c.manuscript_id))];
      const { data: books } = ids.length ? await supabase.from("manuscripts").select("id,title,sort_order").in("id", ids) : { data: [] };
      return { chapters: chapters ?? [], books: books ?? [] };
    },
  });
  const chapters = data?.chapters ?? [];
  if (!data) return null;
  return (
    <div>
      <Heading icon={BookOpen}>In your writing</Heading>
      {chapters.length === 0 ? <p className="mt-2 text-sm text-muted-foreground">Not in any chapter yet — set it as a chapter's point of view or setting, or @mention it while writing.</p> :
        <ul className="mt-2 space-y-2">{[...data.books].sort((a, b) => a.sort_order - b.sort_order).map((b) => <li key={b.id}>
          <p className="text-xs text-muted-foreground">{b.title}</p>
          <ul className="mt-1 space-y-1">{chapters.filter((c) => c.manuscript_id === b.id).map((c) => <li key={c.id} className="flex flex-wrap items-center gap-1.5 text-sm">
            <Link to="/p/$projectId/write" params={{ projectId }} search={{ book: b.id, chapter: c.id }} className="text-primary hover:underline">{c.title || "Untitled chapter"}</Link>
            {chapterRoles(c, entryId).map((r) => <span key={r} className="rounded-full border px-1.5 text-[11px] text-muted-foreground">{r}</span>)}
            <span className="text-xs text-muted-foreground">{c.word_count.toLocaleString()} words</span>
          </li>)}</ul>
        </li>)}</ul>}
    </div>
  );
}

function InHistory({ projectId, entry, type }: { projectId: string; entry: Pick<LoreEntry, "id" | "start_year" | "end_year">; type: string }) {
  const { data: rels = [] } = useRelationships(projectId);
  const { data: lore = [] } = useLoreIndex(projectId);
  const events = historyFor(entry.id, rels, lore);
  const years = (s: number | null, e: number | null) => (s === null ? "Undated" : e !== null && e !== s ? `${s}–${e}` : String(s));
  if (type !== "event" && events.length === 0) return <div><Heading icon={History}>In history</Heading><p className="mt-2 text-sm text-muted-foreground">No events linked yet — add a relationship such as “participated in” or “site of” to an event.</p></div>;
  return (
    <div>
      <Heading icon={History}>In history</Heading>
      {type === "event" && <p className="mt-2 text-sm"><span className="text-muted-foreground">On the timeline: </span>{years(entry.start_year, entry.end_year)} · <Link to="/p/$projectId/timeline" params={{ projectId }} className="text-primary hover:underline">Open timeline</Link></p>}
      {events.length > 0 && <ul className="mt-2 space-y-1">{events.map(({ event, rel, incoming }) => <li key={event.id} className="flex flex-wrap items-baseline gap-1.5 text-sm">
        <span className="w-16 shrink-0 tabular-nums text-xs text-muted-foreground">{years(event.start_year, event.end_year)}</span>
        <span className="text-muted-foreground">{relLabel(rel.rel_type, incoming)}</span>
        <Link to="/p/$projectId/lore/$entryId" params={{ projectId, entryId: event.id }} className="text-primary hover:underline">{event.name}</Link>
      </li>)}</ul>}
    </div>
  );
}

function MentionedIn({ projectId, entryId, name }: { projectId: string; entryId: string; name: string }) {
  const { data = [] } = useQuery({
    queryKey: ["backlink-context", entryId],
    queryFn: async () => { const { data: rows, error } = await supabase.from("lore_entries").select("id,name,type,body").contains("mentions", [entryId]).limit(40); if (error) throw error; return (rows ?? []).map((r) => ({ id: r.id, name: r.name, text: publicMentionText(r.body) })); },
  });
  if (!data.length) return <div><Heading icon={Quote}>Mentioned in</Heading><p className="mt-2 text-sm text-muted-foreground">No other entry links here yet — type @{name || "its name"} in any entry to link it.</p></div>;
  return (
    <div>
      <Heading icon={Quote}>Mentioned in</Heading>
      <ul className="mt-2 space-y-2">{data.map((b) => { const snip = mentionSnippet(b.text, [name]); return <li key={b.id} className="text-sm">
        <Link to="/p/$projectId/lore/$entryId" params={{ projectId, entryId: b.id }} className="font-medium hover:text-primary">{b.name}</Link>
        {snip && <p className="mt-0.5 border-l-2 pl-2 text-xs italic text-muted-foreground">{snip}</p>}
      </li>; })}</ul>
    </div>
  );
}
