import type { Affine, Pt } from "./geometry";
import { TREE_CROWN_SAMPLE_KM } from "./atlas-map-scale";

export type StampPlacement = { point: Pt; icon: string; scale: number; rotation?: number };

// At 100%, an image covers 32 pixels per 1000 pixels of the shorter map edge.
// A zoom or a device rotation must never change the ground beneath a stamp.
export function stampSize(width: number, height: number, scale: number) {
  return 0.032 * Math.min(width, height) * scale;
}

/** Convert the existing registered stamp width to physical ground distance.
 * Unknown world scale remains unknown; never infer a kilometre value. */
export function stampGroundKm(width:number,height:number,scale:number,spanKm?:number|null){
 return spanKm&&spanKm>0&&width>0&&height>0?stampSize(width,height,scale)*spanKm/width:null;
}
export type StampProjection = {
  width: number | null;
  height: number | null;
  matrix: Affine;
};

// Point is already projected by projectIntoChild / projectIntoParent. Apply
// the same calibration to the footprint, preserving rotations and aspect.
export function stampBounds(
  point: Pt,
  scale: number,
  width: number,
  height: number,
  projection?: StampProjection,
) {
  const x = point[0] * width,
    y = point[1] * height;
  if (projection?.width && projection.height) {
    const {
      width: w,
      height: h,
      matrix: [a, b, , d, e],
    } = projection;
    const size = stampSize(w, h, scale);
    return {
      x: -size / 2,
      y: -size / 2,
      width: size,
      height: size,
      transform: `matrix(${(a * width) / w} ${(d * height) / w} ${(b * width) / h} ${(e * height) / h} ${x} ${y})`,
    };
  }
  const size = stampSize(width, height, scale);
  return { x: x - size / 2, y: y - size / 2, width: size, height: size };
}

export const stampGroups = [
  { id: "terrain", name: "Terrain" },
  { id: "satellite", name: "Satellite" },
  { id: "biomes", name: "Biomes" },
  { id: "fantasy", name: "Fantasy" },
  { id: "structures", name: "Structures" },
  { id: "water", name: "Water" },
] as const;
export type StampGroup = (typeof stampGroups)[number]["id"];
export type StampView = "overhead" | "angled";
type Variants = readonly [string, string, string, string];
type StampFamily = {
  id: string;
  name: string;
  group: StampGroup;
  overhead: Variants;
  angled?: Variants;
};

// The order of each row is persisted in map_features.style.icon. Add new
// identities instead of reusing an old variant when changing the catalogue.
const families = [
  {
    id: "forest",
    name: "Forest",
    group: "terrain",
    overhead: ["Blue pine forest", "Dense oak forest", "Dark fir forest", "Autumn beech forest"],
    angled: ["Spruce forest", "Old oak forest", "Mixed pine and birch forest", "Fir forest"],
  },
  {
    id: "cave",
    name: "Cave",
    group: "terrain",
    overhead: [
      "Rock fissure cave",
      "Mossy sinkhole cave",
      "Twin cave openings",
      "Root-lined cave opening",
    ],
    angled: ["Low limestone cave", "Cliff cleft cave", "Triangular cave mouth", "Round rocky cave"],
  },
  {
    id: "rocks",
    name: "Rocks",
    group: "terrain",
    overhead: ["Granite ridge", "Mossy boulder field", "Slate outcrop", "Pale limestone slabs"],
    angled: ["Slanted crags", "Weathered rock ledges", "Jagged stone spires", "Low boulders"],
  },
  {
    id: "grove",
    name: "Grove",
    group: "terrain",
    overhead: ["Leafy grove", "Scattered mixed grove", "Oak grove", "Pine and oak grove"],
    angled: ["Small oak grove", "Birch grove", "Sunlit broadleaf grove", "Open woodland grove"],
  },
  {
    id: "dunes",
    name: "Dunes",
    group: "biomes",
    overhead: ["Crescent dunes", "Pale linear dunes", "Orange star dunes", "Golden sand waves"],
  },
  {
    id: "oasis",
    name: "Oasis",
    group: "biomes",
    overhead: ["Crescent oasis", "Twin desert pools", "Palm spring", "Turquoise lagoon oasis"],
  },
  {
    id: "savanna",
    name: "Savanna",
    group: "biomes",
    overhead: [
      "Scattered acacias",
      "Umbrella tree stand",
      "Savanna watering hole",
      "Stony dry savanna",
    ],
  },
  {
    id: "badlands",
    name: "Badlands",
    group: "biomes",
    overhead: ["Red sandstone canyons", "Ochre mesa", "Hoodoo pinnacles", "Winding dry canyon"],
  },
  {
    id: "rainforest",
    name: "Rainforest",
    group: "biomes",
    overhead: [
      "Emerald jungle canopy",
      "Tropical palm forest",
      "Crimson flowering rainforest",
      "Rainforest stream",
    ],
  },
  {
    id: "marsh",
    name: "Marsh",
    group: "biomes",
    overhead: ["Reed and peat marsh", "Lotus wetland", "Winding sedge marsh", "Rush-lined pools"],
  },
  {
    id: "mangrove",
    name: "Mangroves",
    group: "biomes",
    overhead: [
      "Mangrove fingers",
      "Mangrove islets",
      "Sheltered mangrove pool",
      "Brackish mangrove channel",
    ],
  },
  {
    id: "meadow",
    name: "Meadow",
    group: "biomes",
    overhead: ["Daisy meadow", "Poppy meadow", "Lavender meadow", "Buttercup meadow"],
  },
  {
    id: "taiga",
    name: "Taiga",
    group: "biomes",
    overhead: ["Snowy pine canopy", "Snow-dusted firs", "Frozen forest pond", "Rocky snow forest"],
  },
  {
    id: "glacier",
    name: "Glacier",
    group: "biomes",
    overhead: ["Blue ice crevasses", "Glacier tongue", "Glacial moulin", "Fractured ice field"],
  },
  {
    id: "tundra",
    name: "Tundra",
    group: "biomes",
    overhead: ["Ochre lichen tundra", "Tundra melt pools", "Russet heath", "Snow and moss tundra"],
  },
  {
    id: "volcano",
    name: "Volcano",
    group: "biomes",
    overhead: ["Lava lake crater", "Basalt fissures", "Twin volcanic vents", "Winding lava flow"],
  },
  {
    id: "crystals",
    name: "Crystals",
    group: "fantasy",
    overhead: [
      "Sapphire crystal blades",
      "Amethyst geode",
      "Emerald crystal cluster",
      "Amber crystal spires",
    ],
  },
  {
    id: "mushrooms",
    name: "Mushrooms",
    group: "fantasy",
    overhead: [
      "Crimson giant toadstools",
      "Luminous blue mushrooms",
      "Violet shelf fungi",
      "Golden giant chanterelles",
    ],
  },
  {
    id: "worldtree",
    name: "World tree",
    group: "fantasy",
    overhead: [
      "Golden world tree",
      "Silver moon tree",
      "Giant blossom tree",
      "Luminous teal sacred oak",
    ],
  },
  {
    id: "skyisle",
    name: "Sky isles",
    group: "fantasy",
    overhead: [
      "Floating forest isle",
      "Snowy sky island",
      "Levitating crystal isle",
      "Shattered floating isles",
    ],
  },
  {
    id: "ruins",
    name: "Ruins",
    group: "fantasy",
    overhead: [
      "Vine-covered ruined walls",
      "Ruined amphitheatre",
      "Fallen courtyard columns",
      "Sunken jungle ruins",
    ],
  },
  {
    id: "henges",
    name: "Henges",
    group: "fantasy",
    overhead: [
      "Standing stone ring",
      "Double stone circle",
      "Broken heather henge",
      "Obsidian stone circle",
    ],
  },
  {
    id: "portal",
    name: "Portals",
    group: "fantasy",
    overhead: ["Blue vortex portal", "Violet void gate", "Emerald whirlpool portal", "Solar gate"],
  },
  {
    id: "altar",
    name: "Altars",
    group: "fantasy",
    overhead: ["Flame altar", "Obsidian crystal altar", "Mossy blossom altar", "Marble sun altar"],
  },
  {
    id: "fossil",
    name: "Fossils",
    group: "fantasy",
    overhead: [
      "Horned dragon skull",
      "Dragon ribs and spine",
      "Coiled dragon fossil",
      "Long-snouted dragon skull",
    ],
  },
  {
    id: "nest",
    name: "Nests",
    group: "fantasy",
    overhead: [
      "Ruby dragon eggs",
      "Turquoise dragon eggs",
      "Golden dragon nest",
      "Violet dragon nest",
    ],
  },
  {
    id: "rift",
    name: "Rifts",
    group: "fantasy",
    overhead: [
      "Violet rift",
      "Emerald lightning chasm",
      "Starry void fissure",
      "Burning crimson rift",
    ],
  },
  {
    id: "blight",
    name: "Blight",
    group: "fantasy",
    overhead: [
      "Ash-grey deadwood",
      "Ghost light forest",
      "Blood-red brambles",
      "Blighted spectral wood",
    ],
  },
  {
    id: "obelisk",
    name: "Obelisks",
    group: "fantasy",
    overhead: [
      "Obsidian rune obelisk",
      "Ivy-clad limestone obelisk",
      "Golden sun obelisk",
      "Cracked sapphire obelisk",
    ],
  },
  {
    id: "fairyring",
    name: "Fairy rings",
    group: "fantasy",
    overhead: [
      "Red mushroom ring",
      "Blue flower ring",
      "Golden toadstool ring",
      "Violet thorn ring",
    ],
  },
  {
    id: "magicwell",
    name: "Magic wells",
    group: "fantasy",
    overhead: ["Silver moonwell", "Emerald fountain", "Violet crystal well", "Fiery sunwell"],
  },
  {
    id: "spire",
    name: "Spires",
    group: "fantasy",
    overhead: [
      "Violet star spire",
      "Ice blue spires",
      "Crimson gothic spire",
      "Golden celestial observatory",
    ],
  },
  {
    id: "bridge",
    name: "Bridges",
    group: "structures",
    overhead: ["Timber rope bridge", "Stone bridge", "Red roofed bridge", "Broken stone bridge"],
  },
  {
    id: "watchtower",
    name: "Watchtowers",
    group: "structures",
    overhead: [
      "Round stone watchtower",
      "Timber watchtower",
      "Slate roof tower",
      "Fire beacon tower",
    ],
  },
  {
    id: "temple",
    name: "Temples",
    group: "structures",
    overhead: ["Marble temple", "Copper roof cathedral", "Stepped pyramid", "Pagoda shrine"],
  },
  {
    id: "windmill",
    name: "Windmills",
    group: "structures",
    overhead: [
      "White plaster windmill",
      "Timber windmill",
      "Red tile windmill",
      "Broken sail windmill",
    ],
  },
  {
    id: "waterfall",
    name: "Waterfalls",
    group: "water",
    overhead: ["Rocky cascade", "Jungle waterfall", "Limestone cascade pools", "Twin alpine falls"],
  },
  {
    id: "hotspring",
    name: "Hot springs",
    group: "water",
    overhead: [
      "Turquoise mineral spring",
      "Milky blue pools",
      "Sulphur springs",
      "Steaming rock pool",
    ],
  },
  {
    id: "reef",
    name: "Reefs",
    group: "water",
    overhead: ["Red sea fans", "Teal coral shoal", "Ivory branching coral", "Lilac coral reef"],
  },
  {
    id: "whirlpool",
    name: "Whirlpools",
    group: "water",
    overhead: ["Turquoise whirlpool", "Deep blue maelstrom", "Twin green eddies", "Rocky vortex"],
  },
  {
    id: "riverdelta",
    name: "River deltas",
    group: "satellite",
    overhead: ["Braided river delta", "Fan-shaped silt delta", "Mangrove estuary delta", "Glacial outwash delta"],
  },
  {
    id: "saltbasin",
    name: "Salt basins",
    group: "satellite",
    overhead: ["White salt pan", "Cracked alkaline basin", "Pink mineral lake", "Layered salt terraces"],
  },
  {
    id: "karst",
    name: "Karst formations",
    group: "satellite",
    overhead: ["Eroded limestone karst", "Circular sinkhole field", "Serpentine limestone ridges", "Limestone tor field"],
  },
  {
    id: "lavafield",
    name: "Volcanic fields",
    group: "satellite",
    overhead: ["Dark basalt lava flow", "Black volcanic caldera", "Volcanic ash field", "Ancient red-brown lava tongues"],
  },
  {
    id: "tidalflat",
    name: "Tidal flats",
    group: "satellite",
    overhead: ["Branching tidal mudflat", "Dark sediment tidal flat", "Exposed sandy shoal", "Turquoise shallow sandbank"],
  },
  {
    id: "moraine",
    name: "Glacial landforms",
    group: "satellite",
    overhead: ["Arcuate glacial moraine", "Boulder-strewn terminal moraine", "Parallel lateral moraines", "Glacial drumlin field"],
  },
  {
    id: "erosion",
    name: "Erosion features",
    group: "satellite",
    overhead: ["Red sandstone gullies", "Eroded clay ravines", "Arid alluvial gravel fan", "Alpine scree apron"],
  },
] as const satisfies readonly StampFamily[];
export type StampKind = (typeof families)[number]["id"];
export const stampKinds = families.map(({ id, name, group }) => ({ id, name, group }));
export function stampIcon(kind: StampKind, variant: number, view: StampView = "overhead") {
  return "terrain-" + view + "-" + kind + "-" + variant;
}

// One fixed, trusted vocabulary for thumbnails, the inspector and generation.
// Unknown icons cannot supply URLs, labels or instructions to the renderer.
const catalogue = new Map<
  string,
  {
    kind: StampKind;
    group: StampGroup;
    name: string;
    label: string;
    image: string;
    view: StampView;
    variant: number;
  }
>();
for (const family of families) {
  const { id, name, group } = family;
  for (const view of ["overhead", "angled"] as const) {
    const variants =
      view === "overhead" ? family.overhead : "angled" in family ? family.angled : undefined;
    variants?.forEach((label, variant) => {
      catalogue.set(stampIcon(id, variant, view), {
        kind: id,
        name,
        group,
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

export function searchStamps(query: string) {
  const terms = query.toLowerCase().trim().split(/\s+/);
  return Array.from(catalogue.values()).filter(({ group, name, label, view }) => {
    const text = `${group} ${name} ${label} ${view}`.toLowerCase();
    return terms.every((term) => text.includes(term));
  });
}

// Select once per placement. The variant travels with moves, saves and undo.
export function nextStampVariant(previous?: number): number {
  if (previous == null || !Number.isInteger(previous) || previous < 0 || previous > 3)
    return Math.floor(Math.random() * 4);
  return (previous + 1 + Math.floor(Math.random() * 3)) % 4;
}


/** Keep vegetation cover as placed, but never stretch recognisable crowns
 * across kilometres. The existing satellite textures contain canopy
 * variation instead of isolated close-up specimen silhouettes. */
const canopyTextures: Readonly<Record<string, string>> = {
  forest: "forest", grove: "forest", rainforest: "jungle", savanna: "savanna",
  taiga: "taiga", mangrove: "mangrove",
};
export function stampCanopyTexture(icon: string, scale: number, width: number, height: number, spanKm?: number | null, projection?: StampProjection) {
  const stamp = stampInfo(icon), texture = stamp && canopyTextures[stamp.kind];
  if (!texture || !spanKm || !Number.isFinite(spanKm) || spanKm <= 0 || width <= 0 || height <= 0) return null;
  const sample = spanKm / width;
  let footprint = stampSize(width, height, scale) * sample;
  if (projection?.width && projection.height) {
    const { width: w, height: h, matrix: [a,b,,d,e] } = projection;
    footprint = stampSize(w,h,scale) * sample *
      Math.max(Math.hypot(a*width/w,d*height/w),Math.hypot(b*width/h,e*height/h));
  }
  // Close-up artwork contains a handful of trees, not a forest measured
  // in hundreds of metres. Even on a high-res child use canopy for a large
  // projected parent footprint, without shrinking or moving it.
  return sample > TREE_CROWN_SAMPLE_KM || footprint > 0.12 ? "/atlas-textures/" + texture + ".webp" : null;
}
