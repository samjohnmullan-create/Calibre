import type { Brush } from "./atlas-drawing";

// Span of one patch of aerial detail, as a fraction of the unzoomed map height.
// Keep the water patterns, live strokes and saved layers in the same units.
export function terrainTileSpan(brush: Brush): number {
  switch (brush) {
    case "river":
    case "lake":
    case "beach":
    case "cobblestone":
      return 0.045;
    case "desert":
    case "redsand":
    case "scree":
    case "basalt":
    case "farmland":
    case "saltflat":
      return 0.065;
    case "marsh":
    case "mangrove":
    case "badlands":
    case "glacier":
    case "cliff":
      return 0.08;
    case "mountain":
    case "volcano":
      return 0.1;
    default:
      return 0.055;
  }
}

// Four patches per axis make a single larger repeat. Warp the sample positions
// periodically and mix a second, rotated reading of the same aerial photograph.
// Integer turns in both axes ensure the field wraps without edge discontinuities.
export const PATCHES = 4;
export const GRAIN_SIZE = 512;

// Smooth value noise wrapped in both axes. Vary the coverage of soft paint
// across several distances without putting a straight grid along the edges.
function featherField() {
  let seed = 3241;
  const grid = Float32Array.from({ length: 128 * 128 }, () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296 - 0.5;
  });
  const smooth = (t: number) => t * t * (3 - 2 * t);
  function noise(x: number, y: number, n: number) {
    const a = Math.floor(x * n),
      b = Math.floor(y * n);
    const u = smooth(x * n - a),
      v = smooth(y * n - b);
    const left = a % n,
      right = (a + 1) % n;
    const top = (b % n) * 128,
      bottom = ((b + 1) % n) * 128;
    return (
      (1 - v) * ((1 - u) * grid[top + left] + u * grid[top + right]) +
      v * ((1 - u) * grid[bottom + left] + u * grid[bottom + right])
    );
  }
  const size = GRAIN_SIZE / 2;
  return Uint8ClampedArray.from({ length: size * size }, (_, i) => {
    const x = (i % size) / size,
      y = Math.floor(i / size) / size;
    const mix = 0.48 * noise(x, y, 14) + 0.34 * noise(x, y, 37) + 0.18 * noise(x, y, 100);
    return Math.max(46, 149 + mix * 430);
  });
}

function grainField(side: number) {
  const pixels = GRAIN_SIZE * GRAIN_SIZE;
  const first = new Uint32Array(pixels);
  const second = new Uint32Array(pixels);
  const blend = new Float32Array(pixels);
  const sin = (turns: number) => Math.sin(turns * 2 * Math.PI);
  const wrap = (u: number) => Math.floor((u - Math.floor(u)) * side);
  const offset = (u: number, v: number) => 4 * (wrap(v) * side + wrap(u));
  for (let i = 0; i < pixels; i++) {
    const x = (i % GRAIN_SIZE) / GRAIN_SIZE;
    const y = Math.floor(i / GRAIN_SIZE) / GRAIN_SIZE;
    const dx = 0.14 * sin(x + 2 * y) + 0.045 * sin(5 * y - 3 * x);
    const dy = 0.12 * sin(2 * x - y) + 0.04 * sin(6 * x + 3 * y);
    first[i] = offset(PATCHES * x + dx, PATCHES * y + dy);
    second[i] = offset(3 * x - 2 * y - dy + 0.31, 2 * x + 3 * y + dx + 0.53);
    blend[i] = 0.5 + 0.23 * sin(3 * x + y + dx) + 0.21 * sin(x - 4 * y + dy);
  }
  return { side, first, second, blend, opacity: featherField() };
}

// The bundled tiles have the same dimensions. Compute the lookup once per
// session and sample each material only on decode, never during a brush drag.
let field: ReturnType<typeof grainField> | undefined;
export function mixTerrainGrain(source: ImageData, result: ImageData, edge: ImageData) {
  if (!field || field.side !== source.width) field = grainField(source.width);
  const { first, second, blend } = field;
  const src = source.data;
  const dst = result.data;
  for (let i = 0; i < blend.length; i++) {
    const a = first[i];
    const b = second[i];
    const t = blend[i];
    for (let c = 0; c < 3; c++) {
      dst[i * 4 + c] = src[a + c] * t + src[b + c] * (1 - t);
    }
    dst[i * 4 + 3] = 255;
  }
  const size = GRAIN_SIZE / 2;
  for (let i = 0; i < field.opacity.length; i++) {
    const p = 8 * ((i % size) + Math.floor(i / size) * GRAIN_SIZE);
    for (let c = 0; c < 3; c++) edge.data[4 * i + c] = dst[p + c];
    edge.data[4 * i + 3] = field.opacity[i];
  }
}
