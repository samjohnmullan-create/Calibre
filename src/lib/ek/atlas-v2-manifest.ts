import { z } from "zod";
import {
  publicCanonical,
  resolveGeographicRealms,
  permanentLocation,
  type GeographicEntry,
  type LocationEdge,
} from "./geographic-realm";
import { loreOverlayDefinitions, type LoreOverlayKind } from "./atlas-lore-binding-schema";
import { centroid, bbox, pointInPolygon, type Pt } from "./geometry";

export const atlasV2ManifestVersion = 2;
export const atlasV2Statuses = [
  "placed",
  "candidate",
  "unresolved",
  "excluded",
  "conflict",
] as const;
export type AtlasV2Status = (typeof atlasV2Statuses)[number];
export type AtlasV2Source = "existing" | "authored" | "parent" | "manual" | null;
export type AtlasV2Entry = GeographicEntry & {
  start_year?: number | null;
  end_year?: number | null;
  body_text?: string | null;
};
export type AtlasV2Feature = {
  id: string;
  lore_entry_id: string | null;
  kind: string;
  geometry: unknown;
  valid_from: number | null;
  valid_to: number | null;
  is_secret?: boolean;
  style?: unknown;
};
export type AtlasV2Override = {
  geometry: Pt[] | null;
  locked: boolean;
  approved: boolean;
  excluded: boolean;
};
export type AtlasV2ManifestItem = {
  entryId: string;
  name: string;
  type: string;
  kind: LoreOverlayKind;
  parentId: string | null;
  realmId: string | null;
  status: AtlasV2Status;
  source: AtlasV2Source;
  geometry: Pt[] | null;
  evidence: string;
  reason: string | null;
  from: number | null;
  to: number | null;
  locked: boolean;
  approved: boolean;
  featureId: string | null;
};
export type AtlasV2Manifest = {
  version: 2;
  mapId: string;
  realmId: string;
  items: AtlasV2ManifestItem[];
  hash: string;
  sourceCounts: { secret: number; draft: number; otherRealm: number };
};
export const atlasV2OverrideSchema = z.object({
  geometry: z
    .array(z.tuple([z.number().min(0).max(1), z.number().min(0).max(1)]))
    .max(8000)
    .nullable(),
  locked: z.boolean(),
  approved: z.boolean(),
  excluded: z.boolean(),
});
export const atlasV2OverridesSchema = z.record(z.string(), atlasV2OverrideSchema);
export type AtlasV2Overrides = z.infer<typeof atlasV2OverridesSchema>;

export const parseAtlasV2Geometry = (kind: LoreOverlayKind, value: unknown): Pt[] | null => {
  const parsed = z
    .array(z.tuple([z.number().min(0).max(1), z.number().min(0).max(1)]))
    .max(8000)
    .safeParse(value);
  if (!parsed.success) return null;
  const shape = loreOverlayDefinitions[kind].shape,
    g = parsed.data;
  return (shape === "marker" && g.length === 1) ||
    (shape === "line" && g.length >= 2) ||
    (shape === "area" && g.length >= 3)
    ? g
    : null;
};
export function atlasV2KindForType(type: string): LoreOverlayKind | null {
  for (const kind of Object.keys(loreOverlayDefinitions) as LoreOverlayKind[])
    if (loreOverlayDefinitions[kind].types.includes(type)) return kind;
  return null;
}
/** Only an explicitly labelled current normalized locator is authoritative.
 * Ordinary prose, lat/long, old-map coordinates and guessed frames are ignored. */
export function readAtlasV2AuthoredGeometry(body: string, kind: LoreOverlayKind): Pt[] | null {
  const lines = [
    ...body.matchAll(/^Current normali[sz]ed map (?:geometry|anchor):\s*([^\n]+)$/gim),
  ].map((m) => m[1].trim());
  if (lines.length !== 1) return null;
  if (loreOverlayDefinitions[kind].shape === "marker") {
    const point = /^X\s*(0(?:\.\d+)?|1(?:\.0+)?)\s+Y\s*(0(?:\.\d+)?|1(?:\.0+)?)$/i.exec(lines[0]);
    return point ? [[Number(point[1]), Number(point[2])]] : null;
  }
  try {
    return parseAtlasV2Geometry(kind, JSON.parse(lines[0]));
  } catch {
    return null;
  }
}
function insideAnchor(ring: Pt[]): Pt | null {
  const b = bbox(ring),
    center: Pt = [(b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2];
  if (pointInPolygon(center, ring)) return center;
  const average = centroid(ring);
  if (pointInPolygon(average, ring)) return average;
  // Deterministic fallback for concave outlines; never places outside the parent.
  let best: Pt | null = null,
    distance = Infinity;
  for (let y = 1; y < 20; y++)
    for (let x = 1; x < 20; x++) {
      const p: Pt = [b.x0 + ((b.x1 - b.x0) * x) / 20, b.y0 + ((b.y1 - b.y0) * y) / 20];
      const d = (p[0] - center[0]) ** 2 + (p[1] - center[1]) ** 2;
      if (d < distance && pointInPolygon(p, ring)) {
        best = p;
        distance = d;
      }
    }
  return best;
}
function hashText(text: string) {
  let hash = 2166136261;
  for (let i = 0; i < text.length; i++) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0).toString(16).padStart(8, "0");
}
export function atlasV2FeatureKey(mapId: string, entryId: string, kind: LoreOverlayKind) {
  return `atlas-v2:${mapId}:${entryId}:${kind}`;
}
export function atlasV2Style(
  mapId: string,
  item: Pick<AtlasV2ManifestItem, "entryId" | "kind" | "source">,
  hash: string,
) {
  return {
    atlas_v2: {
      key: atlasV2FeatureKey(mapId, item.entryId, item.kind),
      manifest: hash,
      source: item.source,
    },
  };
}
export function atlasV2OwnedFeature(feature: Pick<AtlasV2Feature, "style">) {
  if (!feature.style || typeof feature.style !== "object") return null;
  const value = (feature.style as { atlas_v2?: unknown }).atlas_v2;
  if (!value || typeof value !== "object") return null;
  const key = (value as { key?: unknown }).key;
  return typeof key === "string" ? key : null;
}

export function compileAtlasV2Manifest(args: {
  mapId: string;
  realmId: string;
  entries: readonly AtlasV2Entry[];
  edges: readonly LocationEdge[];
  features: readonly AtlasV2Feature[];
}): AtlasV2Manifest {
  const { mapId, realmId, entries, edges, features } = args;
  const byId = new Map(entries.map((e) => [e.id, e])),
    resolved = resolveGeographicRealms(entries, edges);
  const items: AtlasV2ManifestItem[] = [],
    sourceCounts = { secret: 0, draft: 0, otherRealm: 0 };
  const directParents = new Map<string, string[]>();
  for (const edge of edges)
    if (permanentLocation(edge) && byId.has(edge.source_id) && byId.has(edge.target_id)) {
      const list = directParents.get(edge.source_id) ?? [];
      if (!list.includes(edge.target_id)) list.push(edge.target_id);
      directParents.set(edge.source_id, list);
    }
  const featureByEntry = new Map<string, AtlasV2Feature[]>();
  for (const feature of features)
    if (feature.lore_entry_id && !feature.is_secret) {
      const list = featureByEntry.get(feature.lore_entry_id) ?? [];
      list.push(feature);
      featureByEntry.set(feature.lore_entry_id, list);
    }
  for (const entry of entries) {
    const kind = atlasV2KindForType(entry.type);
    if (!kind) continue;
    if (entry.is_secret) {
      sourceCounts.secret++;
      continue;
    }
    if (!publicCanonical(entry)) {
      sourceCounts.draft++;
      continue;
    }
    const realm =
      resolved.get(entry.id)?.realmId ??
      (atlasV2KindForType(entry.type) && !resolved.has(entry.id) ? entry.realm_id : null);
    if (realm && realm !== realmId) {
      sourceCounts.otherRealm++;
      continue;
    }
    const parents = (directParents.get(entry.id) ?? []).filter((id) => byId.has(id));
    const parentId = parents.length === 1 ? parents[0] : null;
    const base: AtlasV2ManifestItem = {
      entryId: entry.id,
      name: entry.name,
      type: entry.type,
      kind,
      parentId,
      realmId: realm,
      status: "unresolved",
      source: null,
      geometry: null,
      evidence: "Canonical public lore and permanent located_within relationships.",
      reason: null,
      from: entry.start_year ?? null,
      to: entry.end_year ?? null,
      locked: false,
      approved: false,
      featureId: null,
    };
    if (!realm) {
      items.push({
        ...base,
        status: "conflict",
        reason: "Resolve this entry's world assignment before placing it.",
      });
      continue;
    }
    if (parents.length > 1) {
      items.push({
        ...base,
        status: "conflict",
        reason: "Multiple permanent geographic parents require review.",
      });
      continue;
    }
    if (base.from !== null && base.to !== null && base.from > base.to) {
      items.push({
        ...base,
        status: "conflict",
        reason: "The entry's start year follows its end year.",
      });
      continue;
    }
    const existing = (featureByEntry.get(entry.id) ?? []).filter(
      (f) => f.kind === loreOverlayDefinitions[kind].shape,
    );
    const geometries = existing
      .map((f) => ({ feature: f, geometry: parseAtlasV2Geometry(kind, f.geometry) }))
      .filter((x) => x.geometry);
    const unique = new Set(geometries.map((x) => JSON.stringify(x.geometry)));
    if (geometries.length && unique.size === 1) {
      const first = geometries[0];
      items.push({
        ...base,
        status: "placed",
        source: "existing",
        geometry: first.geometry,
        featureId: first.feature.id,
        locked: true,
        approved: true,
        evidence: "Existing canonical map placement; Atlas V2 will not rewrite it.",
        from: first.feature.valid_from,
        to: first.feature.valid_to,
      });
      continue;
    }
    if (geometries.length > 1) {
      items.push({
        ...base,
        status: "conflict",
        reason:
          "Multiple different placements exist on this map. Reconcile them in the existing Atlas editor.",
      });
      continue;
    }
    const authored = readAtlasV2AuthoredGeometry(entry.body_text ?? "", kind);
    if (authored) {
      items.push({
        ...base,
        status: "candidate",
        source: "authored",
        geometry: authored,
        evidence: "Recovered from the entry's explicit current normalized map locator.",
      });
      continue;
    }
    items.push({
      ...base,
      reason:
        loreOverlayDefinitions[kind].shape === "marker"
          ? "No existing or authored point. Select the entry and click the map to propose a position."
          : "No existing or authored geometry. Add normalized geometry for review; Atlas V2 does not invent it.",
    });
  }
  // Resolve parent-derived candidates in a second pass so database row order
  // cannot change the result. Only current manifest area geometry is used.
  for (const [index, item] of items.entries()) {
    if (
      item.status !== "unresolved" ||
      !item.parentId ||
      loreOverlayDefinitions[item.kind].shape !== "marker"
    )
      continue;
    const parent = items.find(
      (candidate) =>
        candidate.entryId === item.parentId &&
        candidate.geometry &&
        loreOverlayDefinitions[candidate.kind].shape === "area",
    );
    const anchor = parent?.geometry ? insideAnchor(parent.geometry) : null;
    if (anchor)
      items[index] = {
        ...item,
        status: "candidate",
        source: "parent",
        geometry: [anchor],
        reason: null,
        evidence:
          "Deterministic candidate inside the linked parent's current manifest area. Review before saving.",
      };
  }
  items.sort((a, b) => a.name.localeCompare(b.name) || a.entryId.localeCompare(b.entryId));
  const hash = hashText(
    JSON.stringify({
      version: 2,
      mapId,
      realmId,
      items: items.map((i) => [i.entryId, i.kind, i.status, i.geometry, i.from, i.to]),
    }),
  );
  return { version: 2, mapId, realmId, items, hash, sourceCounts };
}

export function applyAtlasV2Overrides(
  manifest: AtlasV2Manifest,
  overrides: AtlasV2Overrides,
): AtlasV2Manifest {
  const items = manifest.items.map((item) => {
    if (item.source === "existing" || item.status === "conflict") return item;
    const override = overrides[item.entryId];
    if (!override) return item;
    if (override.excluded)
      return {
        ...item,
        status: "excluded" as const,
        geometry: null,
        locked: false,
        approved: false,
        reason: "Excluded from this map by the reviewer.",
        source: null,
      };
    const geometry = override.geometry
      ? parseAtlasV2Geometry(item.kind, override.geometry)
      : item.geometry;
    const source: AtlasV2Source = override.geometry ? "manual" : item.source;
    return {
      ...item,
      geometry,
      source,
      status: geometry ? ("candidate" as const) : ("unresolved" as const),
      locked: override.locked,
      approved: override.approved && !!geometry,
      reason: geometry ? null : "Add geometry before approving this placement.",
      evidence: override.geometry ? "Reviewer-authored normalized map geometry." : item.evidence,
    };
  });
  return {
    ...manifest,
    items,
    hash: hashText(
      JSON.stringify({
        base: manifest.hash,
        items: items.map((i) => [i.entryId, i.status, i.geometry, i.locked, i.approved]),
      }),
    ),
  };
}
export function atlasV2ApprovedItems(manifest: Pick<AtlasV2Manifest, "items">) {
  return manifest.items.filter((i) => i.approved && i.status === "candidate" && i.geometry);
}
export function atlasV2Counts(items: readonly AtlasV2ManifestItem[]) {
  const counts = Object.fromEntries(atlasV2Statuses.map((s) => [s, 0])) as Record<
    AtlasV2Status,
    number
  >;
  for (const item of items) counts[item.status]++;
  return counts;
}
