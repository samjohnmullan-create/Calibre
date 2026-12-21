import { unit, hash } from "./terrain-lab";
export const shores = [
  "Automatic",
  "Tropical beach",
  "Rocky shore",
  "Sheltered bay",
] as const;
export type Shore = (typeof shores)[number];
export type Mix = [number, number, number];

export function shoreMix(style: Shore, enclosure: number, relief: number): Mix {
  if (style === "Tropical beach") return [1, 0, 0];
  if (style === "Rocky shore") return [0, 1, 0];
  if (style === "Sheltered bay") return [0, 0, 1];
  const rock = unit((relief - 0.015) / 0.1);
  const bay = unit((enclosure - 0.5) * 4) * (1 - rock);
  return [1 - rock - bay, rock, bay];
}

// Sample a ring beyond the surf zone. Headlands see more open water than inlets.
const ring = Array.from({ length: 16 }, (_, i) => [
  Math.cos((i * Math.PI) / 8),
  Math.sin((i * Math.PI) / 8),
]);
export function classify(
  style: Shore,
  x: number,
  y: number,
  w: number,
  h: number,
  radius: number,
  water: Uint8Array,
  z: Float32Array,
  cols: number,
  rows: number,
): Mix {
  if (style !== "Automatic") return shoreMix(style, 0, 0);
  let land = 0,
    count = 0,
    peak = 0;
  for (const [dx, dy] of ring) {
    const u = Math.round(x + dx * radius),
      v = Math.round(y + dy * radius);
    if (u < 0 || v < 0 || u >= w || v >= h) continue;
    count++;
    if (!water[v * w + u]) {
      land++;
      const i = Math.floor((u * cols) / w),
        j = Math.floor((v * rows) / h);
      peak = Math.max(peak, z[j * cols + i]);
    }
  }
  return shoreMix(style, land / Math.max(1, count), peak);
}

export const frames = 24,
  stripWidth = 144,
  stripHeight = 48;
const tau = 2 * Math.PI;
const pulse = (delta: number, width: number) =>
  Math.exp((-delta * delta) / (width * width));
const cycle = (n: number) => n - Math.floor(n);

// Three independent alpha masks share RGB. X wraps along the beach, Y runs
// from the waterline to open sea. All oscillators close on the last frame.
function bubbles(x: number, y: number, period: number) {
  const a = Math.floor(x),
    b = Math.floor(y),
    u = x - a,
    v = y - b;
  const left = ((a % period) + period) % period,
    right = (left + 1) % period;
  return (
    (hash(left, b) * (1 - u) + hash(right, b) * u) * (1 - v) +
    (hash(left, b + 1) * (1 - u) + hash(right, b + 1) * u) * v
  );
}
export function foamAt(u: number, v: number, time: number): Mix {
  const t = cycle(time),
    x = tau * u;
  const swell = 0.5 + 0.5 * Math.sin(x * 3 + Math.cos(2 * x) + tau * t);
  const warp = Math.sin(x * 4 + tau * t + v * 7);
  const grain =
    0.62 * bubbles(u * 61 + warp, v * 20 + Math.sin(x * 2 + tau * t) * 2, 61) +
    0.38 * bubbles(u * 23 + 0.45 * warp, v * 9 + Math.cos(tau * t), 23);
  const phase = cycle(
    t +
      0.17 * Math.sin(2 * x) +
      0.11 * Math.cos(5 * x) +
      0.03 * Math.sin(13 * x),
  );
  const edge = unit((1 - v) * 6);
  const crest = 1 - phase * 1.22 + 0.07 * (grain - 0.5);
  const lace = unit((grain - 0.18) * 1.4);
  const beach =
    (pulse(v - crest, 0.086) * (0.3 + 0.7 * lace) +
      0.4 * pulse(v - crest - 0.14, 0.19) * lace) *
    Math.sin(Math.PI * phase) *
    (0.36 + 0.64 * swell);
  const impact = cycle(t * 2 + 0.3 * Math.cos(4 * x) + 0.09 * Math.sin(x * 11));
  const splash = Math.sin(Math.PI * impact) * (0.21 + 0.61 * swell);
  const rocks =
    (0.25 +
      1.35 * pulse(v, 0.12 + splash * 0.6) * Math.sin(Math.PI * impact) +
      0.64 * pulse(v - splash, 0.095)) *
    unit((grain - 0.23) * 1.9) *
    pulse(v, 0.69);
  const bay =
    (0.08 +
      0.19 *
        pulse(v - 0.15 - 0.11 * Math.sin(tau * t + Math.cos(x * 3)), 0.08)) *
    lace *
    pulse(v, 0.48);
  return [unit(beach * edge), unit(rocks * edge), unit(bay * edge)];
}

let pixels: Uint8Array | undefined;
export function foamSheet() {
  if (pixels) return pixels;
  pixels = new Uint8Array(stripWidth * stripHeight * frames * 4);
  for (let frame = 0; frame < frames; frame++)
    for (let y = 0; y < stripHeight; y++)
      for (let x = 0; x < stripWidth; x++) {
        const i = ((frame * stripHeight + y) * stripWidth + x) * 4;
        const mix = foamAt(
          x / stripWidth,
          y / (stripHeight - 1),
          frame / frames,
        );
        for (let channel = 0; channel < 3; channel++)
          pixels[i + channel] = Math.round(mix[channel] * 255);
        pixels[i + 3] = 255;
      }
  return pixels;
}
