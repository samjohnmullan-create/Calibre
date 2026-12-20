export type Point = [number, number];
export type Mark = {
  kind: "Pin" | "Boundary" | "River" | "Ridge";
  points: Point[];
  entry?: string;
};
export type Subject = {
  id: string;
  name: string;
  type: string;
  summary?: string | null;
};
export type Surface = {
  canvas: HTMLCanvasElement;
  heights: Float32Array;
  cols: number;
  rows: number;
  source: string;
};
export const unit = (n: number) => Math.min(1, Math.max(0, n));
function hash(x: number, y: number) {
  let h = Math.imul(x, 374761393) + Math.imul(y, 668265263);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
function noise(x: number, y: number) {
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
  const colors = [
    [0, 16, 48, 68],
    [0.035, 31, 107, 123],
    [0.085, 93, 179, 169],
    [0.1, 220, 205, 154],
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
        v = z || 0.052 * noise(x * 7, y * 7);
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
export function sculpt(s: Surface, marks: Mark[]) {
  const z = s.heights.slice();
  for (const m of marks)
    if (m.kind === "Ridge") {
      const paint = (x: number, y: number) => {
        const cx = x * (s.cols - 1),
          cy = y * (s.rows - 1),
          r = Math.max(2, s.cols * 0.032);
        for (
          let j = Math.max(0, Math.floor(cy - r));
          j <= Math.min(s.rows - 1, cy + r);
          j++
        )
          for (
            let i = Math.max(0, Math.floor(cx - r));
            i <= Math.min(s.cols - 1, cx + r);
            i++
          ) {
            const a = Math.max(
                0,
                1 - ((i - cx) ** 2 + (j - cy) ** 2) / (r * r),
              ),
              k = j * s.cols + i;
            z[k] = Math.max(z[k], s.heights[k] + 0.32 * a * a);
          }
      };
      m.points.forEach(([x, y], i) => {
        const [px, py] = m.points[i - 1] ?? [x, y],
          steps = Math.max(
            1,
            Math.ceil(Math.hypot((x - px) * s.cols, (y - py) * s.rows)),
          );
        for (let t = 1; t <= steps; t++)
          paint(px + ((x - px) * t) / steps, py + ((y - py) * t) / steps);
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
    if (!m.points.length) continue;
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
    g.lineWidth = 6 * scale;
    g.stroke();
    g.strokeStyle = color;
    g.lineWidth = 3 * scale;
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
