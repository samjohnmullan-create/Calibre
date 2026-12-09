// Reviewable map drafts derived from canonical lore: continents onto traced landmasses, and
// fauna/flora onto areas matching their Habitat trait. Pure; nothing is written until accepted.
import { centroid, pointInPolygon, type Pt } from "./geometry";
import { polygonArea } from "./placement";
import { clipTo } from "./clip";
import { refRange, type MapGrid } from "./map-grid";

export type DraftArea = { id: string; geometry: Pt[]; lore_entry_id: string | null; text: string };
export type DraftEntry = { id: string; name: string; type: string; properties: { key: string; value: string }[] };
export type LoreDraft = { habitatAreaId?:string; entryId?: string; name: string; type: string; x: number; y: number; summary: string; areaId?: string; geometry?: Pt[]; relink?: boolean; warning?: string };

/** Lore that is drawn as an outline rather than a pin. */
export const MAP_AREA_TYPES = ["continent", "kingdom", "region", "territory", "biome"];
/** The layer archetype an outlined lore type belongs on. */
export const areaCategory = (type: string) => (type === "continent" ? "landmass" : type === "biome" ? "biomes" : "political");

/** Reject edges escaping concave parent outlines, not merely an outside label/centroid. */
export function boundaryWithin(child: Pt[], parent: Pt[]): boolean {
  const cross = (a: Pt, b: Pt, c: Pt) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
  const onEdge = (p: Pt) => parent.some((a, i) => {
    const b = parent[(i + 1) % parent.length];
    return b && Math.abs(cross(a, b, p)) < 1e-10 && p[0] >= Math.min(a[0], b[0]) && p[0] <= Math.max(a[0], b[0]) && p[1] >= Math.min(a[1], b[1]) && p[1] <= Math.max(a[1], b[1]);
  });
  if (child.length < 3 || parent.length < 3 || child.some((p) => !pointInPolygon(p, parent) && !onEdge(p))) return false;
  return child.every((a, i) => {
    const b = child[(i + 1) % child.length];
    if (!b) return false;
    const middle: Pt = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
    if (!pointInPolygon(middle, parent) && !onEdge(middle)) return false;
    return parent.every((c, j) => {
      const d = parent[(j + 1) % parent.length];
      return d && !(cross(a, b, c) * cross(a, b, d) < 0 && cross(c, d, a) * cross(c, d, b) < 0);
    });
  });
}

/** Accept only simple, non-degenerate image-coordinate boundaries. AI output remains a draft. */
export function loreBoundary(type: string, points: Pt[], max = 60): Pt[] | undefined {
  if (!MAP_AREA_TYPES.includes(type) || points.length < 3 || points.length > max) return;
  if (points.some((p) => p.length !== 2 || p.some((v) => !Number.isFinite(v) || v < 0 || v > 1))) return;
  const ring = points.map(([x, y]): Pt => [x, y]);
  const first = ring[0], last = ring[ring.length - 1];
  if (first && last && first[0] === last[0] && first[1] === last[1]) ring.pop();
  if (ring.length < 3 || polygonArea(ring) < 0.000001) return;
  const cross = (a: Pt, b: Pt, c: Pt) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
  const onSegment = (a: Pt, b: Pt, c: Pt) => Math.abs(cross(a, b, c)) < 1e-10 && c[0] >= Math.min(a[0], b[0]) && c[0] <= Math.max(a[0], b[0]) && c[1] >= Math.min(a[1], b[1]) && c[1] <= Math.max(a[1], b[1]);
  for (let i = 0; i < ring.length; i++) {
    const a = ring[i], b = ring[(i + 1) % ring.length];
    if (!a || !b || (a[0] === b[0] && a[1] === b[1])) return;
    for (let j = i + 2; j < ring.length; j++) {
      if (i === 0 && j === ring.length - 1) continue;
      const c = ring[j], d = ring[(j + 1) % ring.length];
      if (!c || !d) return;
      // Skip clearly disjoint edges before the exact segment checks.
      if(Math.max(a[0],b[0])<Math.min(c[0],d[0])||Math.max(c[0],d[0])<Math.min(a[0],b[0])||Math.max(a[1],b[1])<Math.min(c[1],d[1])||Math.max(c[1],d[1])<Math.min(a[1],b[1]))continue;
      if ((cross(a, b, c) * cross(a, b, d) < 0 && cross(c, d, a) * cross(c, d, b) < 0)
        || onSegment(a, b, c) || onSegment(a, b, d) || onSegment(c, d, a) || onSegment(c, d, b)) return;
    }
  }
  return ring;
}

/** Habitat option -> words an area's name, type or biome kind may contain. */
export const HABITAT_WORDS: Record<string, string[]> = {
  forest: ["forest", "wood", "grove", "taiga", "jungle", "rainforest", "weald"],
  mountains: ["mountain", "peak", "alpine", "range", "crag", "highland"],
  wetlands: ["wetland", "marsh", "swamp", "bog", "fen", "mire"],
  "river / lake": ["river", "lake", "loch", "mere"],
  ocean: ["ocean", "sea", "deep"],
  coastal: ["coast", "shore", "bay", "beach", "cove"],
  desert: ["desert", "dune", "waste", "sand"],
  tundra: ["tundra", "ice", "frozen", "glacier"],
  plains: ["plain", "grassland", "steppe", "savanna", "prairie", "meadow"],
  underground: ["underground", "underdark", "cavern"],
  caves: ["cave", "cavern", "grotto"],
  farmland: ["farm", "field", "pasture", "vineyard"],
  gardens: ["garden", "orchard"],
};

const habitatsOf = (e: DraftEntry) => [...new Set(e.properties.filter(p=>p.key.trim().toLowerCase()==="habitat").flatMap(p=>p.value.split(/[,;\n]/)).map(s=>s.trim().toLowerCase()).filter(Boolean))];

export function areaMatchesHabitat(text:string,habitat:string):boolean {
 const words=(v:string)=>v.toLowerCase().normalize("NFKC").split(/[^\p{L}\p{N}]+/u).filter(Boolean);
 const hay=words(text),h=habitat.trim().toLowerCase(),terms=HABITAT_WORDS[h]??[h];
 return terms.some(term=>{const needle=words(term);return needle.length>0&&hay.some((_,i)=>needle.every((word,j)=>{const current=hay[i+j];return current===word||current===word+"s"||current===word+"es";}));});
}

/** Deterministic points spread inside a polygon (grid samples), so shared areas don't stack pins. */
export function spreadPoints(poly: Pt[], n: number): Pt[] {
  if (!poly.length || n <= 0) return [];
  const xs = poly.map((p) => p[0]), ys = poly.map((p) => p[1]);
  const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  for (let g = 4; g <= 24; g += 2) {
    const inside: Pt[] = [];
    for (let j = 0; j < g; j++) for (let i = 0; i < g; i++) {
      const p: Pt = [x0 + ((i + 0.5) / g) * (x1 - x0), y0 + ((j + 0.5) / g) * (y1 - y0)];
      if (pointInPolygon(p, poly)) inside.push(p);
    }
    if (inside.length >= n) return Array.from({ length: n }, (_, k) => inside[Math.floor(((k + 0.5) * inside.length) / n)]!);
  }
  return [];
}

/** Reviewable habitat matches. A named, more specific area wins; never write automatically. */
export function habitatDrafts(entries:DraftEntry[],areas:DraftArea[],placed:Set<string>):LoreDraft[]{
 const valid=areas.filter(a=>a.geometry.length>=3&&a.geometry.every(p=>p.length===2&&p.every(v=>Number.isFinite(v)&&v>=0&&v<=1))&&polygonArea(a.geometry)>1e-6);
 const grouped=new Map<string,{area:DraftArea;items:{e:DraftEntry;habitat:string;alternatives:number}[]}>();
 for(const e of [...entries].sort((a,b)=>a.name.localeCompare(b.name)||a.id.localeCompare(b.id))){
  if(!["fauna","flora"].includes(e.type)||placed.has(e.id))continue;
  const matches=valid.flatMap(area=>{const h=habitatsOf(e).filter(h=>areaMatchesHabitat(area.text,h));return h.length?[{area,h}]:[];}).sort((a,b)=>b.h.length-a.h.length||Number(!!b.area.lore_entry_id)-Number(!!a.area.lore_entry_id)||polygonArea(a.area.geometry)-polygonArea(b.area.geometry)||a.area.id.localeCompare(b.area.id));
  const best=matches[0];if(!best)continue;const row=grouped.get(best.area.id)??{area:best.area,items:[]};row.items.push({e,habitat:best.h.join(", "),alternatives:matches.length-1});grouped.set(best.area.id,row);
 }
 return [...grouped.values()].flatMap(({area,items})=>spreadPoints(area.geometry,items.length).map((p,i)=>({entryId:items[i]!.e.id,name:items[i]!.e.name,type:items[i]!.e.type,x:p[0],y:p[1],habitatAreaId:area.id,summary:"Habitat: "+items[i]!.habitat+" · matched "+area.text.slice(0,120)+(items[i]!.alternatives?" · "+items[i]!.alternatives+" alternative area(s)":""),warning:items[i]!.alternatives?"Several areas match; confirm this location individually.":undefined})));
}

/** A traced or drawn outline made safe to compute with: in-map, finite and with real area. Traces may touch themselves. */
export function cleanRing(points: readonly (readonly number[])[], max = 400): Pt[] | undefined {
  const ring = points.filter((p) => p.length === 2 && p.every(Number.isFinite)).slice(0, max).map(([x, y]): Pt => [Math.min(1, Math.max(0, x!)), Math.min(1, Math.max(0, y!))]);
  return ring.length >= 3 && polygonArea(ring) > 1e-6 ? ring : undefined;
}

/** Convex hull (monotone chain): a usable blob from an outline that crosses itself. */
export function hull(points: Pt[]): Pt[] {
  const pts = [...new Map(points.filter((p) => p.every(Number.isFinite)).map((p) => [p.join(), p])).values()].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  if (pts.length < 3) return pts;
  const cross = (o: Pt, a: Pt, b: Pt) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const half = (list: Pt[]) => { const out: Pt[] = []; for (const p of list) { while (out.length >= 2 && cross(out[out.length - 2]!, out[out.length - 1]!, p) <= 0) out.pop(); out.push(p); } out.pop(); return out; };
  return [...half(pts), ...half([...pts].reverse())];
}

/** A rough AI outline made usable: kept as drawn when simple, otherwise its hull. Trimming to land happens afterwards. */
export function roughBoundary(type: string, points: Pt[]): Pt[] | undefined {
  const inMap = points.filter((p) => p.length === 2 && p.every(Number.isFinite)).map(([x, y]): Pt => [Math.min(1, Math.max(0, x)), Math.min(1, Math.max(0, y))]).slice(0, 60);
  return loreBoundary(type, inMap) ?? loreBoundary(type, hull(inMap));
}

/** A point that is certainly inside the shape (the centroid of a crescent is not). */
export const interiorPoint = (geometry: Pt[]): Pt => spreadPoints(geometry, 1)[0] ?? centroid(geometry);

/**
 * Freshly traced coastlines that are not on the map yet. Land already outlined — including outlines the
 * author reshaped or divided — is never traced over, so tracing again only fills in what is missing.
 */
export function newLandOutlines(traced: Pt[][], existing: Pt[][]): Pt[][] {
  const have = existing.filter((g) => g.length >= 3).map((g) => ({ g, at: interiorPoint(g) }));
  return traced.filter((shape) => shape.length >= 3 && !have.some((h) => pointInPolygon(interiorPoint(shape), h.g) || pointInPolygon(h.at, shape)));
}

/** A numbered landmass as Spark sees it on the annotated map. */
export type LandmassMark = { n: number; id: string; geometry: Pt[]; at: Pt; cells: string; share: number; current: string | null };

/**
 * Landmasses worth asking about, largest first and numbered from 1. Pieces already drawn inside a larger
 * landmass (a continent that shares its coast with others) are not marks of their own. With `recheck`,
 * landmasses already linked are included so wrong links can be corrected.
 */
export function landmassMarks(landmasses: DraftArea[], grid: MapGrid, opts: { recheck?: boolean; max?: number; minShare?: number } = {}): LandmassMark[] {
  const shapes = landmasses.filter((a) => a.geometry.length >= 3).map((a) => ({ a, area: polygonArea(a.geometry), at: interiorPoint(a.geometry) }));
  const inside = (s: (typeof shapes)[number]) => shapes.some((o) => o !== s && o.area > s.area * 1.05 && pointInPolygon(s.at, o.a.geometry));
  const holdsLinked = (s: (typeof shapes)[number]) => shapes.some((o) => o !== s && o.a.lore_entry_id && o.area < s.area && pointInPolygon(o.at, s.a.geometry));
  return shapes.filter((s) => !inside(s) && s.area >= (opts.minShare ?? 0.0015) && (opts.recheck || (!s.a.lore_entry_id && !holdsLinked(s))))
    .sort((a, b) => b.area - a.area).slice(0, opts.max ?? 14)
    .map((s, i) => ({ n: i + 1, id: s.a.id, geometry: s.a.geometry, at: s.at, cells: refRange(grid, s.a.geometry) ?? "", share: s.area, current: s.a.lore_entry_id }));
}

/** Islands smaller than this share of the map are never offered a new continent name. */
export const MIN_CONTINENT_SHARE = 0.012;

/** What Spark read off the annotated map for one numbered landmass. */
export type ContinentMatch = { n: number; continents: { entryId: string; x: number; y: number; geometry?: Pt[] }[]; name?: string; reason?: string };

/**
 * Continent drafts from what Spark saw. One continent on a landmass links that landmass; several sharing a
 * landmass each get their own outline trimmed to its coast, leaving the traced landmass untouched; an
 * unclaimed landmass takes a proposed name. With `recheck`, only differences from the current links are drafted.
 */
export function continentDrafts(marks: LandmassMark[], continents: DraftEntry[], matches: ContinentMatch[], placed: Set<string>, opts: { recheck?: boolean; pieces?: DraftArea[] } = {}): LoreDraft[] {
  const byId = new Map(continents.filter((c) => c.type === "continent").map((c) => [c.id, c]));
  const used = new Set<string>(); const out: LoreDraft[] = [];
  const nameOf = (id: string | null) => (id ? byId.get(id)?.name : undefined);
  for (const mark of marks) {
    const match = matches.find((m) => m.n === mark.n);
    const found = (match?.continents ?? []).filter((c) => byId.has(c.entryId) && !used.has(c.entryId) && (opts.recheck || !placed.has(c.entryId)));
    found.forEach((c) => used.add(c.entryId));
    if (found.length === 1) {
      const c = byId.get(found[0]!.entryId)!;
      if (mark.current === c.id) continue;
      const was = nameOf(mark.current);
      out.push({ entryId: c.id, name: c.name, type: "continent", x: mark.at[0], y: mark.at[1], areaId: mark.id,
        summary: opts.recheck ? (was ? `Currently linked to ${was} — Spark reads this landmass as ${c.name}` : `Spark reads this landmass as ${c.name}`) : "Your continent — links this landmass",
        ...(opts.recheck ? { relink: true } : {}) });
    } else if (found.length > 1) {
      for (const f of found) {
        const c = byId.get(f.entryId)!;
        // Already drawn as its own piece of this landmass: nothing to correct.
        if (opts.recheck && (opts.pieces ?? []).some((p) => p.lore_entry_id === c.id && p.id !== mark.id && pointInPolygon(interiorPoint(p.geometry), mark.geometry))) continue;
        const geometry = f.geometry ? clipTo(f.geometry, mark.geometry) : undefined;
        const at = geometry ? interiorPoint(geometry) : pointInPolygon([f.x, f.y], mark.geometry) ? [f.x, f.y] as Pt : mark.at;
        out.push({ entryId: c.id, name: c.name, type: "continent", x: at[0], y: at[1],
          summary: geometry ? `Shares a landmass with ${found.filter((o) => o !== f).map((o) => byId.get(o.entryId)!.name).join(" and ")} — proposed outline, coast unchanged` : "Proposed location only — no usable outline found",
          ...(geometry ? { geometry } : {}), ...(opts.recheck ? { relink: true } : {}) });
      }
    } else if (!opts.recheck && !mark.current && match?.name && mark.share >= MIN_CONTINENT_SHARE) {
      out.push({ name: match.name, type: "continent", x: mark.at[0], y: mark.at[1], areaId: mark.id, summary: "Proposed name — creates a continent entry" });
    }
  }
  return out;
}
