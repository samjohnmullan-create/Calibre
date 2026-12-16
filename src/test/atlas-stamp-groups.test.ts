// @vitest-environment node
import { expect, it } from "vitest";
import { terrainStampPrompt } from "@/lib/ek/ai/atlas-stamp-prompt.server";
import { stampIcon, stampInfo, stampKinds } from "@/lib/ek/atlas-stamps";

function placement(icon: string, x = 0.375, y = 0.625, layer = "visible") {
  return {
    style: { icon, marker_scale: 1.25 },
    geometry: [[x, y]],
    layer_id: layer,
    label: "untrusted marker text",
  };
}
function mapWith(...rows: ReturnType<typeof placement>[]) {
  const query = {
    select: () => query,
    eq: () => query,
    like: () => query,
    is: () => query,
    order: () => query,
    range: async (start: number, end: number) => ({ data: rows.slice(start, end + 1) }),
    data: [
      { id: "visible", category: "natural", visible: true },
      { id: "hidden", category: "natural", visible: false },
      { id: "fog", category: "fog", visible: true },
    ],
  };
  return { from: () => query } as never;
}
function groupsOf(prompt: string): Record<string, number[][]> {
  return JSON.parse(prompt.slice(prompt.indexOf("{")));
}
it("guides biome transitions and explicit fantasy placements in the current crop", async () => {
  const dunes = stampIcon("dunes", 1),
    crystals = stampIcon("crystals", 3);
  const prompt = await terrainStampPrompt(
    mapWith(placement(dunes), placement(crystals, 0.5, 0.5), placement(crystals, 0.625, 0.375)),
    "world",
    "map",
    { x0: 0.25, y0: 0.25, x1: 0.75, y1: 0.75 },
  );
  expect(groupsOf(prompt)).toEqual({
    ["Biome / Dunes / " + stampInfo(dunes)!.label]: [[0.25, 0.75, 1.25]],
    ["Fantasy / Crystals / " + stampInfo(crystals)!.label]: [
      [0.5, 0.5, 1.25],
      [0.75, 0.25, 1.25],
    ],
  });
  expect(prompt).toMatch(/gradual transitions/);
  expect(prompt).toMatch(/fantasy landmarks only at their listed locations/);
  expect(prompt).toMatch(/subpixel details/);
  expect(prompt).toMatch(/never authorize buildings, settlements or roads/);
  expect(prompt).not.toMatch(/untrusted marker text/);
});
it("limits guidance to visible, recognized placements within the selected coast", async () => {
  const crystal = stampIcon("crystals", 0);
  const db = mapWith(
    placement(stampIcon("forest", 0)),
    placement(crystal, 0.85),
    placement(crystal, 0.5, 0.5, "hidden"),
    placement(crystal, 0.5, 0.5, "fog"),
    placement("terrain-overhead-crystals-999"),
    placement("terrain-angled-dunes-0"),
  );
  const guide = await terrainStampPrompt(db, "p", "m", undefined, [
    [0.25, 0.25],
    [0.75, 0.25],
    [0.75, 0.75],
    [0.25, 0.75],
  ]);
  expect(groupsOf(guide)).toEqual({ "Forest / Blue pine forest": [[0.375, 0.625, 1.25]] });
  expect(guide).not.toMatch(/biome|fantasy|crystal|dune/i);
});
it("keeps ruins uninhabited without leaking other landmarks into the scene", async () => {
  const db = mapWith(
    placement(stampIcon("ruins", 1)),
    placement(stampIcon("portal", 3), 0.2, 0.5, "hidden"),
  );
  const guide = await terrainStampPrompt(db, "p", "m");
  expect(guide).toContain("Fantasy / Ruins /");
  expect(guide).toContain("Leave them uninhabited");
  expect(guide).not.toMatch(/Portals|Solar gate|Blend each biome/);
});
it("identifies water and architectural overlays without adding buildings or changing water courses", async () => {
  const guide = await terrainStampPrompt(
    mapWith(
      placement(stampIcon("reef", 3)),
      placement(stampIcon("bridge", 2)),
      placement(stampIcon("spire", 0)),
      placement(stampIcon("windmill", 3), 0.1, 0.5, "hidden"),
    ),
    "p",
    "m",
  );
  expect(groupsOf(guide)).toEqual({
    "Water / Reefs / Lilac coral reef": [[0.375, 0.625, 1.25]],
    "Structure / Bridges / Red roofed bridge": [[0.375, 0.625, 1.25]],
    "Fantasy / Spires / Violet star spire": [[0.375, 0.625, 1.25]],
  });
  expect(guide).toContain("Do not cut new channels");
  expect(guide).toContain("Do not paint the structures");
  expect(guide).toContain("never authorize buildings, settlements or roads");
  const onlyWater = await terrainStampPrompt(
    mapWith(
      placement(stampIcon("hotspring", 1)),
      placement(stampIcon("watchtower", 0), 0.2, 0.5, "hidden"),
    ),
    "p",
    "m",
  );
  expect(onlyWater).not.toMatch(/overlays|watchtower/i);
});
it("retains all registered kinds and variants in a large bounded guide", async () => {
  const rows = [];
  for (const { id, group } of stampKinds) {
    const views = group === "terrain" ? (["angled", "overhead"] as const) : (["overhead"] as const);
    for (const view of views)
      for (let variant = 0; variant < 4; variant++) {
        rows.push(placement(stampIcon(id, variant, view), 0.12345, 0.56789));
      }
  }
  const guide = await terrainStampPrompt(mapWith(...rows, ...rows, ...rows, ...rows), "p", "m");
  const groups = groupsOf(guide);
  expect(Object.keys(groups)).toHaveLength(rows.length);
  expect(Object.values(groups).flat().length).toBeLessThanOrEqual(256);
  expect(guide.length).toBeLessThan(14000);
});

it("uses an optional validated fourth value for a rotated stamp and ignores hidden angles", async () => {
  const row = placement(stampIcon("bridge", 1));
  const turned = { ...row, style: { ...row.style, stamp_rotation: 90 } };
  const invalid = { ...row, style: { ...row.style, stamp_rotation: "90" } };
  const prompt = await terrainStampPrompt(mapWith(turned, invalid), "p", "m");
  expect(prompt).toContain("clockwise rotation in degrees");
  expect(groupsOf(prompt)).toEqual({
    "Structure / Bridges / Stone bridge": [
      [0.375, 0.625, 1.25, 90],
      [0.375, 0.625, 1.25],
    ],
  });
  const plain = await terrainStampPrompt(
    mapWith({ ...turned, layer_id: "hidden" }, invalid),
    "p",
    "m",
  );
  expect(plain).not.toContain("clockwise rotation");
});

it("includes satellite landform labels in its guide while preserving physical geography", async () => {
  const guide = await terrainStampPrompt(
    mapWith(placement(stampIcon("riverdelta", 0)), placement(stampIcon("karst", 3))),
    "world", "map",
  );
  expect(groupsOf(guide)).toEqual({
    "Satellite landform / River deltas / Braided river delta": [[0.375, 0.625, 1.25]],
    "Satellite landform / Karst formations / Limestone tor field": [[0.375, 0.625, 1.25]],
  });
  expect(guide).toContain("preserving the actual heightfield and coastline");
  expect(guide).toContain("do not invent rivers");
});
