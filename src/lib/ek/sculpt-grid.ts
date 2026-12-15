import { z } from "zod";

const MAX_AXIS = 384;
const MAX_METRES = 9000;
const MAX_RUN = 32767 - MAX_METRES;
const axis = z.number().int().min(1).max(MAX_AXIS);
const shape = z
  .object({
    version: z.literal(1),
    width: axis,
    height: axis,
    data: z
      .string()
      .min(4)
      .max(4 * Math.ceil((MAX_AXIS * MAX_AXIS * 2) / 3)),
  })
  .strict();

export type SculptGrid = Readonly<z.infer<typeof shape>>;

// Cell-centred metre offsets in row order. Signed little-endian 16-bit words
// above the physical limit stand for runs of unchanged cells. The longest
// possible encoding is two bytes per cell before base64, even for noisy terrain.
const cache = new WeakMap<SculptGrid, SculptGrid & { offsets: Int16Array }>();
function decode(grid: SculptGrid): Int16Array {
  const hit = cache.get(grid);
  const { width, height, data } = grid;
  // Structured cloning removes Object.freeze, so also check the encoding.
  if (hit && hit.data === data && hit.width === width && hit.height === height) return hit.offsets;
  const n = width * height;
  if (
    !axis.safeParse(width).success ||
    !axis.safeParse(height).success ||
    data.length > 4 * Math.ceil((2 * n) / 3)
  )
    throw Error("Invalid sculpt dimensions.");
  const bytes = atob(data);
  if (bytes.length % 2 !== 0 || bytes.length > 2 * n || btoa(bytes) !== data)
    throw Error("Invalid sculpt encoding.");
  const offsets = new Int16Array(n);
  let j = 0;
  for (let i = 0; i < bytes.length; i += 2) {
    const word = bytes.charCodeAt(i) | (bytes.charCodeAt(i + 1) << 8);
    const value = (word << 16) >> 16;
    if (value > MAX_METRES) j += value - MAX_METRES;
    else {
      if (value < -MAX_METRES || j >= n) throw Error("Invalid sculpt offset.");
      offsets[j++] = value;
    }
  }
  if (j !== n) throw Error("Invalid sculpt length.");
  cache.set(grid, { ...grid, offsets });
  return offsets;
}

export const sculptGridSchema = shape.readonly().refine((grid) => {
  try {
    decode(grid);
    return true;
  } catch {
    return false;
  }
}, "Invalid sculpt data.");

export function encodeSculpt(
  delta: Float32Array,
  width: number,
  height: number,
): SculptGrid | undefined {
  if (
    !axis.safeParse(width).success ||
    !axis.safeParse(height).success ||
    width * height !== delta.length
  )
    throw Error("The sculpt grid does not match the map.");
  const bytes = new Uint8Array(delta.length * 2);
  const view = new DataView(bytes.buffer);
  let cursor = 0,
    zeros = 0,
    changed = false;
  function put(value: number) {
    view.setInt16(cursor, value, true);
    cursor += 2;
  }
  for (const offset of delta) {
    if (!Number.isFinite(offset) || Math.abs(offset) > MAX_METRES)
      throw Error("Invalid terrain adjustment.");
    const metres = Math.round(offset);
    if (metres === 0) {
      if (++zeros === MAX_RUN) {
        put(MAX_METRES + zeros);
        zeros = 0;
      }
      continue;
    }
    if (zeros) {
      put(MAX_METRES + zeros);
      zeros = 0;
    }
    put(metres);
    changed = true;
  }
  if (!changed) return undefined;
  if (zeros) put(MAX_METRES + zeros);
  let binary = "";
  for (let i = 0; i < cursor; i += 8192)
    binary += String.fromCharCode(...bytes.subarray(i, Math.min(i + 8192, cursor)));
  return Object.freeze({ version: 1, width, height, data: btoa(binary) });
}

export function sculptOffset(grid: SculptGrid, x: number, y: number): number {
  if (!(x >= 0 && x <= 1 && y >= 0 && y <= 1)) return 0;
  const values = decode(grid),
    { width, height } = grid;
  const u = Math.max(0, Math.min(width - 1, x * width - 0.5));
  const v = Math.max(0, Math.min(height - 1, y * height - 0.5));
  const ix = Math.floor(u),
    iy = Math.floor(v),
    tx = u - ix,
    ty = v - iy;
  const a = iy * width + ix,
    b = a + Number(ix < width - 1);
  const down = iy < height - 1 ? width : 0;
  return (
    (values[a] * (1 - tx) + values[b] * tx) * (1 - ty) +
    (values[a + down] * (1 - tx) + values[b + down] * tx) * ty
  );
}

// A bounded overview for prompts. Choose the strongest edited cell in
// each tile so even a narrow hand-carved channel can be represented.
export function sculptSamples(grid: SculptGrid) {
  const values = decode(grid),
    { width, height } = grid;
  const cells = new Map<number, number>();
  for (let i = 0; i < values.length; i++) {
    if (!values[i]) continue;
    const tile =
      Math.floor(((i % width) * 4) / width) + 4 * Math.floor((Math.floor(i / width) * 4) / height);
    const old = cells.get(tile);
    if (old === undefined || Math.abs(values[i]) > Math.abs(values[old])) cells.set(tile, i);
  }
  return [...cells.values()].map((i) => ({
    x: ((i % width) + 0.5) / width,
    y: (Math.floor(i / width) + 0.5) / height,
  }));
}
