import type { Feature, Layer, LoreEntry, MapRow } from "./api";
import type { LoreArtChange } from "./ai/atlas-commit-patch";
import { isBlankWorld } from "./atlas-blank";
import { validMapTransform } from "./atlas-integrity";
import { layerRevision } from "./atlas-layer-model";
import { scaleWidthKm, settlementFootprint, type SettlementFootprint } from "./atlas-map-scale";
import { spanOf } from "./distance";
import { singleLocationType } from "./atlas-placement-history";
import { MAX_VISUAL_REVISIONS, visualHistory, type ArtworkSites } from "./atlas-visual-revisions";
import { isCanonical } from "./canon-status";
import {
  pointInPolygon,
  applyAffine,
  coverageFromAffine,
  invertAffine,
  type Affine,
  type Pt,
} from "./geometry";
import { authoredContextFacts } from "./world-context";

export type ArtPin = Pick<
  Feature,
  | "id"
  | "map_id"
  | "project_id"
  | "lore_entry_id"
  | "layer_id"
  | "geometry"
  | "kind"
  | "style"
  | "is_secret"
  | "valid_from"
  | "valid_to"
>;
type Frame = { map: MapRow; path: Affine[]; inverse: Affine[]; root: string; approximate: boolean };
export type ArtEdit = LoreArtChange & {
  key: string;
  name: string;
  action: "Add" | "Move" | "Remove" | "Revise";
  footprint?: SettlementFootprint;
};
export type LoreMapPlan = {
  map: MapRow;
  sites: ArtworkSites;
  before: ArtworkSites;
  changes: ArtEdit[];
  landMask?: Pt[][];
  deferred: number;
  spanKm: number | null;
  pinOnly: { name: string; reason: string }[];
  basis: string;
  approximate: boolean;
  first: boolean;
  blocked: string | null;
};
const inside = (p: Pt) =>
  Array.isArray(p) &&
  p.length === 2 &&
  p.every((n) => Number.isFinite(n) && n >= -1e-7 && n <= 1.0000001);
const roundPoint = (p: Pt): Pt =>
  p.map((n) => Number(Math.max(0, Math.min(1, n)).toFixed(7))) as Pt;
const project = (point: Pt, path: Affine[]) => path.reduce((p, tf) => applyAffine(tf, p), point);
const physical = new Set([
  "landmark",
  "settlement",
  "road",
  "biome",
  "flora",
  "fauna",
  "instrument",
  "artefact",
]);

// No guessing across disconnected worlds, a missing transform or a cycle.
// Approximate crop registration is explicit in the approval UI.
function frame(map: MapRow, index: Map<string, MapRow>): Frame | null {
  let cursor = map,
    approximate = false;
  const path: Affine[] = [],
    inverse: Affine[] = [],
    visited = new Set<string>();
  while (cursor.parent_map_id) {
    if (visited.has(cursor.id)) return null;
    visited.add(cursor.id);
    const parent = index.get(cursor.parent_map_id),
      tf = validMapTransform(cursor.transform);
    if (
      !parent ||
      !tf ||
      !coverageFromAffine(tf).every(inside) ||
      (parent.realm_id && cursor.realm_id && parent.realm_id !== cursor.realm_id) ||
      !["calibrated", "approximate"].includes(cursor.calibration_status)
    )
      return null;
    approximate ||= cursor.calibration_status === "approximate";
    path.push(tf);
    inverse.unshift(invertAffine(tf)!);
    cursor = parent;
  }
  return { map, path, inverse, root: cursor.id, approximate };
}
export function showsArtSite(type: string, scale: string, local: boolean) {
  if (!physical.has(type)) return false;
  if (type === "artefact" || type === "instrument") return ["district", "building"].includes(scale);
  if (type === "flora" || type === "fauna")
    return ["province", "settlement", "district", "building", "other"].includes(scale);
  if (type === "landmark" && !local && ["world", "continent"].includes(scale)) return false;
  if (type === "settlement" && !local && scale === "world") return false;
  return true;
}
export function diffSites(
  before: ArtworkSites,
  sites: ArtworkSites,
  names: ReadonlyMap<string, string>,
): ArtEdit[] {
  const old = new Map(before.map((s) => [s.key, s])),
    changes: ArtEdit[] = [];
  for (const site of sites) {
    const prev = old.get(site.key);
    old.delete(site.key);
    const moved = prev && prev.point.some((n, i) => n !== site.point[i]);
    if (!prev || moved || prev.digest !== site.digest || prev.entryId !== site.entryId)
      changes.push({
        key: site.key,
        entryId: site.entryId,
        name: names.get(site.entryId) ?? "Site",
        before: prev?.point,
        after: site.point,
        action: !prev ? "Add" : moved ? "Move" : "Revise",
      });
  }
  for (const prev of old.values())
    changes.push({
      key: prev.key,
      entryId: prev.entryId,
      name: names.get(prev.entryId) ?? "Former site",
      before: prev.point,
      action: "Remove",
    });
  return changes;
}

/** Limit each paid pass without marking any deferred edits as drawn. */
export function commitBatch(plan: LoreMapPlan, selected: ReadonlySet<string>) {
  const changes = plan.changes.filter((c) => selected.has(c.key)).slice(0, 80);
  const keys = new Set(changes.map((c) => c.key));
  const keep = plan.before.filter((s) => !keys.has(s.key));
  return {
    changes,
    keep,
    sites: [...keep, ...plan.sites.filter((s) => keys.has(s.key))].sort((a, b) =>
      a.key.localeCompare(b.key),
    ),
  };
}

// An undefined mask means normal imported artwork. An empty array on a
// drawing surface means no land has been painted yet. Brush revisions can
// change the digest while a locked, already painted coastline stays valid.
function renderedLand(
  map: MapRow,
  terrain: Record<string, string> | undefined,
  areas: readonly ArtPin[],
) {
  if (!isBlankWorld(map)) return undefined;
  if (!terrain) return [];
  return areas
    .filter(
      (area) =>
        area.kind === "area" &&
        area.map_id === map.id &&
        area.project_id === map.project_id &&
        area.is_secret === false &&
        area.valid_from == null &&
        area.valid_to == null &&
        Object.hasOwn(terrain, area.id) &&
        Array.isArray(area.geometry) &&
        area.geometry.length >= 3 &&
        area.geometry.every(inside),
    )
    .sort((a, b) => a.id.localeCompare(b.id))
    .map((area) => area.geometry);
}

export function planLoreArtwork(
  current: MapRow,
  maps: readonly MapRow[],
  pins: readonly ArtPin[],
  lore: readonly LoreEntry[],
  layers: readonly Layer[],
  areas: readonly ArtPin[] = pins,
) {
  const publicEntries = lore.filter(
    (e) =>
      e.project_id === current.project_id && e.is_secret === false && isCanonical(e.properties),
  );
  const names = new Map(publicEntries.map((e) => [e.id, e.name]));
  const entries = new Map(publicEntries.filter((e) => physical.has(e.type)).map((e) => [e.id, e]));
  const index = new Map(
    maps
      .filter(
        (m) =>
          m.project_id === current.project_id && (!m.lore_entry_id || names.has(m.lore_entry_id)),
      )
      .map((m) => [m.id, m]),
  );
  if (!index.has(current.id)) return [];
  const here = frame(current, index);
  const frames = new Map<string, Frame>();
  if (here) {
    for (const m of index.values()) {
      const f = frame(m, index);
      if (f && f.root === here.root) frames.set(m.id, f);
    }
  } else
    frames.set(current.id, {
      map: current,
      root: current.id,
      path: [],
      inverse: [],
      approximate: false,
    });
  const visibleLayers = new Set(
    layers
      .filter((l) => l.project_id === current.project_id && l.visible && l.category !== "fog")
      .map((l) => l.id),
  );
  const digests = new Map<string, string>();
  const source = pins.flatMap((pin) => {
    const entry = pin.lore_entry_id ? entries.get(pin.lore_entry_id) : null,
      origin = frames.get(pin.map_id);
    if (
      !origin ||
      pin.project_id !== current.project_id ||
      pin.kind !== "marker" ||
      pin.is_secret !== false ||
      pin.valid_from != null ||
      pin.valid_to != null ||
      !entry ||
      (pin.layer_id && !visibleLayers.has(pin.layer_id)) ||
      (entry.realm_id && origin.map.realm_id && entry.realm_id !== origin.map.realm_id) ||
      pin.geometry?.length !== 1 ||
      !inside(pin.geometry[0])
    )
      return [];
    if (!digests.has(entry.id))
      digests.set(
        entry.id,
        layerRevision([
          entry.type,
          entry.name,
          entry.summary,
          authoredContextFacts(entry.properties),
        ]),
      );
    return [{ pin, entry, origin, world: project(pin.geometry[0], origin.path) }];
  });
  const plans: LoreMapPlan[] = [];
  const registeredMaps = [...index.values()];
  // A linked copy follows its source. Local independent placements take
  // priority on their own map. Older copies at the same spot collapse below.
  source.sort(
    (a, b) => a.origin.path.length - b.origin.path.length || a.pin.id.localeCompare(b.pin.id),
  );
  for (const target of frames.values()) {
    const map = target.map;
    if (!map.image_path) continue;
    const history = visualHistory(map),
      active = history?.revisions.find((r) => r.id === history.active);
    const baseline = active ? active.sites : history?.originalSites;
    const previous = new Map(baseline?.map((s) => [s.key, s]));
    const spanKm = spanOf(map.id, registeredMaps);
    const widthKm = scaleWidthKm(map.scale, spanKm);
    const pixels = active?.width ?? map.width;
    const pinOnly: LoreMapPlan["pinOnly"] = [];
    const sizes = new Map<string, SettlementFootprint>();
    const landMask = renderedLand(map, active?.terrain, areas);
    const rendered = (point: Pt) =>
      !landMask || landMask.some((ring) => pointInPolygon(point, ring));
    const deferred = new Set<string>();
    const sites: ArtworkSites = [],
      used = new Set<string>(),
      coords = new Set<string>();
    let approximate = target.approximate;
    for (const item of [
      ...source.filter((s) => s.origin === target),
      ...source.filter((s) => s.origin !== target),
    ]) {
      const { pin, entry, origin, world } = item;
      if (
        (map.realm_id && entry.realm_id && map.realm_id !== entry.realm_id) ||
        (map.realm_id && origin.map.realm_id && map.realm_id !== origin.map.realm_id) ||
        !showsArtSite(entry.type, map.scale, origin === target)
      )
        continue;
      if (pin.style?.inherited_from && origin.path.length) continue;
      const p = origin === target ? pin.geometry[0] : project(world, target.inverse);
      if (!inside(p)) continue;
      const point = roundPoint(p),
        key = singleLocationType(entry.type) ? entry.id : pin.id;
      const position = entry.id + "@" + point.join(",");
      if (used.has(key) || coords.has(position)) continue;
      if (!rendered(point)) {
        deferred.add(key);
        continue;
      }
      approximate ||= origin.approximate;
      used.add(key);
      coords.add(position);
      let digest = digests.get(entry.id)!;
      if (entry.type === "settlement") {
        const footprint = settlementFootprint(entry.properties, widthKm, pixels);
        const old = previous.get(key);
        if (!footprint || !footprint.pixels || footprint.pixels < 1) {
          pinOnly.push({
            name: entry.name,
            reason: !footprint
              ? "Add a width, area, population or tier in lore"
              : !footprint.pixels
                ? "Set the map width"
                : "Smaller than one pixel here",
          });
          // Filtering a pin is not an instruction to erase previously approved
          // artwork. Only offer cleanup if the old placement actually moved.
          if (old?.entryId === entry.id && old.point.every((n, i) => n === point[i]))
            sites.push(old);
          continue;
        }
        sizes.set(key, footprint);
        // Track physical scale changes for new renders without invalidating
        // older, matching fingerprints that predate footprint tracking.
        if (old?.digest !== digest) digest = layerRevision([digest, footprint.fraction]);
      }
      sites.push({ key, entryId: entry.id, point, digest });
    }
    sites.sort((a, b) => a.key.localeCompare(b.key));
    // Only charge for edits whose old or new footprint is rendered.
    // Moving off painted land can erase the old mark without drawing in the blank.
    const before = (baseline ?? []).filter((s) => rendered(s.point)),
      changes = diffSites(before, sites, names);
    for (const edit of changes) {
      const footprint = sizes.get(edit.key);
      if (footprint) edit.footprint = footprint;
    }
    const blocked =
      map.visual_artwork != null && !history
        ? "Artwork history needs review"
        : !map.width || !map.height
          ? "Missing map dimensions"
          : (history?.revisions.length ?? 0) >= MAX_VISUAL_REVISIONS
            ? "Artwork history is full"
            : sites.length > 5000
              ? "Too many placements to record"
              : null;
    plans.push({
      map,
      sites,
      changes,
      before,
      approximate,
      first: !baseline,
      blocked,
      landMask,
      deferred: deferred.size,
      pinOnly,
      spanKm,
      basis: layerRevision([
        map.id,
        spanKm,
        pixels,
        map.updated_at,
        map.image_path,
        history?.active,
        before,
        sites,
        approximate,
        landMask,
      ]),
    });
  }
  return plans.sort(
    (a, b) =>
      Number(b.map.id === current.id) - Number(a.map.id === current.id) ||
      a.map.name.localeCompare(b.map.name),
  );
}
