import { kmPerPixel } from "./atlas-map-scale";
import { niceLength } from "./distance";

// Painting uses the same flat, width-based scale as the map ruler. Round
// only labels, never world geometry or brush sizes.
const dimensions = new Intl.NumberFormat("en-AU", { maximumSignificantDigits: 4 });
const estimates = new Intl.NumberFormat("en-AU", { maximumSignificantDigits: 3 });

export function paintDistance(km: number): string {
  return km < 1 ? dimensions.format(km * 1000) + " m" : dimensions.format(km) + " km";
}

export function paintArea(km2: number): string {
  return km2 < 1 ? estimates.format(km2 * 1e6) + " m²" : estimates.format(km2) + " km²";
}

/** One square is at most 110 screen pixels. Its origin stays at the
 * map's top left across pans. Changing zoom selects a new 1/2/5 interval. */
export function paintGrid(spanKm: number | null | undefined, displayWidth: number) {
  const perPixel = kmPerPixel(spanKm, displayWidth);
  if (!spanKm || !perPixel || !Number.isFinite(perPixel)) return null;
  const sideKm = niceLength(Math.min(spanKm / 2, perPixel * 110));
  if (!(sideKm > 0)) return null;
  const side = paintDistance(sideKm);
  return { sideKm, px: sideKm / perPixel, fraction: sideKm / spanKm, label: side + " × " + side };
}
