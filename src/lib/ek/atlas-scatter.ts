import type { Stroke } from "./atlas-drawing";
import type { Pt } from "./geometry";

type Dab = { point: Pt; radius: number };

/** Use the same patches for the drawing, the generation guide and the optional
 * terrain lift. Units are fractions of the height of the 2:1 world canvas. */
export function scatterDabs({ points, width }: Stroke): Dab[] {
  if (!points.length || !Number.isFinite(width) || width <= 0) return [];
  const [x, y] = points[0];
  let seed = Math.round(x * 1000003) ^ Math.imul(65537, Math.round(y * 1000033));
  const random = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
  const patches: Dab[] = [];
  const spray = (cx: number, cy: number) => {
    for (let i = 0; i < 6; i++) {
      const angle = Math.PI * 2 * random();
      const radius = width * (0.044 + 0.094 * random());
      const dist = Math.sqrt(random()) * (width * 0.5 - radius);
      patches.push({
        point: [cx + (Math.cos(angle) * dist) / 2, cy + Math.sin(angle) * dist],
        radius,
      });
    }
  };
  spray(x, y);
  // Bound work even for a very narrow brush on a long or imported path.
  const lengths = points.map(([px, py], i) =>
    i ? Math.hypot((px - points[i - 1][0]) * 2, py - points[i - 1][1]) : 0,
  );
  const step = Math.max(width * 0.27, lengths.reduce((sum, n) => sum + n, 0) / 255);
  let remaining = step;
  for (let i = 1; i < points.length; i++) {
    const [ax, ay] = points[i - 1],
      [bx, by] = points[i];
    const len = lengths[i];
    if (!len) continue;
    while (remaining <= len) {
      const t = remaining / len;
      spray(ax + (bx - ax) * t, ay + (by - ay) * t);
      remaining += step;
    }
    remaining -= len;
  }
  return patches;
}

export function paintScatter(
  ctx: CanvasRenderingContext2D,
  dots: readonly Dab[],
  width: number,
  height: number,
  fraction: number,
) {
  ctx.beginPath();
  for (const {
    point: [x, y],
    radius,
  } of dots) {
    const r = radius * height * fraction;
    ctx.moveTo(x * width + r, y * height);
    ctx.arc(x * width, y * height, r, 0, 2 * Math.PI);
  }
  ctx.fill();
}
