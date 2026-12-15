// @vitest-environment node
import { describe, expect, it, vi } from "vitest";
import {
  artworkSpan,
  refreshTowns,
  verifyDetailTowns,
} from "@/lib/ek/ai/atlas-placed-towns.server";
import { detailContextSchema } from "@/lib/ek/atlas-detail-context";

const id = (n: number) => "00000000-0000-4000-8000-" + String(n).padStart(12, "0");
const project = id(1);
const realm = id(2);
const root = { id: id(3), project_id: project, parent_map_id: null, span_km: 800, realm_id: realm };
const parent = {
  id: id(4),
  project_id: project,
  parent_map_id: root.id,
  span_km: null,
  realm_id: realm,
  coverage: [
    [0.25, 0.1],
    [0.5, 0.1],
    [0.5, 0.6],
    [0.25, 0.6],
  ],
};
const town = {
  id: id(5),
  project_id: project,
  type: "settlement",
  realm_id: realm,
  name: "Redvale",
  is_secret: false,
  updated_at: "2026-12-01T00:00:00Z",
  properties: [
    { key: "Population", value: "2500" },
    { key: "Diameter (km)", value: "2" },
  ],
};
const pin = {
  id: id(6),
  project_id: project,
  map_id: parent.id,
  kind: "marker",
  is_secret: false,
  geometry: [[0.375, 0.5]],
  lore_entry_id: town.id,
};
const crop = JSON.stringify({ x0: 0.25, x1: 0.75, y0: 0.125, y1: 0.625 });
function context() {
  return detailContextSchema.parse({
    version: 1,
    scale: "region",
    widthKm: 7,
    omitted: 0,
    registeredPhysical: false,
    focus: { name: town.name, type: "settlement", code: "A1", artwork: true },
    subject: [],
    geography: {
      setting: "inland",
      elevationM: null,
      latitude: null,
      meanTemperatureC: null,
      coastKm: null,
      riverKm: null,
      lakeKm: null,
    },
    anchors: [
      {
        code: "A1",
        kind: "marker",
        type: "settlement",
        name: town.name,
        point: [0.25, 0.75],
        artwork: true,
        placementId: pin.id,
        entryVersion: town.updated_at,
        summary: "",
        facts: [],
        footprint: { diameterKm: 99, pixels: 990, fraction: 0.99, source: "client" },
      },
    ],
  });
}

type RecordSet = Record<string, Record<string, unknown>[]>;
type DB = Parameters<typeof artworkSpan>[0];
// Apply the real query predicates, including map, project, visibility and ID.
// Returning rows by table name alone would let a missing filter pass unnoticed.
function database(overrides: RecordSet = {}, failing?: string) {
  const data: RecordSet = {
    maps: [root, parent],
    map_features: [pin],
    lore_entries: [town],
    ...overrides,
  };
  const from = vi.fn((table: string) => {
    let rows = data[table];
    if (!rows) throw Error("Unexpected table " + table);
    const error = table === failing ? { message: "Read failed" } : null;
    return {
      select() {
        return this;
      },
      eq(key: string, value: unknown) {
        rows = rows.filter((row) => row[key] === value);
        return this;
      },
      in(key: string, values: unknown[]) {
        rows = rows.filter((row) => values.includes(row[key]));
        return this;
      },
      get data() {
        return rows;
      },
      error,
      async maybeSingle() {
        return { data: rows[0] ?? null, error };
      },
    };
  });
  return { db: { from } as unknown as DB, from };
}
function verify(data: RecordSet = {}, ctx = context(), region = crop) {
  return verifyDetailTowns(database(data).db, project, parent.id, region, ctx, 1000);
}

describe("detail artwork settlement checks", () => {
  it("uses a stored span directly, then follows coverage only when the map has no span", async () => {
    const { db, from } = database();
    expect(await artworkSpan(db, project, root)).toBe(800);
    expect(from).not.toHaveBeenCalled();
    expect(await artworkSpan(db, project, parent)).toBe(200);
    await expect(artworkSpan(database({}, "maps").db, project, parent)).rejects.toThrow(/scale/);
  });

  it("maps crop-local coordinates back to the saved marker and overrides client sizes using physical scale", async () => {
    const ctx = context();
    expect(await verify({}, ctx)).toBe(2500);
    // 800 km world × 1/4 parent × 1/2 crop. A 2 km site spans 20 of 1000 pixels.
    expect(ctx.widthKm).toBe(100);
    expect(ctx.anchors[0].footprint).toEqual({
      diameterKm: 2,
      fraction: 0.02,
      pixels: 20,
      source: "recorded width",
    });
    ctx.focus!.code = "A2";
    expect(await verify({}, ctx)).toBeNull();
  });

  it("skips database reads for overlay-only sites", async () => {
    const ctx = context();
    ctx.anchors[0].artwork = false;
    const { db, from } = database();
    expect(await verifyDetailTowns(db, project, parent.id, crop, ctx, 1000)).toBeNull();
    expect(from).not.toHaveBeenCalled();
  });

  it("rejects invalid frames, stale versions and an incorrect saved coordinate", async () => {
    await expect(
      verify({}, context(), JSON.stringify({ x0: 0.3, x1: 0.2, y0: 0, y1: 1 })),
    ).rejects.toThrow();
    const stale = context();
    stale.anchors[0].entryVersion = "older";
    await expect(verify({}, stale)).rejects.toThrow(/lore changed/);
    const moved = context();
    moved.anchors[0].point = [0.26, 0.75];
    await expect(verify({}, moved)).rejects.toThrow(/moved/);
  });
  it.each<[string, RecordSet]>([
    ["missing map", { maps: [] }],
    ["missing pin", { map_features: [] }],
    ["wrong map", { map_features: [{ ...pin, map_id: root.id }] }],
    ["wrong project", { map_features: [{ ...pin, project_id: id(99) }] }],
    ["secret marker", { map_features: [{ ...pin, is_secret: true }] }],
    ["non-marker geometry", { map_features: [{ ...pin, kind: "area" }] }],
    ["invalid position", { map_features: [{ ...pin, geometry: [[2, 0.5]] }] }],
    ["missing entry", { lore_entries: [] }],
    ["non-settlement", { lore_entries: [{ ...town, type: "landmark" }] }],
    ["foreign realm", { lore_entries: [{ ...town, realm_id: id(98) }] }],
    ["renamed entry", { lore_entries: [{ ...town, name: "Oldvale" }] }],
    ["secret lore", { lore_entries: [{ ...town, is_secret: true }] }],
    [
      "draft lore",
      {
        lore_entries: [
          { ...town, properties: [...town.properties, { key: "_canon_status", value: "draft" }] },
        ],
      },
    ],
    ["unknown size", { lore_entries: [{ ...town, properties: [] }] }],
    [
      "subpixel size",
      { lore_entries: [{ ...town, properties: [{ key: "Diameter (km)", value: "0.01" }] }] },
    ],
  ])("refuses to draw a town with %s", async (_why, data) => {
    await expect(verify(data)).rejects.toThrow();
  });
});

const site = { key: pin.id, entryId: town.id, point: [0.375, 0.5], digest: "saved" };
function refreshMap(active = false) {
  const basis = "map.webp",
    revision = id(7);
  return {
    id: parent.id,
    project_id: project,
    realm_id: realm,
    scale: "region",
    image_path: basis,
    width: 2000,
    height: 1000,
    visual_artwork: {
      version: 1,
      basis,
      originalSites: [site],
      active: active ? revision : null,
      revisions: [
        {
          id: revision,
          path: project + "/maps/" + parent.id + "/visual-" + revision + ".png",
          createdAt: "2026-12-10T00:00:00Z",
          kind: "lore",
          width: 2000,
          height: 1000,
          children: [],
          sites: [{ ...site, point: [0.6, 0.2] }],
        },
      ],
    },
  };
}
describe("refresh approved settlement sites", () => {
  it("keeps only matching public canonical sites in the current artwork revision", async () => {
    const moved = { ...pin, id: id(8), geometry: [[0.6, 0.2]] };
    const fresh = { ...pin, id: id(9), geometry: [[0.9, 0.4]], lore_entry_id: id(10) };
    const { db } = database({
      map_features: [pin, moved, fresh],
      lore_entries: [town, { ...town, id: id(10) }],
    });
    expect(await refreshTowns(db, refreshMap(), 200, 2000)).toEqual([
      { x: 0.375, y: 0.5, diameterKm: 2, pixels: 20 },
    ]);
    expect(await refreshTowns(db, refreshMap(true), 200, 2000)).toEqual([
      { x: 0.6, y: 0.2, diameterKm: 2, pixels: 20 },
    ]);
  });
  it("does not create towns from unreviewed pins when no sites are recorded", async () => {
    const { db, from } = database();
    expect(await refreshTowns(db, { ...refreshMap(), visual_artwork: null }, 200, 2000)).toEqual(
      [],
    );
    expect(from).not.toHaveBeenCalled();
  });
  it.each<[string, RecordSet]>([
    ["moved", { map_features: [{ ...pin, geometry: [[0.374, 0.5]] }] }],
    ["removed", { map_features: [] }],
    ["invalid", { map_features: [{ ...pin, geometry: [] }] }],
    ["secret pin", { map_features: [{ ...pin, is_secret: true }] }],
    ["secret lore", { lore_entries: [{ ...town, is_secret: true }] }],
    ["other world", { lore_entries: [{ ...town, realm_id: id(40) }] }],
    [
      "non-canonical",
      {
        lore_entries: [
          { ...town, properties: [...town.properties, { key: "_canon_status", value: "draft" }] },
        ],
      },
    ],
    ["unknown size", { lore_entries: [{ ...town, properties: [] }] }],
    [
      "subpixel",
      { lore_entries: [{ ...town, properties: [{ key: "Diameter (km)", value: "0.01" }] }] },
    ],
  ])("omits %s sites", async (_why, data) => {
    expect(await refreshTowns(database(data).db, refreshMap(), 200, 2000)).toEqual([]);
  });
  it("does not confuse failed reads with a map empty of towns", async () => {
    await expect(
      refreshTowns(database({}, "map_features").db, refreshMap(), 200, 2000),
    ).rejects.toThrow(/verify/);
  });
});
