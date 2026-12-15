import { describe, expect, it } from "vitest";
import type { Layer, LoreEntry, MapRow } from "@/lib/ek/api";
import {
  commitBatch,
  diffSites,
  planLoreArtwork,
  showsArtSite,
  type ArtPin,
} from "@/lib/ek/atlas-lore-commit";
import {
  activeVisual,
  appendVisual,
  recordArtworkSites,
  selectVisual,
  visualHistory,
  type VisualRevision,
} from "@/lib/ek/atlas-visual-revisions";
import { rectToAffine, type Pt } from "@/lib/ek/geometry";

const id = (n: number) => "10000000-0000-4000-8000-" + String(n).padStart(12, "0");
const project = id(1),
  realm = id(2);
function map(n: number, overrides: Partial<MapRow> = {}): MapRow {
  return {
    id: id(n),
    project_id: project,
    realm_id: realm,
    parent_map_id: null,
    transform: null,
    name: "Map " + n,
    scale: "region",
    image_path: id(n) + ".webp",
    width: 2048,
    height: 1024,
    calibration_status: "calibrated",
    visual_artwork: null,
    ...overrides,
  } as MapRow;
}
const base = map(3);
const west = map(4, {
  parent_map_id: base.id,
  scale: "province",
  transform: rectToAffine({ x0: 0, y0: 0.25, x1: 0.5, y1: 0.75 }),
});
const east = map(5, {
  parent_map_id: base.id,
  scale: "province",
  transform: rectToAffine({ x0: 0.5, y0: 0.25, x1: 1, y1: 0.75 }),
});
const district = map(6, {
  parent_map_id: west.id,
  scale: "district",
  calibration_status: "approximate",
  transform: rectToAffine({ x0: 0.5, y0: 0, x1: 1, y1: 0.5 }),
});
function entry(n: number, overrides: Partial<LoreEntry> = {}): LoreEntry {
  return {
    id: id(n),
    project_id: project,
    realm_id: realm,
    type: "settlement",
    is_secret: false,
    name: "Stonebridge " + n,
    properties: [{ key: "Population", value: "8,400" }],
    summary: "Terraced houses",
    ...overrides,
  } as LoreEntry;
}
const town = entry(10);
function pin(
  item = town,
  location: Pt = [0.375, 0.3125],
  from = base,
  overrides: Partial<ArtPin> = {},
): ArtPin {
  return {
    id: id(1000 + Number(item.id.slice(-6))),
    lore_entry_id: item.id,
    project_id: project,
    map_id: from.id,
    kind: "marker",
    style: {},
    geometry: [location],
    layer_id: null,
    valid_from: null,
    valid_to: null,
    is_secret: false,
    ...overrides,
  };
}
function revision(n: number): VisualRevision {
  return {
    id: id(n),
    path: project + "/maps/" + base.id + "/visual-" + id(n) + ".webp",
    createdAt: "2026-12-15T00:00:00.000Z",
    kind: "lore",
    width: 2048,
    height: 1024,
    children: [],
  };
}

describe("Lore artwork across zoom levels", () => {
  it("projects through nested crops in both directions without clamping or touching an unrelated sibling", () => {
    const maps = [base, west, east, district];
    const plans = planLoreArtwork(base, maps, [pin()], [town], []);
    const plan = (m: MapRow) => plans.find((p) => p.map.id === m.id)!;
    expect(plan(west).sites[0].point).toEqual([0.75, 0.125]);
    expect(plan(district).sites[0].point).toEqual([0.5, 0.25]);
    expect(plan(district).approximate).toBe(true);
    expect(plan(east).changes).toEqual([]);
    const reverse = planLoreArtwork(district, maps, [pin(town, [0.5, 0.25], district)], [town], []);
    expect(reverse[0].map.id).toBe(district.id);
    const parent = reverse.find((p) => p.map.id === base.id)!;
    expect(parent.sites[0].point).toEqual([0.375, 0.3125]);
    expect(parent.approximate).toBe(true);
  });

  it("removes the old location and adds the new one when a town crosses crop boundaries", () => {
    const maps = [base, west, east];
    const saved = planLoreArtwork(base, maps, [pin()], [town], []).map((p) => ({
      ...p.map,
      visual_artwork: recordArtworkSites(p.map, p.sites),
    }));
    const next = planLoreArtwork(saved[0], saved, [pin(town, [0.75, 0.5])], [town], []);
    const changes = (m: MapRow) => next.find((p) => p.map.id === m.id)!.changes;
    expect(changes(base)).toMatchObject([
      { action: "Move", before: [0.375, 0.3125], after: [0.75, 0.5] },
    ]);
    expect(changes(west)).toMatchObject([{ action: "Remove", before: [0.75, 0.125] }]);
    expect(changes(east)).toMatchObject([{ action: "Add", after: [0.5, 0.5] }]);
  });

  it("rejects other roots, projects, realms, private maps and invalid or cyclic registrations", () => {
    const maps = [
      base,
      west,
      map(7),
      { ...east, realm_id: id(80) },
      { ...district, project_id: id(99) },
      map(20, { parent_map_id: base.id, transform: [0, 0, 0, 0, 0, 0] }),
      map(21, { parent_map_id: base.id, transform: west.transform, lore_entry_id: id(98) }),
      map(22, { parent_map_id: id(23), transform: west.transform }),
      map(23, { parent_map_id: id(22), transform: west.transform }),
    ];
    const plans = planLoreArtwork(base, maps, [pin()], [town, entry(98, { is_secret: true })], []);
    expect(plans.map((p) => p.map.id)).toEqual([base.id, west.id]);
    expect(planLoreArtwork(maps[6], maps, [pin()], [town], [])).toEqual([]);
  });

  it("deduplicates inherited copies and respects physical scale", () => {
    const inherited = pin(town, [0.1, 0.1], west, {
      id: id(40),
      style: { inherited_from: pin().id },
    });
    const plans = planLoreArtwork(base, [base, west], [inherited, pin()], [town], []);
    expect(plans[1].sites.map((s) => s.point)).toEqual([[0.75, 0.125]]);
    expect(showsArtSite("settlement", "world", false)).toBe(false);
    expect(showsArtSite("settlement", "world", true)).toBe(true);
    expect(showsArtSite("artefact", "world", true)).toBe(false);
    expect(showsArtSite("artefact", "district", false)).toBe(true);
    expect(showsArtSite("character", "district", true)).toBe(false);
  });

  it("requires a placement and enough detail in the active image at the inherited scale", () => {
    const world = { ...base, scale: "world", span_km: 40000 };
    const child = {
      ...west,
      coverage: [
        [0, 0.25],
        [0.5, 0.25],
        [0.5, 0.75],
        [0, 0.75],
      ],
    };
    const city = entry(10, { properties: [{ key: "Settlement width (km)", value: "12" }] });
    const unplaced = entry(11, { properties: [{ key: "Settlement width (km)", value: "200" }] });
    const [large, close] = planLoreArtwork(
      world,
      [world, child],
      [pin(city)],
      [city, unplaced],
      [],
    );
    expect(large.changes).toEqual([]);
    expect(large.pinOnly).toMatchObject([
      { name: city.name, reason: expect.stringMatching(/pixel/) },
    ]);
    expect(close.spanKm).toBe(20000);
    expect(close.map.span_km).toBeUndefined();
    expect(close.changes).toMatchObject([
      { action: "Add", entryId: city.id, footprint: { diameterKm: 12, pixels: 1.229 } },
    ]);
    const hd = {
      ...world,
      visual_artwork: appendVisual(world, { ...revision(71), width: 4096, height: 2048 }),
    };
    expect(planLoreArtwork(hd, [hd], [pin(city)], [city], [])[0].changes).toHaveLength(1);
  });

  it("keeps a pin-only town out of mixed batches and preserves earlier confirmed artwork", () => {
    const other = entry(11);
    const [first] = planLoreArtwork(base, [base], [pin()], [town], []);
    const saved = { ...base, visual_artwork: recordArtworkSites(base, first.sites) };
    for (const properties of [[], [{ key: "Settlement width (km)", value: "0.01" }]]) {
      const item = { ...town, properties };
      const [mixed] = planLoreArtwork(
        saved,
        [saved],
        [pin(item), pin(other, [0.1, 0.1])],
        [item, other],
        [],
      );
      expect(mixed.pinOnly).toHaveLength(1);
      const batch = commitBatch(mixed, new Set([town.id, other.id]));
      expect(batch.changes).toMatchObject([{ entryId: other.id, action: "Add" }]);
      expect(batch.keep).toEqual(first.sites);
      const [moved] = planLoreArtwork(saved, [saved], [pin(item, [0.7, 0.7])], [item], []);
      expect(moved.changes).toMatchObject([
        { entryId: town.id, action: "Remove", before: [0.375, 0.3125] },
      ]);
      expect(moved.changes[0].after).toBeUndefined();
    }
  });

  it("rechecks an inherited width before a paid render and marks resized artwork for review", () => {
    const parent = { ...base, span_km: 300 };
    const child = {
      ...west,
      coverage: [
        [0, 0.25],
        [0.5, 0.25],
        [0.5, 0.75],
        [0, 0.75],
      ],
    };
    const [initial] = planLoreArtwork(child, [parent, child], [pin()], [town], []);
    const saved = { ...child, visual_artwork: recordArtworkSites(child, initial.sites) };
    const plan = (span_km: number) =>
      planLoreArtwork(saved, [{ ...parent, span_km }, saved], [pin()], [town], [])[0];
    expect(plan(300).changes).toEqual([]);
    const larger = plan(600);
    expect(larger.basis).not.toBe(plan(300).basis);
    expect(larger.changes).toMatchObject([{ entryId: town.id, action: "Revise" }]);
  });

  it("excludes private, draft, historical, hidden, fog and malformed placements", () => {
    const layers = [
      { id: id(30), project_id: project, visible: false, category: "places" },
      { id: id(31), project_id: project, visible: true, category: "fog" },
    ] as Layer[];
    const entries = [
      entry(12, { is_secret: true }),
      entry(13, { properties: [{ key: "_canon_status", value: "draft" }] }),
      entry(14, { realm_id: id(80) }),
      entry(15, { project_id: id(99) }),
    ];
    const pins = entries.map((e) => pin(e));
    for (const invalid of [
      { is_secret: true },
      { is_secret: undefined },
      { valid_from: 0 },
      { valid_to: 15 },
      { layer_id: id(30) },
      { layer_id: id(31) },
      { layer_id: id(32) },
      { project_id: id(99) },
      { kind: "line" },
    ])
      pins.push(pin(town, [0.1, 0.2], base, invalid));
    pins.push(pin(town, [NaN, 0.5]), pin(town, [1.5, 0.5]));
    expect(planLoreArtwork(base, [base], pins, [...entries, town], layers)[0].sites).toEqual([]);
  });
});

describe("Artwork placement records", () => {
  const first = planLoreArtwork(base, [base], [pin()], [town], [])[0];
  const original = { ...base, visual_artwork: recordArtworkSites(base, first.sites) };
  it("stores fingerprints without lore text and detects only visual changes", () => {
    expect(first.first).toBe(true);
    expect(JSON.stringify(original.visual_artwork)).not.toContain(town.name);
    expect(Object.keys(first.sites[0]).sort()).toEqual(["digest", "entryId", "key", "point"]);
    const plan = (e: LoreEntry) => planLoreArtwork(original, [original], [pin()], [e], [])[0];
    expect(plan(town).first).toBe(false);
    expect(plan(town).changes).toEqual([]);
    expect(
      plan({
        ...town,
        properties: [
          { key: "Population", value: "8,400" },
          { key: "secret note", value: "Hidden" },
        ],
      }).changes,
    ).toEqual([]);
    expect(plan({ ...town, summary: "Red roofs" }).changes[0].action).toBe("Revise");
    expect(plan({ ...town, is_secret: true }).changes).toMatchObject([
      { action: "Remove", name: "Former site" },
    ]);
  });

  it("inherits the active record on blend and restores the original or previous artwork's own sites", () => {
    const revised = {
      ...original,
      visual_artwork: appendVisual(original, { ...revision(50), sites: [] }),
    };
    const blended = {
      ...revised,
      visual_artwork: appendVisual(revised, { ...revision(51), kind: "blend" }),
    };
    expect(activeVisual(blended)?.sites).toEqual([]);
    const recorded = { ...blended, visual_artwork: recordArtworkSites(blended, first.sites) };
    expect(activeVisual(recorded)?.sites).toEqual(first.sites);
    expect(
      activeVisual({ ...recorded, visual_artwork: selectVisual(recorded, id(50)) })?.sites,
    ).toEqual([]);
    const restored = { ...recorded, visual_artwork: selectVisual(recorded, null) };
    expect(planLoreArtwork(restored, [restored], [pin()], [town], [])[0].changes).toEqual([]);
    expect(visualHistory(restored)?.originalSites).toEqual(first.sites);
  });

  it("rejects out-of-bounds records and blocks stale artwork", () => {
    expect(() => recordArtworkSites(base, [{ ...first.sites[0], point: [2, 0] }])).toThrow();
    const stale = { ...original, image_path: "changed.webp" };
    expect(() => recordArtworkSites(stale, [])).toThrow();
    expect(planLoreArtwork(stale, [stale], [pin()], [town], [])[0].blocked).toBeTruthy();
  });

  it("preserves deferred moves and removals when only one site is committed", () => {
    const other = entry(11);
    const full = planLoreArtwork(
      base,
      [base],
      [pin(), pin(other, [0.3, 0.3])],
      [town, other],
      [],
    )[0];
    const saved = { ...base, visual_artwork: recordArtworkSites(base, full.sites) };
    const plan = planLoreArtwork(saved, [saved], [pin(town, [0.8, 0.6])], [town, other], [])[0];
    const moved = commitBatch(plan, new Set([town.id]));
    expect(moved.keep.map((s) => s.key)).toEqual([other.id]);
    expect(diffSites(moved.sites, plan.sites, new Map())).toMatchObject([
      { action: "Remove", key: other.id },
    ]);
    const removed = commitBatch(plan, new Set([other.id]));
    expect(diffSites(removed.sites, plan.sites, new Map())).toMatchObject([
      { action: "Move", key: town.id },
    ]);
    expect(commitBatch(plan, new Set()).sites).toEqual(full.sites);
  });

  it("keeps changes beyond the paid pass limit outstanding", () => {
    const entries = Array.from({ length: 82 }, (_, i) => entry(200 + i));
    const plan = planLoreArtwork(
      base,
      [base],
      entries.map((e) => pin(e)),
      entries,
      [],
    )[0];
    const batch = commitBatch(plan, new Set(plan.changes.map((c) => c.key)));
    expect(batch.changes).toHaveLength(80);
    expect(diffSites(batch.sites, plan.sites, new Map())).toHaveLength(2);
  });
});

describe("Commit lore on a drawn world", () => {
  const paper = {
    ...base,
    scale: "world",
    span_km: 1600,
    image_path: project + "/maps/" + base.id + "/blank-v1.webp",
  };
  const land: ArtPin = {
    ...pin(),
    id: id(110),
    kind: "area",
    lore_entry_id: null,
    geometry: [
      [0.1, 0.1],
      [0.45, 0.1],
      [0.45, 0.5],
      [0.1, 0.5],
    ],
  };
  const coast: ArtPin = {
    ...land,
    id: id(111),
    geometry: [
      [0.55, 0.1],
      [0.9, 0.1],
      [0.9, 0.5],
      [0.55, 0.5],
    ],
  };
  const painted = {
    ...paper,
    visual_artwork: appendVisual(paper, {
      ...revision(100),
      kind: "terrain",
      terrain: { [land.id]: "painted" },
    }),
  };

  it("defers unpainted sites and only provides rendered coastlines for the client mask", () => {
    const other = entry(21);
    const pins = [pin(), pin(other, [0.75, 0.25])];
    const blank = planLoreArtwork(paper, [paper], pins, [town, other], [], [land, coast])[0];
    expect(blank.landMask).toEqual([]);
    expect(blank.changes).toHaveLength(0);
    expect(blank.deferred).toBe(2);
    const plan = planLoreArtwork(painted, [painted], pins, [town, other], [], [land, coast])[0];
    expect(plan.landMask).toEqual([land.geometry]);
    expect(plan.changes).toMatchObject([{ action: "Add", entryId: town.id }]);
    expect(plan.deferred).toBe(1);
  });

  it("does not draw or erase in uncharted areas, even after moving a town", () => {
    const sites = planLoreArtwork(painted, [painted], [pin()], [town], [], [land])[0].sites;
    const saved = {
      ...painted,
      visual_artwork: appendVisual(painted, { ...revision(101), sites }),
    };
    expect(activeVisual(saved)?.terrain).toEqual({ [land.id]: "painted" });
    const removed = planLoreArtwork(saved, [saved], [pin(town, [0.9, 0.9])], [town], [], [land])[0];
    expect(removed.changes).toMatchObject([{ action: "Remove", before: [0.375, 0.3125] }]);
    expect(removed.changes[0].after).toBeUndefined();
    const hidden = planLoreArtwork(
      saved,
      [saved],
      [],
      [town],
      [],
      [{ ...land, is_secret: true }],
    )[0];
    expect(hidden.changes).toEqual([]);
    expect(hidden.landMask).toEqual([]);
  });

  it("checks the world mask from child reviews without masking normal child artwork", () => {
    const plans = planLoreArtwork(west, [painted, west], [pin()], [town], [], [land]);
    expect(plans[0].landMask).toBeUndefined();
    expect(plans[0].changes[0].after).toEqual([0.75, 0.125]);
    expect(plans[1].landMask).toEqual([land.geometry]);
    const changed = {
      ...land,
      geometry: [
        [0.2, 0.2],
        [0.5, 0.2],
        [0.5, 0.5],
        [0.2, 0.5],
      ] as Pt[],
    };
    const revised = planLoreArtwork(west, [painted, west], [pin()], [town], [], [changed]);
    expect(revised[1].basis).not.toBe(plans[1].basis);
  });
});
