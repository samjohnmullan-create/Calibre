import type { clientFromRequest } from "./user-client.server";
import { pointInPolygon, type Pt } from "../geometry";
import { readAllPages } from "../pagination";
import { stampInfo, type StampGroup } from "../atlas-stamps";
import { stampRotation } from "../marker-editing";

type Db = NonNullable<Awaited<ReturnType<typeof clientFromRequest>>>["supabase"];
type Crop = { x0: number; y0: number; x1: number; y1: number };
type Placement = { geometry: unknown; style: unknown; layer_id: string | null };
const whole = { x0: 0, y0: 0, x1: 1, y1: 1 };
const prefixes: Record<StampGroup, string> = {
  terrain: "",
  satellite: "Satellite / ",
  biomes: "Biome / ",
  fantasy: "Fantasy / ",
  structures: "Structure / ",
  water: "Water / ",
};

// Never include user marker labels, notes, lore or image paths in the guide.
// Coordinates use the same crop (including padding) as the generator's image.
export async function terrainStampPrompt(
  db: Db,
  projectId: string,
  mapId: string,
  crop: Crop = whole,
  ring?: Pt[],
) {
  const { x0, y0, x1, y1 } = crop;
  if (![x0, y0, x1, y1].every(Number.isFinite) || x1 <= x0 || y1 <= y0)
    throw Error("Invalid map stamp crop.");
  const rows = await readAllPages<Placement>(async (offset, size) => {
    const result = await db
      .from("map_features")
      .select("geometry,style,layer_id")
      .eq("project_id", projectId)
      .eq("map_id", mapId)
      .eq("kind", "marker")
      .eq("is_secret", false)
      .is("lore_entry_id", null)
      .is("valid_from", null)
      .is("valid_to", null)
      .like("style->>icon", "terrain-%")
      .order("id")
      .range(offset, offset + size - 1);
    if (result.error || !result.data) throw Error("Could not read placed map stamps.");
    return result.data;
  });
  if (!rows.length) return "";
  const layers = await db
    .from("overlay_layers")
    .select("id,category,visible")
    .eq("project_id", projectId);
  if (layers.error || !layers.data) throw Error("Could not verify map stamp visibility.");
  const allowed = new Set(
    layers.data.filter((l) => l.visible && l.category !== "fog").map((l) => l.id),
  );
  const groups = new Map<string, number[][]>();
  const subjects = new Set<StampGroup>();
  let ruins = false,
    structures = false,
    rotated = false;
  for (const row of rows) {
    if (row.layer_id !== null && !allowed.has(row.layer_id)) continue;
    const style = row.style as { icon?: string; marker_scale?: number } | null;
    const info = stampInfo(style?.icon);
    const p = Array.isArray(row.geometry) ? row.geometry[0] : null;
    if (
      !info ||
      !Array.isArray(p) ||
      p.length !== 2 ||
      !p.every((n) => Number.isFinite(n) && n >= 0 && n <= 1)
    )
      continue;
    const [x, y] = p;
    if (x < x0 || x > x1 || y < y0 || y > y1 || (ring && !pointInPolygon([x, y], ring))) continue;
    const size =
      typeof style?.marker_scale === "number" && Number.isFinite(style.marker_scale)
        ? Math.max(0.5, Math.min(4, style.marker_scale))
        : 1;
    // Decide the rules only after visibility, crop and coastline checks. A
    // hidden landmark must not influence the rendering of another area.
    subjects.add(info.group);
    if (info.kind === "ruins") ruins = true;
    if (info.group === "structures" || info.kind === "spire") structures = true;
    const key = prefixes[info.group] + info.name + " / " + info.label;
    const list = groups.get(key) ?? [];
    const rotation = stampRotation(style);
    if (rotation) rotated = true;
    list.push([
      +((x - x0) / (x1 - x0)).toFixed(5),
      +((y - y0) / (y1 - y0)).toFixed(5),
      +size.toFixed(2),
      ...(rotation ? [rotation] : []),
    ]);
    groups.set(key, list);
  }
  if (!groups.size) return "";
  // Bound the request for very large maps. Preserve rare kinds before filling
  // the remaining budget with a proportional sample of dense stamp clusters.
  const total = [...groups.values()].reduce((n, g) => n + g.length, 0);
  const entries = Array.from(groups, ([label, places]) => {
    const count =
      total <= 256 ? places.length : 1 + Math.floor(((256 - groups.size) * places.length) / total);
    return [
      label,
      places
        .filter(
          (_, i) =>
            Math.floor((i * count) / places.length) !== Math.floor(((i - 1) * count) / places.length),
        )
        // On very dense guides, sub-0.1% precision is ample and keeps all
        // registered semantic labels in the prompt budget.
        .map((placement) =>
          groups.size > 128
            ? placement.map((n, i) => (i < 2 ? +n.toFixed(3) : n))
            : placement,
        ),
    ];
  });
  return [
    "Registered terrain: each group lists [x,y,relative prominence], normalized from top left. Preserve positions, coastlines, rivers and elevation.",
    rotated &&
      "Optional fourth value: clockwise rotation in degrees. A bridge runs north to south at zero degrees.",
    subjects.has("satellite") &&
      "Blend satellite landforms into soil and relief, preserving the actual heightfield and coastline. Deltas and tidal flats must fit existing waterways; do not invent rivers or lakes.",
    subjects.has("biomes") &&
      "Blend each biome into local soil, vegetation and relief with irregular, gradual transitions. Avoid hard borders and repeated tiles.",
    subjects.has("fantasy") &&
      "Show fantasy landmarks only at their listed locations. Match overhead view and lighting; keep each instance distinct. Do not invent extra landmarks.",
    subjects.has("water") &&
      "Blend water details into existing pools, coasts and courses only where compatible with local terrain and flow. Do not cut new channels or move water.",
    structures &&
      "Built landmarks are separate map overlays. Prepare suitable terrain at their listed sites only. Do not paint the structures themselves or infer nearby development.",
    ruins &&
      "Limit registered ruins to weathered stone traces embedded in the ground. Leave them uninhabited.",
    "Use real dimensions at map scale. Relative prominence describes coverage, not the size of individual crowns: forest and palm stamps represent many naturally sized trees within a grove. Omit subpixel tree crowns on every map layer. Omit subpixel details on world and continental maps. Never enlarge small features to icon size or print these labels. Stamps never authorize buildings, settlements or roads.",
    JSON.stringify(Object.fromEntries(entries)),
  ]
    .filter(Boolean)
    .join(" ");
}
