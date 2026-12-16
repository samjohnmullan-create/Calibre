import { z } from "zod";
import { MAX_APPROVED_COASTLINE_VERTICES } from "./approved-coastlines";
import { layerRevision } from "./atlas-layer-model";
import { outlineError } from "./atlas-outline-edit";
import type { Pt } from "./geometry";
import { polygonArea } from "./landmass";
import { acceptableCoastArea, organicFittedCoast } from "./organic-coastline";
import { simplifySphericalRing } from "./spherical-crust";
import { ringsMeet } from "./world-geology";

const brushSchema = z.enum([
  "mountain",
  "forest",
  "cliff",
  "beach",
  "river",
  "lake",
  "desert",
  "snow",
  "volcano",
  "marsh",
  "grassland",
  "glacier",
  "savanna",
  "tundra",
  "jungle",
  "earth",
  "meadow",
  "heather",
  "taiga",
  "autumn",
  "redsand",
  "saltflat",
  "badlands",
  "scree",
  "mangrove",
  "peat",
  "moss",
  "basalt",
  "farmland",
  "cobblestone",
  "blight",
  "crystal",
  "erase",
]);
export type Brush = z.infer<typeof brushSchema>;
const coordinate = z.number().finite().min(0).max(1);
const point = z.tuple([coordinate, coordinate]);
const strokeSchema = z.object({
  brush: brushSchema,
  // Preserve the absence of this flag on legacy strokes for saved artwork digests.
  // Only the brush ID chooses a bundled material. Never accept user-supplied URLs.
  texture: z.literal(true).optional(),
  tip: z.enum(["crisp", "scatter"]).optional(),
  // Older strokes without a percentage retain their original brush falloff and artwork digest.
  feather: z.number().int().min(0).max(100).optional(),
  points: z.array(point).min(1).max(1024, "Draw a shorter stroke."),
  width: z.number().finite().positive().max(0.5),
});
export type Stroke = z.infer<typeof strokeSchema>;

function ringError(ring: Pt[]): string | null {
  if (ring.length > MAX_APPROVED_COASTLINE_VERTICES)
    return "Simplify this coastline before saving.";
  const issue = outlineError(ring, true);
  if (issue) return issue;
  return polygonArea(ring) < 1e-6 ? "Draw a larger land outline." : null;
}

export const drawLandSchema = z.object({
  id: z.string().uuid(),
  name: z
    .string()
    .trim()
    .min(1, "Name this landmass.")
    .max(120, "Use up to 120 characters for the name."),
  ring: z.array(point).superRefine((ring, ctx) => {
    const message = ringError(ring);
    if (message) ctx.addIssue({ code: "custom", message });
  }),
  strokes: z
    .array(strokeSchema)
    .max(300, "A landmass can have up to 300 strokes.")
    .refine(
      (strokes) => strokes.reduce((total, s) => total + s.points.length, 0) <= 16384,
      "This landmass has too many brush points. Undo a stroke or use a wider brush.",
    ),
  loreId: z.string().uuid().nullish(),
});
export type DrawLand = z.infer<typeof drawLandSchema>;

/** Rings use implicit closure. Reduce pointer jitter before simplifying in the 2:1 map frame. */
export function cleanRing(points: Pt[]): Pt[] {
  const ring: Pt[] = [];
  const close = (a: Pt, b: Pt) => Math.hypot(2 * (a[0] - b[0]), a[1] - b[1]) < 0.0003;
  for (const p of points) {
    if (p.length !== 2 || p.some((n) => !Number.isFinite(n) || n < 0 || n > 1)) return [];
    if (!ring.length || !close(ring[ring.length - 1], p)) ring.push([...p]);
  }
  while (ring.length > 1 && close(ring[0], ring[ring.length - 1])) ring.pop();
  if (ring.length <= 3) return ring;

  // Bound recursion on very long pen traces. Never truncate the tail of the coastline.
  const samples =
    ring.length <= 2048
      ? ring
      : Array.from({ length: 2048 }, (_, i) => ring[Math.round((i * (ring.length - 1)) / 2047)]);
  for (const tolerance of [0.00065, 0.0013, 0.0026, 0.0052]) {
    const candidate = simplifySphericalRing(samples, tolerance);
    if (candidate.length < 3) break;
    if (candidate.length <= MAX_APPROVED_COASTLINE_VERTICES) return candidate;
  }
  // Keep undersized or over-budget input intact so the editor can explain the issue.
  return samples;
}

export function validateLand(land: DrawLand, others: DrawLand[]): string | null {
  const result = drawLandSchema.safeParse(land);
  if (!result.success) return result.error.issues[0].message;
  const conflict = others.find((other) => other.id !== land.id && ringsMeet(land.ring, other.ring));
  return conflict ? "Leave a gap between this coastline and " + conflict.name + "." : null;
}

/** Always use the original sketch as input when moving the detail slider. */
export function naturalise(ring: Pt[], amount: number): Pt[] {
  if (Number.isFinite(amount) && amount > 0 && !ringError(ring)) {
    const seed = Math.round(ring[0][0] * 1e6) ^ Math.imul(Math.round(ring[0][1] * 1e6), 16777619);
    // Keep narrow inlets open and shrink the effect near map edges.
    for (let strength = Math.min(amount, 1); strength > 0.001; strength /= 2) {
      const candidate = organicFittedCoast(
        ring,
        seed,
        strength,
        MAX_APPROVED_COASTLINE_VERTICES,
        [],
      );
      if (!ringError(candidate) && acceptableCoastArea(candidate, ring)) return candidate;
    }
  }
  return ring.map(([x, y]) => [x, y]);
}

/** Labels and local IDs are overlays. Stroke order, erasing and lore links affect the painting. */
export function landDigest(land: DrawLand): string {
  return layerRevision({
    ring: land.ring,
    strokes: land.strokes.map(({ brush, points, width, texture, tip, feather }) => ({
      brush,
      points,
      width,
      texture,
      tip,
      feather,
    })),
    loreId: land.loreId ?? null,
  });
}

/** A reshaped continent can retain old brush paths in the undo history.
 * Only describe paths with a centre or crossing on the current land. */
export function strokesOnLand(land:DrawLand) {
  return land.strokes.filter(stroke=>stroke.points.some((p,i)=>
    ringsMeet(land.ring,i?[stroke.points[i-1],p]:[p])));
}
