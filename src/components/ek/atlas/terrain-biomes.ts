import { noise, unit, type Mark } from "./terrain-lab";
export type Recipe = {
  biome: string;
  variant: number;
  density: number;
  moisture: number;
  roughness: number;
  climate: string;
  color: string;
  min: number;
  max: number;
  slope: number;
  protect: boolean;
};
type Family =
  "Forest" | "Grass" | "Sand" | "Rock" | "Marsh" | "Ice" | "Water" | "Fantasy";
type Spec = {
  name: string;
  family: Family;
  climate: string;
  color: string;
  density: number;
  moisture: number;
};
const group = (
  family: Family,
  rows: [string, string, string, number, number][],
): Spec[] =>
  rows.map(([name, climate, color, density, moisture]) => ({
    name,
    family,
    climate,
    color: "#" + color,
    density,
    moisture,
  }));
export const library = [
  ...group("Forest", [
    ["Rainforest", "Tropical", "175942", 94, 93],
    ["Broadleaf forest", "Temperate", "436637", 82, 66],
    ["Pine forest", "Boreal", "274c40", 78, 52],
    ["Ancient growth", "Temperate", "24412c", 97, 72],
    ["Autumn woods", "Temperate", "9b6134", 75, 56],
  ]),
  ...group("Grass", [
    ["Meadow", "Temperate", "8fa655", 72, 55],
    ["Savannah", "Tropical", "b69f55", 40, 25],
    ["Steppe", "Arid", "a99970", 23, 16],
    ["Alpine pasture", "Alpine", "748863", 56, 40],
    ["Wild heath", "Temperate", "816176", 68, 50],
  ]),
  ...group("Sand", [
    ["Red dunes", "Arid", "b56736", 12, 4],
    ["Golden dunes", "Arid", "dbb678", 7, 3],
    ["Salt flats", "Arid", "e1daca", 4, 5],
    ["Coral sand", "Tropical", "e2d3a9", 20, 42],
    ["Black sand", "Volcanic", "393c40", 24, 15],
  ]),
  ...group("Rock", [
    ["Granite", "Alpine", "888784", 59, 22],
    ["Basalt", "Volcanic", "47454a", 70, 9],
    ["Badlands", "Arid", "9f644c", 75, 7],
    ["Limestone", "Temperate", "bcb399", 55, 28],
    ["Lava field", "Volcanic", "862f19", 89, 1],
  ]),
  ...group("Marsh", [
    ["Mangroves", "Tropical", "365d41", 90, 96],
    ["Peat bog", "Cool", "66563b", 62, 91],
    ["Reed marsh", "Temperate", "787c40", 75, 90],
    ["Flooded woodland", "Tropical", "29554c", 83, 94],
    ["River delta", "Warm", "6d8960", 58, 87],
  ]),
  ...group("Ice", [
    ["Powder snow", "Polar", "f2f5f7", 44, 70],
    ["Blue glacier", "Polar", "a9cedb", 76, 73],
    ["Permafrost", "Boreal", "a6ada3", 36, 32],
    ["Tundra", "Boreal", "92885e", 38, 34],
    ["Ice cap", "Polar", "dceaf3", 55, 19],
  ]),
  ...group("Water", [
    ["Deep ocean", "Marine", "102f48", 31, 100],
    ["Lagoon", "Tropical", "39aaa1", 43, 100],
    ["Coral reef", "Tropical", "56bda6", 92, 100],
    ["Lakebed", "Freshwater", "356473", 51, 100],
    ["Glacial lake", "Alpine", "689fa8", 44, 100],
  ]),
  ...group("Fantasy", [
    ["Crystal fields", "Arcane", "7599bd", 72, 35],
    ["Cursed wastes", "Blighted", "493746", 44, 9],
    ["Luminous moss", "Arcane", "339e83", 81, 83],
    ["Silver grove", "Enchanted", "a8b4ab", 86, 58],
    ["Bloomwood", "Enchanted", "a54978", 82, 67],
  ]),
];
export const catalog = new Map(library.map((s) => [s.name, s]));
export function recipe(name: string): Recipe {
  const { family, name: biome, ...props } = catalog.get(name) ?? library[0];
  return {
    biome,
    ...props,
    variant: 0,
    roughness: 45,
    min: 0,
    max: 100,
    slope: 100,
    protect: false,
  };
}
export const channels = (color: string) =>
  [1, 3, 5].map((i) => parseInt(color.slice(i, i + 2), 16));
export function pattern(
  f: Family,
  x: number,
  y: number,
  v: number,
  density: number,
) {
  const a = x + v * 137.4,
    b = y - v * 57.1,
    n = noise(a, b),
    m = noise(a * 0.19, b * 0.19),
    r = noise(a * 2.7, b * 2.7);
  const d = density / 100;
  switch (f) {
    case "Forest":
      return (Math.sqrt(n) * 0.63 + m * 0.23 + r * 0.14 - 0.58) * (0.55 + d);
    case "Grass":
      return (
        (noise(a * 0.42, b * 2 + m * 2) * 0.4 + m * 0.42 + r * 0.18 - 0.5) *
        (0.5 + d)
      );
    case "Sand":
      return (
        (Math.sin((a * 0.6 + b * 0.34 + m * 2.6) * (1 + v * 0.18)) * 0.24 +
          (m - 0.5) * 0.3 +
          (r - 0.5) * 0.12) *
        (0.68 + d)
      );
    case "Rock":
      return (
        (0.35 - Math.abs(n - 0.5) * 1.8 + (r - 0.5) * 0.5 + (m - 0.5) * 0.6) *
        (0.4 + d)
      );
    case "Marsh":
      return (
        (Math.tanh((m + n * 0.4 - 0.7) * 7) * 0.25 + (r - 0.5) * 0.33) *
        (0.6 + d)
      );
    case "Ice":
      return (
        (Math.abs(noise(a * 0.5, b * 1.4 + m) - 0.47) -
          0.16 +
          (r - 0.5) * 0.18) *
        (0.5 + d)
      );
    case "Water":
      return (n * 0.3 + r * 0.1 + m * 0.6 - 0.5) * (0.2 + d);
    case "Fantasy":
      return (Math.pow(n, 3) * 0.6 + m * 0.4 + r * 0.3 - 0.47) * (0.5 + d);
  }
}
export function allowed(
  b: Recipe,
  elev: number,
  slope: number,
  water: boolean,
) {
  return (
    (catalog.get(b.biome)?.family === "Water") === water &&
    elev * 100 >= b.min &&
    elev * 100 <= b.max &&
    slope <= b.slope
  );
}
export function layerOf(m: Mark) {
  return m.kind === "Biome"
    ? "Biomes"
    : m.kind === "River" || m.kind === "Shore"
      ? "Water"
      : m.kind === "Pin" || m.kind === "Boundary"
        ? "Lore"
        : "Terrain";
}
export const layers = ["Terrain", "Biomes", "Water", "Lore"];
export function paintSummary(ids: Uint16Array, marks: Mark[], mpp: number) {
  const counts = new Map<number, number>();
  for (const id of ids) if (id) counts.set(id, (counts.get(id) ?? 0) + 1);
  return [...counts]
    .map(([id, count]) => ({
      stroke: id,
      areaM2: count * mpp * mpp,
      mark: marks[id - 1],
    }))
    .filter((m) => m.mark?.recipe);
}
export function mixEdge(opacity: number, roughness: number, n: number) {
  return unit(
    opacity + (n - 0.5) * (roughness / 100) * 2.5 * opacity * (1 - opacity),
  );
}
