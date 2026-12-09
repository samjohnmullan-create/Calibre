import { bandMoisture, latAt, simulate, type Latitudes } from "./climate";
import type {SeasonalClimateSettings} from "./atlas-seasonal-climate";
import { heightfield, type ElevationModel } from "./elevation";

export type GlobeTerrain = { elevation: ElevationModel | null; latitudes: Latitudes; spanKm: number; seasonalClimate?:SeasonalClimateSettings; geography?:Pick<import("./world-plan").WorldPlan,"landmasses"|"lakes">|null };

const byte = (amount: number) => Math.round(255 * Math.max(0, Math.min(1, amount)));

/** Clouds, rain and snow potential from the same annual climate model as the flat Atlas. */
export function globeWeatherGrid(mask: Uint8Array, width: number, height: number, terrain: GlobeTerrain, wrapLongitude: boolean) {
  const { latitudes, spanKm, elevation } = terrain;
  const heights = elevation ? heightfield(elevation, mask, width, height) : new Float32Array(width * height);
  const climate = simulate(heights, mask, width, height, latitudes, spanKm / width, undefined, wrapLongitude);
  const pixels = new Uint8Array(width * height * 4);

  for (let y = 0; y < height; y++) {
    const latitude = latAt(latitudes, (y + 0.5) / height);
    const oceanClouds = 0.12 + bandMoisture(latitude) * 0.62;
    for (let x = 0; x < width; x++) {
      const i = y * width + x;
      const cloud = mask[i] ? 0.12 + Math.min(0.84, climate.rain[i] / 2600) : oceanClouds;
      const falling = mask[i] ? Math.min(1, climate.rain[i] / 1400) : 0;
      const snow = Math.max(0, Math.min(1, (4 - climate.temp[i]) / 8));
      pixels[i * 4] = byte(cloud);
      pixels[i * 4 + 1] = byte(falling * (1 - snow));
      pixels[i * 4 + 2] = byte(falling * snow);
      pixels[i * 4 + 3] = 255;
    }
  }
  return pixels;
}
