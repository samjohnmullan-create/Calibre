// @vitest-environment node
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { expect, it, vi } from "vitest";
import { imageSize } from "image-size";
import { terrainStampPrompt } from "@/lib/ek/ai/atlas-stamp-prompt.server";
import {
  nextStampVariant,
  stampIcon,
  stampImage,
  stampInfo,
  stampKinds,
} from "@/lib/ek/atlas-stamps";

it("ships 188 overhead and 16 angled transparent images with unique names and trusted paths", () => {
  const labels = new Set(),
    images = new Set(),
    hashes = new Set();
  let overhead = 0;
  for (const [group, count] of [
    ["terrain", 4],
    ["satellite", 7],
    ["biomes", 12],
    ["fantasy", 16],
    ["structures", 4],
    ["water", 4],
  ] as const)
    expect(stampKinds.filter((kind) => kind.group === group)).toHaveLength(count);
  for (const { id, group } of stampKinds) {
    const views = group === "terrain" ? (["overhead", "angled"] as const) : (["overhead"] as const);
    if (group !== "terrain") expect(stampInfo(stampIcon(id, 0, "angled"))).toBeUndefined();
    for (const view of views)
      for (let i = 0; i < 4; i++) {
        const icon = stampIcon(id, i, view);
        const info = stampInfo(icon)!;
        expect(info).toMatchObject({ kind: id, variant: i, view, group });
        expect(info.image).toBe(`/atlas-stamps/${view}-${id}-${i}.webp`);
        if (view === "overhead") overhead++;
        const data = readFileSync("public" + info.image);
        hashes.add(createHash("sha256").update(data).digest("hex"));
        expect(imageSize(data)).toMatchObject({ width: 288, height: 288, type: "webp" });
        expect(data.includes(Buffer.from("ALPH"))).toBe(true);
        labels.add(info.label);
        images.add(info.image);
        const fresh = nextStampVariant(i);
        expect([0, 1, 2, 3]).toContain(fresh);
        expect(fresh).not.toBe(i);
      }
  }
  expect(overhead).toBe(188);
  expect(labels.size).toBe(204);
  expect(images.size).toBe(204);
  expect(hashes.size).toBe(204);
  expect(stampImage("https://other.invalid")).toBeUndefined();
  expect(stampImage("terrain-overhead-cave-4")).toBeUndefined();
});
const stamp = (icon: string, x = 0.375, y = 0.625, layer_id: string | null = "natural") => ({
  style: { icon, marker_scale: 1.5 },
  geometry: [[x, y]],
  layer_id,
  label: "not authorised",
  note: "not authorised",
});
function database(rows: ReturnType<typeof stamp>[], failed = false) {
  const q = {
    select: () => q,
    order: () => q,
    eq: vi.fn(() => q),
    like: () => q,
    is: vi.fn(() => q),
    data: [
      { id: "fog", category: "fog", visible: true },
      { id: "natural", category: "natural", visible: true },
      { id: "hidden", category: "biomes", visible: false },
    ],
    range: vi.fn(async (a: number, b: number) => ({ data: rows.slice(a, b + 1), error: failed })),
  };
  return { db: { from: () => q } as never, q };
}
it("projects allowed saved stamps into the chosen area, excluding fog and hidden layers", async () => {
  const { db, q } = database([
    stamp(stampIcon("cave", 2)),
    stamp(stampIcon("forest", 0), 0.75, 0.75, null),
    stamp(stampIcon("rocks", 2), 0.375, 0.625, "hidden"),
    stamp(stampIcon("rocks", 1), 0.375, 0.625, "fog"),
    stamp(stampIcon("grove", 2), 0.375, 0.625, "deleted"),
    stamp("terrain-secret"),
    stamp(stampIcon("forest", 1), 0.1, 0.4),
  ]);
  const text = await terrainStampPrompt(db, "project", "map", {
    x0: 0.25,
    y0: 0.25,
    x1: 0.75,
    y1: 0.75,
  });
  expect(text).toContain('Cave / Twin cave openings":[[0.25,0.75,1.5]]');
  expect(text).toContain('Forest / Blue pine forest":[[1,1,1.5]]');
  expect(text).not.toMatch(/Rocks|Grove|Dense oak|not authorised|secret/);
  for (const [key, value] of [
    ["map_id", "map"],
    ["project_id", "project"],
    ["is_secret", false],
    ["kind", "marker"],
  ])
    expect(q.eq).toHaveBeenCalledWith(key, value);
  for (const key of ["lore_entry_id", "valid_to", "valid_from"])
    expect(q.is).toHaveBeenCalledWith(key, null);
});
it("reads every page and retains rare caves inside a bounded guide", async () => {
  const rows = Array.from({ length: 1000 }, () => stamp(stampIcon("forest", 2)));
  rows.push(stamp(stampIcon("cave", 3, "angled")));
  const { db, q } = database(rows);
  const guide = await terrainStampPrompt(db, "project", "map");
  expect(q.range).toHaveBeenCalledTimes(3);
  expect(guide).toContain("Round rocky cave");
  expect(guide.length).toBeLessThan(7000);
});
it("distinguishes no stamps from a failed read", async () => {
  expect(await terrainStampPrompt(database([]).db, "p", "m")).toBe("");
  await expect(terrainStampPrompt(database([], true).db, "p", "m")).rejects.toThrow(/read/);
});
