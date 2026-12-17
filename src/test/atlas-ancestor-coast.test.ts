// @vitest-environment node
import { describe, expect, it, vi } from "vitest";
import type { MapRow } from "@/lib/ek/api";
import { inheritedCoast } from "@/lib/ek/atlas-ancestor-coast";
import type { Coast } from "@/lib/ek/atlas-detail-ocean";
import { bbox, coverageFromAffine, type Affine, type Pt } from "@/lib/ek/geometry";

const inset: Affine = [.5, 0, .25, 0, .5, .25];
function map(id: string, parent: string | null, transform: Affine = inset): MapRow {
  return {
    id, parent_map_id: parent, image_path: id + ".png", project_id: "p", realm_id: "realm",
    updated_at: "now", generated: !!parent, calibration_status: "approximate",
    transform, coverage: coverageFromAffine(transform),
  } as MapRow;
}
const world = map("world", null), region = map("region", world.id), child = map("bay", region.id);
const rectangle = (x: number, y: number, w: number, h: number): Pt[] =>
  [[x,y], [x+w,y], [x+w,y+h], [x,y+h]];
const registered: Coast = {
  landmasses: [rectangle(0, 0, .5, 1)],
  lakes: [
    { name: "Inlet", pts: rectangle(.125, .375, .25, .25) },
    { name: "Off-frame", pts: rectangle(0, 0, .125, .125) },
  ],
};

describe("registered ocean through generated crops", () => {
  it("projects a nested coast once per hop, preserving enclosing land and clipping lakes", async () => {
    // The ancestor reader has already projected world geometry into region space.
    const read = vi.fn(async (m: MapRow) => ({ tf: inset, coast: m.id === region.id ? registered : null }));
    const result = await inheritedCoast(child, [child, region, world], read);
    expect(read.mock.calls.map(([m]) => m.id)).toEqual(["bay", "region"]);
    expect(result?.landmasses).toEqual([rectangle(-.5, -.5, 1, 2)]);
    expect(result?.lakes.map(l => l.name)).toEqual(["Inlet"]);
    expect(bbox(result!.lakes[0].pts)).toEqual({ x0: 0, y0: .25, x1: .25, y1: .75 });
    expect(registered.lakes).toHaveLength(2);
  });

  it("uses a nearer saved lake file even when the intermediate map has no plan", async () => {
    const turn: Affine = [0, -.5, .75, .5, 0, .25];
    const rotated = map("town", region.id, turn);
    const result = await inheritedCoast(rotated, [rotated, region, world], async m =>
      m.id === region.id ? { tf: inset, coast: registered } :
        { tf: turn, coast: null, parentLakes: [{ name: "Local", pts: rectangle(.25, .375, .125, .25) }] });
    expect(result?.lakes.map(l => l.name)).toEqual(["Local"]);
    expect(bbox(result!.lakes[0].pts)).toEqual({ x0: .25, y0: .75, x1: .75, y1: 1 });
  });

  it("stops at the first registered parent without projecting twice", async () => {
    const read = vi.fn(async () => ({ tf: inset, coast: registered }));
    const result = await inheritedCoast(child, [child, region, world], read);
    expect(read).toHaveBeenCalledOnce();
    expect(result?.landmasses).toEqual(registered.landmasses);
  });

  it("does not read an unauthorised, stale, missing, or invalid registration", async () => {
    const read = vi.fn(async () => ({ tf: inset, coast: registered }));
    for (const rows of [[child], [{ ...child, updated_at: "changed" }, region],
      [child, { ...region, project_id: "other" }], [child, { ...region, realm_id: "other" }]]) {
      expect(await inheritedCoast(child, rows, read)).toBeNull();
    }
    for (const m of [world, { ...child, generated: false }, { ...child, calibration_status: "uncalibrated" },
      map("bad", region.id, [1,0,0,0,0,0]), map("outside", region.id, [1,0,.1,0,1,0])]) {
      expect(await inheritedCoast(m, [m, region], read)).toBeNull();
    }
    expect(read).not.toHaveBeenCalled();
  });

  it("stops cycles and prevents crossing realms via a shared map", async () => {
    const read = vi.fn(async () => ({ tf: inset, coast: null }));
    expect(await inheritedCoast(child, [child, map(region.id, child.id)], read)).toBeNull();
    expect(read).toHaveBeenCalledOnce();
    read.mockClear();
    expect(await inheritedCoast(child, [child, { ...region, realm_id: null },
      { ...world, realm_id: "other" }], read)).toBeNull();
    expect(read).toHaveBeenCalledOnce();
    await expect(inheritedCoast(child, [child, region], async () => { throw Error("Access failed"); }))
      .rejects.toThrow("Access failed");
  });
});
