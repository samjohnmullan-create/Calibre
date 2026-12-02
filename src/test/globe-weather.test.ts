import { expect, it } from "vitest";
import { cleanLatitudes } from "@/lib/ek/climate";
import { cleanModel } from "@/lib/ek/elevation";
import { globeWeatherGrid } from "@/lib/ek/globe-weather";

it("changes rain to snow at a high summit on the same latitude", () => {
  const width = 21, height = 9;
  const land = new Uint8Array(width * height).fill(1);
  const config = { latitudes: cleanLatitudes({ north: 5, south: -5 }), spanKm: 2100 };
  const summit = (4 * width + 10) * 4;
  const flat = globeWeatherGrid(land, width, height, { ...config, elevation: null }, false);
  const elevation = cleanModel({ peaks: [{ x: 0.5, y: 0.5, m: 6300, r: 0.17, name: "Summit" }] });
  const mountain = globeWeatherGrid(land, width, height, { ...config, elevation }, false);
  expect(flat[summit + 1]).toBeGreaterThan(0);
  expect(flat[summit + 2]).toBe(0);
  expect(mountain[summit + 2]).toBeGreaterThan(0);
  expect(mountain[summit + 1]).toBe(0);
});

it("does not treat a full-width globe's longitude seam as a coastline", () => {
  const width = 24, height = 20;
  const land = new Uint8Array(width * height).fill(1);
  const config = { latitudes: cleanLatitudes({ north: 46, south: 44 }), spanKm: 720, elevation: null };
  const pixel = (10 * width) * 4;
  const flat = globeWeatherGrid(land, width, height, config, false);
  const wrapped = globeWeatherGrid(land, width, height, config, true);
  expect(flat[pixel]).toBeGreaterThan(wrapped[pixel]);
  expect(wrapped[pixel]).toBe(wrapped[pixel + 4 * 12]);
});
