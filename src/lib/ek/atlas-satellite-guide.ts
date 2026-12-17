import { shoreDistance } from "./atlas-shore-distance";
import { pigmentOffset, smoothStep } from "./atlas-parchment";
import { worldMaskSurface, type WorldMask } from "./atlas-world-masks";

/**
 * Presentation weights for a single, already clipped and ordered channel.
 * Only ocean cells seed the beach. Cut edges, rivers, lake holes and other
 * islands' stencils cannot accidentally become strips of sand.
 */
export function satelliteWeights(
  owners: Uint16Array, masks: WorldMask[], continents: Uint8Array, width: number, height: number,
) {
  const kinds = masks.map(m => m.meta.type === "coastal-sand" ? "sand"
    : worldMaskSurface(m.meta.type) === "land" ? "terrain" : "sea");
  let sand = false, marine = false;
  for (let j = 0; j < owners.length; j++) {
    const kind = kinds[owners[j] - 1];
    if (kind === "sand") sand = true;
    if (kind === "sea" && !continents[j]) marine = true;
    if (sand && marine) break;
  }
  if (!sand && !marine) return null;

  const coast = sand ? shoreDistance(continents.map(v => v ? 255 : 0), width, height) : null;
  // Only bare ocean seeds the seaward falloff. Never add a marine pixel
  // beyond the owned stroke, even where the feather is very broad.
  const edge = marine ? new Uint8Array(owners.length) : null;
  if (edge) {
    for (let j = 0; j < owners.length; j++) edge[j] = continents[j] || owners[j] ? 255 : 0;
    shoreDistance(edge, width, height);
  }
  const weight = new Uint8Array(owners.length).fill(255);
  for (let j = 0; j < owners.length; j++) {
    const owner = owners[j] - 1;
    if (owner < 0) continue;
    const kind = kinds[owner];
    const { strength, feather } = masks[owner].meta;
    if (kind === "sand" && coast) {
      if (coast[j] > 10) { weight[j] = 0; continue; }
      // The brush chooses a length of shore. Keep a readable first pixel
      // then taper into whatever climate, relief or biome lay underneath.
      const widthPx = 1.45 + .005 * feather + pigmentOffset(j % width, Math.floor(j / width), 14) / 22;
      const fade = 1 - smoothStep((coast[j] / 3 - 1) / widthPx);
      weight[j] = (110 + 1.45 * strength) * fade;
    } else if (kind === "sea" && edge && !continents[j]) {
      const grain = pigmentOffset(j % width, Math.floor(j / width), 22) / 22;
      const fade = smoothStep((edge[j] / 3 - .55) / ((4 + feather * .1) * (1 + grain * .5)));
      weight[j] = (80 + 1.55 * strength) * (.17 + .72 * fade) * (.92 + .08 * grain);
    }
  }
  return weight;
}
