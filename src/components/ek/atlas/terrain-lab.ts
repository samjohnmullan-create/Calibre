import type { Recipe } from "./terrain-biomes";
import type { Shore } from "./terrain-shores";
export type Point = [number, number];
export type Mark = {
  kind:
    | "Biome"
    | "Pin"
    | "Boundary"
    | "River"
    | "Ridge"
    | "Lower"
    | "Forest"
    | "Land"
    | "Shore"
    | "Sea";
  recipe?: Recipe;
  shore?: Shore;
  size?: number;
  widthM?: number;
  canopyM?: number;
  strength?: number;
  feather?: number;
  points: Point[];
  entry?: string;
};
export type Subject = {
  id: string;
  name: string;
  type: string;
  summary?: string | null;
  properties?: unknown;
};
export type Surface = {
  canvas: HTMLCanvasElement;
  water?: Uint8Array;
  heights: Float32Array;
  cols: number;
  rows: number;
  source: string;
};
export const unit = (n: number) => Math.min(1, Math.max(0, n));
export function hash(x: number, y: number) {
  let h = Math.imul(x, 374761393) + Math.imul(y, 668265263);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
export function noise(x: number, y: number) {
  const i = Math.floor(x),
    j = Math.floor(y),
    s = x - i,
    t = y - j,
    u = s * s * (3 - 2 * s),
    v = t * t * (3 - 2 * t);
  return (
    (hash(i, j) * (1 - u) + hash(i + 1, j) * u) * (1 - v) +
    (hash(i, j + 1) * (1 - u) + hash(i + 1, j + 1) * u) * v
  );
}
export function island(x: number, y: number) {
  let n = 0;
  for (let f = 4; f <= 256; f *= 2)
    n += (noise(x * f, y * f) - 0.5) * Math.pow(4 / f, 0.78);
  const edge = 1 - Math.hypot((x - 0.5) * 2.45, (y - 0.5) * 2.55);
  return Math.max(
    0,
    edge * 0.58 +
      n * 0.48 +
      0.19 * Math.sin(12 * x - 8 * y) * Math.max(0, edge),
  );
}
export function sample(): Surface {
  const canvas = document.createElement("canvas"),
    w = (canvas.width = 960),
    h = (canvas.height = 720);
  const ctx = canvas.getContext("2d")!,
    pixels = ctx.createImageData(w, h);
  const water = new Uint8Array(w * h);
  const colors = [
    [0, 16, 48, 68],
    [0.035, 31, 107, 123],
    [0.085, 93, 179, 169],
    [0.092, 146, 171, 115],
    [0.12, 155, 175, 105],
    [0.21, 67, 116, 76],
    [0.33, 40, 78, 64],
    [0.43, 125, 136, 102],
    [0.54, 132, 119, 104],
    [0.66, 239, 241, 234],
  ];
  for (let j = 0; j < h; j++)
    for (let i = 0; i < w; i++) {
      const x = i / w,
        y = j / h,
        z = island(x, y),
        // Fade the offshore colour variation out before reaching the shallows.
        v = z + Math.max(0, 0.047 - z) * (0.18 + 0.62 * noise(x * 7, y * 7));
      water[j * w + i] = +(v < 0.092);
      const b = colors.findIndex((c) => c[0] >= v),
        lo = colors[Math.max(0, b < 0 ? colors.length - 2 : b - 1)],
        hi = colors[b < 0 ? colors.length - 1 : b];
      const a = unit((v - lo[0]) / (hi[0] - lo[0] || 1)),
        grain = (hash(i, j) - 0.5) * (z > 0.09 ? 20 : 4),
        k = (j * w + i) * 4;
      for (let c = 0; c < 3; c++)
        pixels.data[k + c] = lo[c + 1] * (1 - a) + hi[c + 1] * a + grain;
      pixels.data[k + 3] = 255;
    }
  ctx.putImageData(pixels, 0, 0);
  const cols = 241,
    rows = 181;
  return {
    canvas,
    cols,
    rows,
    water,
    source: "Simulated island",
    heights: Float32Array.from({ length: cols * rows }, (_, i) =>
      Math.max(
        0,
        island((i % cols) / (cols - 1), Math.floor(i / cols) / (rows - 1)) -
          0.094,
      ),
    ),
  };
}

export function containsPoint(poly: Point[], [x, y]: Point) {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [a, b] = poly[i],
      [c, d] = poly[j];
    if (b > y !== d > y && x < ((c - a) * (y - b)) / (d - b) + a)
      inside = !inside;
  }
  return inside;
}
export function relationships(marks: Mark[], id: string) {
  const within = new Set<string>(),
    contains = new Set<string>();
  for (const area of marks) {
    if (area.kind !== "Boundary" || !area.entry) continue;
    for (const pin of marks) {
      if (
        pin.kind !== "Pin" ||
        !pin.entry ||
        pin.entry === area.entry ||
        !(area.entry === id || pin.entry === id)
      )
        continue;
      if (containsPoint(area.points, pin.points[0])) {
        if (area.entry === id) contains.add(pin.entry);
        else within.add(area.entry);
      }
    }
  }
  return { within: [...within], contains: [...contains] };
}
export function sculpt(s: Surface, marks: Mark[]) {
  const z = s.heights.slice(),
    weights = new Float32Array(z.length);
  for (const m of marks) {
    if (!["Ridge", "Lower", "Land", "Sea"].includes(m.kind)) continue;
    weights.fill(0);
    const radius = Math.max(
      1.5,
      (Math.max(s.cols, s.rows) * (m.size ?? 64)) / 1920,
    );
    const strength = (m.strength ?? 80) / 100;
    m.points.forEach(([x, y], i) => {
      const [u, v] = m.points[i - 1] ?? [x, y];
      const steps = Math.max(
        1,
        Math.ceil(
          Math.hypot((x - u) * s.cols, (y - v) * s.rows) /
            Math.max(1, radius / 5),
        ),
      );
      for (let n = 1; n <= steps; n++) {
        const cx = (u + ((x - u) * n) / steps) * (s.cols - 1),
          cy = (v + ((y - v) * n) / steps) * (s.rows - 1);
        for (
          let j = Math.max(0, Math.floor(cy - radius));
          j <= Math.min(s.rows - 1, cy + radius);
          j++
        )
          for (
            let k = Math.max(0, Math.floor(cx - radius));
            k <= Math.min(s.cols - 1, cx + radius);
            k++
          ) {
            const distance = Math.hypot(k - cx, j - cy) / radius,
              index = j * s.cols + k;
            const weight = unit(
              (1 - distance) / Math.max(0.05, (m.feather ?? 70) / 100),
            );
            weights[index] = Math.max(
              weights[index],
              weight * weight * (3 - 2 * weight),
            );
          }
      }
    });
    weights.forEach((w, i) => {
      if (!w) return;
      const rock =
        0.68 + 0.32 * noise((i % s.cols) * 0.55, Math.floor(i / s.cols) * 0.55);
      if (m.kind === "Sea") z[i] *= 1 - w * strength;
      else if (m.kind === "Land") z[i] = Math.max(z[i], 0.08 * w * strength);
      else
        z[i] = unit(
          z[i] + w * strength * (m.kind === "Lower" ? -0.42 : 0.46 * rock),
        );
    });
  }
  return z;
}
export function annotate(
  s: Surface,
  marks: Mark[],
  entries: Subject[],
  selected: string,
) {
  const canvas = document.createElement("canvas"),
    w = (canvas.width = s.canvas.width),
    h = (canvas.height = s.canvas.height);
  const g = canvas.getContext("2d")!;
  g.drawImage(s.canvas, 0, 0);
  const scale = Math.max(w, h) / 960;
  g.lineJoin = g.lineCap = "round";
  for (const m of marks) {
    if (!m.points.length || !["Pin", "Boundary", "River"].includes(m.kind))
      continue;
    const [x, y] = m.points[0],
      color =
        m.kind === "River"
          ? "#72deff"
          : m.kind === "Ridge"
            ? "#f1ceb0"
            : m.entry === selected
              ? "#ffcf59"
              : "#f8f4e9";
    g.beginPath();
    for (const p of m.points) g.lineTo(p[0] * w, p[1] * h);
    if (m.kind === "Pin") g.arc(x * w, y * h, 8 * scale, 0, Math.PI * 2);
    if (m.kind === "Boundary") g.closePath();
    g.fillStyle = color + (m.kind === "Boundary" ? "32" : "ff");
    if (m.kind === "Pin" || m.kind === "Boundary") g.fill();
    g.strokeStyle = "#112432aa";
    g.lineWidth = (m.kind === "River" ? (m.size ?? 4) * 1.12 : 6) * scale;
    g.stroke();
    g.strokeStyle = color;
    g.lineWidth = (m.kind === "River" ? (m.size ?? 4) : 3) * scale;
    g.stroke();
    const entry = m.entry && entries.find((e) => e.id === m.entry);
    if (entry) {
      g.font = "bold " + 20 * scale + "px sans-serif";
      g.textAlign = x > 0.65 ? "right" : "left";
      g.strokeStyle = "#10202b";
      g.lineWidth = 5 * scale;
      g.fillStyle = color;
      const tx = x * w + (x > 0.65 ? -12 : 12) * scale,
        ty = Math.max(24 * scale, y * h - 6 * scale);
      g.strokeText(entry.name, tx, ty, w * 0.32);
      g.fillText(entry.name, tx, ty, w * 0.32);
    }
  }
  return canvas;
}

export function ocean(): Surface {
  const canvas = document.createElement("canvas");
  canvas.width = 1536;
  canvas.height = 768;
  const g = canvas.getContext("2d")!;
  const grad = g.createLinearGradient(0, 0, 0, 768);
  grad.addColorStop(0, "#173949");
  grad.addColorStop(0.5, "#174e69");
  grad.addColorStop(1, "#15364b");
  g.fillStyle = grad;
  g.fillRect(0, 0, 1536, 768);
  return {
    canvas,
    cols: 385,
    rows: 193,
    water: new Uint8Array(1536 * 768).fill(1),
    heights: new Float32Array(385 * 193),
    source: "Ocean world",
  };
}
