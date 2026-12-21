import { z } from "zod";
import { catalog } from "./terrain-biomes";
import { shores } from "./terrain-shores";
import type { Mark } from "./terrain-lab";
import type { TerrainScale } from "./terrain-scale";
const pct = z.number().min(0).max(100);
const pos = z.number().positive().max(1e9);
const coord = z.number().min(0).max(1);
export const recipeSchema = z.object({
  biome: z.string().refine((n) => catalog.has(n)),
  color: z.string().regex(/^#[0-9a-f]{6}$/i),
  density: pct,
  moisture: pct,
  climate: z.string().max(80),
  roughness: pct,
  variant: z.number().int().min(0).max(3),
  min: pct,
  max: pct,
  slope: pct,
  protect: z.boolean(),
});
const mark = z
  .object({
    kind: z.enum([
      "Biome",
      "Land",
      "Sea",
      "Shore",
      "Forest",
      "Ridge",
      "Lower",
      "Pin",
      "Boundary",
      "River",
    ]),
    recipe: recipeSchema.optional(),
    shore: z.enum(shores).optional(),
    size: z.number().min(0).max(100000000).optional(),
    strength: pct.optional(),
    feather: pct.optional(),
    widthM: pos.optional(),
    canopyM: pos.optional(),
    entry: z.string().max(100).optional(),
    points: z
      .array(z.tuple([coord, coord]))
      .min(1)
      .max(1502),
  })
  .refine((m) => m.kind === "River" || !m.size || m.size <= 180);
export const documentSchema = z.object({
  version: z.literal(1),
  source: z.string().regex(/^(sample|ocean|[a-f0-9-]{36})$/i),
  project: z.string().uuid(),
  name: z.string().min(1).max(60),
  history: z.array(mark).max(3000),
  redo: z.array(mark).max(3000),
  hidden: z.array(z.string().max(12)).max(4),
  scale: z.object({
    frame: z.object({
      metres: pos,
      origin: z.tuple([z.number(), z.number()]),
      angle: z.number(),
      source: z.string().max(50),
    }),
    surf: pos,
    canopy: pos,
    beach: pos,
  }),
  baseShore: z.enum(shores),
  satellite: z.boolean(),
  scene: z.object({
    tilt: z.number().min(0).max(70),
    sun: z.number().min(0).max(360),
    relief: z.number().min(0).max(200),
    clouds: pct,
    waves: pct,
    hour: z.number().min(0).max(23),
    cycle: z.boolean(),
    foam: pct,
    speed: z.number().min(10).max(200),
  }),
});
export type Document = z.infer<typeof documentSchema>;
export type Snapshot = {
  history: Mark[];
  redo: Mark[];
  hidden: string[];
  scale: TerrainScale;
  baseShore: Document["baseShore"];
  satellite: boolean;
  scene: Document["scene"];
};
export type Revision = { file: string; id: string; time: number; name: string };
export function filename(id: string, name: string) {
  const hex = Array.from(new TextEncoder().encode(name), (v) =>
    v.toString(16).padStart(2, "0"),
  ).join("");
  return [id, Date.now(), crypto.randomUUID(), hex].join("_") + ".json";
}
export function revision(file: string): Revision | null {
  const match =
    /^([a-f0-9-]{36})_(\d{13})_[a-f0-9-]{36}_([0-9a-f]{2,480})\.json$/i.exec(
      file,
    );
  if (!match) return null;
  const name = new TextDecoder().decode(
    Uint8Array.from(match[3].match(/../g) ?? [], (v) => parseInt(v, 16)),
  );
  return { file, id: match[1], time: Number(match[2]), name };
}
export function readDocument(input: unknown, project: string) {
  const doc = documentSchema.parse(input);
  if (doc.project !== project) throw Error("Wrong project");
  return doc;
}
export type Workspace = {
  initial?: Document;
  editable: boolean;
  name: string;
  save: (name: string, data: Snapshot, copy: boolean) => Promise<void>;
  dirty: (value: boolean) => void;
};
