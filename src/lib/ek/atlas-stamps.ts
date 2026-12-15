import type { Pt } from "./geometry";

export type StampPlacement = { point: Pt; icon: string; scale: number };
export const stampKinds = [
  { id: "forest", name: "Forest" },
  { id: "cave", name: "Cave" },
  { id: "rocks", name: "Rocks" },
  { id: "grove", name: "Grove" },
] as const;
export type StampKind = (typeof stampKinds)[number]["id"];
export type StampView = "overhead" | "angled";
export function stampIcon(kind: StampKind, variant: number, view: StampView = "overhead") {
  return "terrain-" + view + "-" + kind + "-" + variant;
}

// One catalogue supplies names to the picker, marker inspector and map builder.
// Never treat arbitrary icon metadata as a URL, label or model instruction.
const descriptions = {
  overhead: {
    forest: ["Blue pine forest", "Dense oak forest", "Dark fir forest", "Autumn beech forest"],
    cave: [
      "Rock fissure cave",
      "Mossy sinkhole cave",
      "Twin cave openings",
      "Root-lined cave opening",
    ],
    rocks: ["Granite ridge", "Mossy boulder field", "Slate outcrop", "Pale limestone slabs"],
    grove: ["Leafy grove", "Scattered mixed grove", "Oak grove", "Pine and oak grove"],
  },
  angled: {
    forest: ["Spruce forest", "Old oak forest", "Mixed pine and birch forest", "Fir forest"],
    cave: ["Low limestone cave", "Cliff cleft cave", "Triangular cave mouth", "Round rocky cave"],
    rocks: ["Slanted crags", "Weathered rock ledges", "Jagged stone spires", "Low boulders"],
    grove: ["Small oak grove", "Birch grove", "Sunlit broadleaf grove", "Open woodland grove"],
  },
};
const catalogue = new Map<
  string,
  { kind: StampKind; name: string; label: string; image: string; view: StampView; variant: number }
>();
for (const { id, name } of stampKinds) {
  for (const view of ["overhead", "angled"] as const) {
    descriptions[view][id].forEach((label, variant) => {
      catalogue.set(stampIcon(id, variant, view), {
        kind: id,
        name,
        label,
        view,
        variant,
        image: "/atlas-stamps/" + view + "-" + id + "-" + variant + ".webp",
      });
    });
  }
}
export function stampInfo(icon?: string) {
  return icon ? catalogue.get(icon) : undefined;
}
export function stampImage(icon?: string) {
  return stampInfo(icon)?.image;
}

// Select once per placement. The variant travels with moves, saves and undo.
export function nextStampVariant(previous?: number): number {
  if (previous == null || !Number.isInteger(previous) || previous < 0 || previous > 3)
    return Math.floor(Math.random() * 4);
  return (previous + 1 + Math.floor(Math.random() * 3)) % 4;
}
