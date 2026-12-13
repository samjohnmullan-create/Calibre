import {
  loreOverlayDefinitions,
  type LoreOverlayKind,
} from "./atlas-lore-binding-schema";
import {
  resolveGeographicRealms,
  validGeographyChronology,
  type LocationEdge,
} from "./geographic-realm";
import { isCanonical, publicCanonical } from "./lore-utils";
import type { Pt } from "./geometry";
import { z } from "zod";

export type AtlasV2Entry = {
  id: string;
  type: string;
  name: string;
  realm_id: string | null;
  summary: string | null;
  is_secret: boolean;
  properties: unknown;
  start_year: number | null;
  end_year: number | null;
  body_text: string | null;
};
export type AtlasV2Feature = {
  id: string;
  lore_entry_id: string | null;
  kind: string;
  geometry: unknown;
  valid_from: number | null;
  valid_to: number | null;
  is_secret: boolean;
  style?: unknown;
};
export const atlasV2Statuses = ["placed", "candidate", "unresolved", "excluded", "conflict"] as const;
export type AtlasV2Status = (typeof atlasV2Statuses)[number];
export type AtlasV2Source = "existing" | "authored" | "parent" | "manual" | null;
export type AtlasV2ManifestItem = {
  entryId: string;
  name: string;
  type: string;
  kind: LoreOverlayKind;
  parentId: string | null;
  realmId: string;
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
  sourceCounts: { eligible: number; secret: number; nonCanonical: number; otherRealm: number };
  hash: string;
};
const pts = z.array(z.tuple([z.number().min(0).max(1), z.number().min(0).max(1)]));
export const atlasV2OverrideSchema = z.object({
  geometry: pts.nullable(),
  locked: z.boolean(),
  approved: z.boolean(),
  excluded: z.boolean(),
});
export type AtlasV2Override = z.infer<typeof atlasV2OverrideSchema>;
export type AtlasV2Overrides = Record<string, AtlasV2Override>;
const OVERRIDE = z.record(z.string(), atlasV2OverrideSchema);
export function parseAtlasV2Overrides(raw: string | null): AtlasV2Overrides {
  if (!raw) return {};
  try {
    return OVERRIDE.parse(JSON.parse(raw));
  } catch {
    return {};
  }
}
function asPoints(value: unknown): Pt[] | null {
  const r = pts.safeParse(value);
  return r.success ? r.data : null;
}
function eligibleGeometry(kind: LoreOverlayKind, value: unknown) {
  const p = asPoints(value);
  if (!p) return null;
  const shape = loreOverlayDefinitions[kind].shape;
  return shape === "marker" && p.length === 1
    ? p
    : shape === "line" && p.length >= 2
      ? p
      : shape === "area" && p.length >= 3
        ? p
        : null;
}
function area(geometry: Pt[]) {
  return Math.abs(geometry.reduce((n, p, i) => {
    const q = geometry[(i + 1) % geometry.length];
    return n + p[0] * q[1] - q[0] * p[1];
  }, 0) / 2);
}
function inside(point: Pt, polygon: Pt[]) {
  let result = false;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const a = polygon[i], b = polygon[j];
    if ((a[1] > point[1]) !== (b[1] > point[1]) && point[0] < ((b[0] - a[0]) * (point[1] - a[1])) / (b[1] - a[1]) + a[0]) result = !result;
  }
  return result;
}
/** Stable point inside concave polygons. The bounding-box centre is tried
 * first, then the centroid, then a deterministic internal grid search. */
export function insideAnchor(geometry: Pt[]): Pt | null {
  if (geometry.length < 3 || area(geometry) < 1e-8) return null;
  const xs = geometry.map((p) => p[0]), ys = geometry.map((p) => p[1]);
  const box: Pt = [(Math.min(...xs) + Math.max(...xs)) / 2, (Math.min(...ys) + Math.max(...ys)) / 2];
  if (inside(box, geometry)) return box;
  const centroid: Pt = [geometry.reduce((n, p) => n + p[0], 0) / geometry.length, geometry.reduce((n, p) => n + p[1], 0) / geometry.length];
  if (inside(centroid, geometry)) return centroid;
  for (let y = 1; y < 20; y++) for (let x = 1; x < 20; x++) {
    const p: Pt = [Math.min(...xs) + ((Math.max(...xs) - Math.min(...xs)) * x) / 20, Math.min(...ys) + ((Math.max(...ys) - Math.min(...ys)) * y) / 20];
    if (inside(p, geometry)) return p;
  }
  return null;
}
/** Explicit authored locators are opt-in and machine-readable, not guessed from prose. */
export function authoredGeometry(body: string | null, kind: LoreOverlayKind): Pt[] | null {
  if (!body) return null;
  const shape = loreOverlayDefinitions[kind].shape;
  if (shape === "marker") {
    const m = body.match(/(?:^|\n)\s*Current normalized map anchor:\s*X\s+(0(?:\.\d+)?|1(?:\.0+)?)\s+Y\s+(0(?:\.\d+)?|1(?:\.0+)?)/i);
    return m ? [[Number(m[1]), Number(m[2])]] : null;
  }
  const m = body.match(/(?:^|\n)\s*Current normalized map geometry:\s*(\[[^\n]+\])/i);
  if (!m) return null;
  try { return eligibleGeometry(kind, JSON.parse(m[1])); } catch { return null; }
}
function evidenceFor(source: AtlasV2Source) {
  return source === "existing"
    ? "Existing linked map feature. V2 will preserve it and will not overwrite its geometry."
    : source === "authored"
      ? "Explicit Current normalized map anchor/geometry locator in the lore body."
      : "Deterministic candidate inside the linked parent's current manifest area. Review before saving.";
}
function fingerprint(value: unknown) {
  const text = JSON.stringify(value);
  let hash = 2166136261;
  for (let i = 0; i < text.length; i++) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0).toString(16).padStart(8, "0");
}
export function compileAtlasV2Manifest(args: {
  mapId: string;
  realmId: string;
  entries: readonly AtlasV2Entry[];
  edges: readonly LocationEdge[];
  features: readonly AtlasV2Feature[];
}): AtlasV2Manifest {
  const { mapId, realmId, entries, edges, features } = args;
  const resolved = resolveGeographicRealms(realmId, edges);
  const eligibleIds = new Set<string>();
  const sourceCounts = { eligible: 0, secret: 0, nonCanonical: 0, otherRealm: 0 };
  for (const entry of entries) {
    if (entry.is_secret) { sourceCounts.secret++; continue; }
    if (!publicCanonical(entry.properties) || !isCanonical(entry.properties)) { sourceCounts.nonCanonical++; continue; }
    if (!resolved(entry.id)) { sourceCounts.otherRealm++; continue; }
    eligibleIds.add(entry.id);
  }
  const parents = new Map<string, string[]>();
  for (const edge of edges) {
    if (eligibleIds.has(edge.source_id) && eligibleIds.has(edge.target_id)) {
      const list = parents.get(edge.source_id) ?? [];
      list.push(edge.target_id);
      parents.set(edge.source_id, list);
    }
  }
  const byId = new Map(entries.map((e) => [e.id, e]));
  const items: AtlasV2ManifestItem[] = [];
  for (const entry of entries) {
    if (!eligibleIds.has(entry.id)) continue;
    const kind = entry.type as LoreOverlayKind;
    if (!(kind in loreOverlayDefinitions)) continue;
    const def = loreOverlayDefinitions[kind];
    const parentIds = parents.get(entry.id) ?? [];
    const chronology = validGeographyChronology(entry, parentIds, byId);
    const matching = features.filter((f) => f.lore_entry_id === entry.id && !f.is_secret && f.kind === def.shape);
    const existing = matching.length === 1 ? eligibleGeometry(kind, matching[0].geometry) : null;
    const parentId = parentIds.length === 1 ? parentIds[0] : null;
    const base = {
      entryId: entry.id, name: entry.name, type: entry.type, kind, parentId, realmId,
      from: entry.start_year, to: entry.end_year, locked: false, approved: false,
    };
    if (matching.length > 1 || (matching.length === 1 && !existing)) {
      items.push({ ...base, status: "conflict", source: "existing", geometry: null, featureId: null,
        evidence: `${matching.length} linked ${def.shape} feature(s) were found on this map.`,
        reason: matching.length > 1 ? "Multiple existing placements need manual reconciliation in the existing Atlas." : "The existing linked feature has incompatible geometry." });
    } else if (existing) {
      items.push({ ...base, status: "placed", source: "existing", geometry: existing, featureId: matching[0].id,
        evidence: evidenceFor("existing"), reason: null, locked: true, approved: true });
    } else if (parentIds.length > 1) {
      items.push({ ...base, status: "conflict", source: null, geometry: null, featureId: null,
        evidence: `${parentIds.length} permanent located_within parents: ${parentIds.map((id) => byId.get(id)?.name ?? id).join(", ")}`,
        reason: "Choose one permanent geographic parent before compiling a placement." });
    } else if (!chronology.valid) {
      items.push({ ...base, status: "conflict", source: null, geometry: null, featureId: null,
        evidence: "The lore entry's validity dates and its permanent parent dates were compared.", reason: chronology.reason ?? "Invalid chronology." });
    } else {
      const authored = authoredGeometry(entry.body_text, kind);
      if (authored) {
        items.push({ ...base, status: "candidate", source: "authored", geometry: authored, featureId: null,
          evidence: evidenceFor("authored"), reason: null });
      } else {
        items.push({ ...base, status: "unresolved", source: null, geometry: null, featureId: null,
          evidence: parentId ? `Permanent parent: ${byId.get(parentId)?.name ?? parentId}` : "No existing placement or explicit normalized locator.",
          reason: parentId && def.shape !== "marker" ? "Only marker candidates are derived from a parent; author this line or area explicitly." : parentId ? "The parent has no usable area yet, so no inside-parent anchor can be calculated." : "No safe deterministic placement is available. Place a marker or author geometry in review." });
      }
    }
  }
  // Resolve parent-derived candidates only after every parent has been compiled,
  // so database row order cannot change the result.
  for (const [index, item] of items.entries()) {
    if (item.status !== "unresolved" || !item.parentId || loreOverlayDefinitions[item.kind].shape !== "marker") continue;
    const parent = items.find((candidate) => candidate.entryId === item.parentId && candidate.geometry && loreOverlayDefinitions[candidate.kind].shape === "area");
    const anchor = parent?.geometry ? insideAnchor(parent.geometry) : null;
    if (anchor) items[index] = { ...item, status: "candidate", source: "parent", geometry: [anchor], reason: null, evidence: evidenceFor("parent") };
  }
  items.sort((a, b) => a.name.localeCompare(b.name) || a.entryId.localeCompare(b.entryId));
  sourceCounts.eligible = items.length;
  const core = { version: 2 as const, mapId, realmId, items, sourceCounts };
  return { ...core, hash: fingerprint(core) };
}
export function applyAtlasV2Overrides(manifest: AtlasV2Manifest, overrides: AtlasV2Overrides): AtlasV2Manifest {
  const items = manifest.items.map((item) => {
    const o = overrides[item.entryId];
    if (!o || item.status === "placed" || item.status === "conflict") return item;
    if (o.excluded) return { ...item, status: "excluded" as const, geometry: null, source: null, locked: false, approved: false, reason: "Excluded from this map in the local review draft." };
    const geometry = o.geometry ?? item.geometry;
    if (o.locked) return { ...item, status: "candidate" as const, geometry, source: "manual" as const, locked: true, approved: o.approved, reason: geometry ? null : "Locked manually but geometry is still missing.", evidence: "Manually reviewed geometry stored in this browser's Atlas V2 draft." };
    return { ...item, status: geometry ? "candidate" as const : "unresolved" as const, geometry, source: geometry ? "manual" as const : null, locked: false, approved: false, reason: geometry ? null : "No safe deterministic placement is available.", evidence: geometry ? "Manual geometry is an unlocked review candidate." : item.evidence };
  });
  return { ...manifest, items, hash: fingerprint({ ...manifest, items }) };
}
export function atlasV2ApprovedItems(manifest: Pick<AtlasV2Manifest, "items">) {
  return manifest.items.filter((item) => item.approved && item.locked && item.source !== "existing" && item.geometry);
}
export function atlasV2FeatureKey(mapId: string, entryId: string, kind: LoreOverlayKind) {
  return `atlas-v2:${mapId}:${entryId}:${kind}`;
}
export function atlasV2Style(mapId: string, item: AtlasV2ManifestItem, manifestHash: string) {
  return { atlas_v2: { key: atlasV2FeatureKey(mapId, item.entryId, item.kind), manifest: manifestHash, source: item.source } };
}
export function atlasV2OwnedFeature(feature: Pick<AtlasV2Feature, "style">): string | null {
  if (!feature.style || typeof feature.style !== "object") return null;
  const value = (feature.style as { atlas_v2?: { key?: unknown } }).atlas_v2?.key;
  return typeof value === "string" ? value : null;
}
