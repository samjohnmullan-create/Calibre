import { niceLength, spanOf, type SpanMap } from "@/lib/ek/distance";

export type ScaleMap = SpanMap & {
  scale: string;
  transform?: unknown;
  calibration_status?: string;
  project_id?: string;
  realm_id?: string | null;
};
export type Frame = {
  metres: number;
  origin: [number, number];
  angle: number;
  source: string;
};
export const sampleFrame: Frame = {
  metres: 2400,
  origin: [0, 0],
  angle: 0,
  source: "Sample",
};
const presets: Record<string, number> = {
  world: 40000,
  continent: 4000,
  kingdom: 800,
  province: 350,
  region: 150,
  settlement: 3,
  district: 0.6,
  building: 0.08,
  other: 10,
};
const valid = (n: unknown): n is number =>
  typeof n === "number" && Number.isFinite(n) && n > 0;
function bounds(c: unknown) {
  if (!Array.isArray(c) || c.length < 3) return null;
  let x = 1,
    y = 1,
    right = 0;
  for (const p of c) {
    if (
      !Array.isArray(p) ||
      p.length !== 2 ||
      !p.every((n) => Number.isFinite(n) && n >= 0 && n <= 1)
    )
      return null;
    x = Math.min(x, p[0]);
    y = Math.min(y, p[1]);
    right = Math.max(right, p[0]);
  }
  return right > x ? { x, y, width: right - x } : null;
}
export function mapFrame(map: ScaleMap, maps: ScaleMap[]): Frame {
  const chain: ScaleMap[] = [],
    seen = new Set<string>();
  let m: ScaleMap | undefined = map;
  while (m && !seen.has(m.id) && chain.length < 21) {
    seen.add(m.id);
    chain.push(m);
    const parent: string | null = m.parent_map_id;
    m = parent
      ? maps.find(
          (p) =>
            p.id === parent &&
            p.project_id === map.project_id &&
            (!map.realm_id || !p.realm_id || p.realm_id === map.realm_id),
        )
      : undefined;
  }
  const safe = chain.map((p) => ({
    ...p,
    span_km: valid(p.span_km) ? p.span_km : null,
    coverage: bounds(p.coverage) ? p.coverage : null,
  }));
  let frame: Frame | undefined;
  for (const current of chain.reverse()) {
    const own = valid(current.span_km);
    let width = spanOf(current.id, safe),
      angle = 0,
      origin: [number, number] = [0, 0];
    const parent = maps.find((p) => p.id === current.parent_map_id);
    let estimated = !own && !valid(width);
    if (frame && parent) {
      const ratio =
        valid(parent.width) && valid(parent.height)
          ? parent.height / parent.width
          : 1;
      const t = current.transform,
        box = bounds(current.coverage);
      let x = box?.x ?? 0,
        y = box?.y ?? 0,
        fraction = box?.width,
        rotation = 0;
      if (
        current.calibration_status !== "uncalibrated" &&
        Array.isArray(t) &&
        t.length === 6 &&
        t.every(Number.isFinite) &&
        Math.abs(t[0] * t[4] - t[1] * t[3]) > 1e-12
      ) {
        x = t[2];
        y = t[5];
        rotation = Math.atan2(t[3] * ratio, t[0]);
        fraction = Math.hypot(t[0], t[3] * ratio);
      }
      if (fraction) {
        const c = Math.cos(frame.angle),
          s = Math.sin(frame.angle);
        origin = [
          frame.origin[0] + frame.metres * (x * c - y * ratio * s),
          frame.origin[1] + frame.metres * (x * s + y * ratio * c),
        ];
        angle = frame.angle + rotation;
        if (!own) {
          width = (frame.metres * fraction) / 1000;
          estimated =
            frame.source.includes("estimate") ||
            (!box && current.calibration_status !== "calibrated");
        }
      }
    }
    const km = valid(width)
      ? width
      : valid(presets[current.scale])
        ? presets[current.scale]
        : 10;
    frame = {
      metres: km * 1000,
      origin,
      angle,
      source: own ? "Saved" : estimated ? "Scale estimate" : "From parent",
    };
  }
  return frame!;
}
export function loreMetres(properties: unknown, key: string) {
  if (!Array.isArray(properties)) return;
  for (const p of properties) {
    if (typeof p?.key !== "string") continue;
    const label = p.key.trim().toLowerCase().replaceAll("_", " ");
    if (label !== key && label !== key + " m") continue;
    const match = String(p.value)
      .trim()
      .match(/^(\d+(?:\.\d+)?)\s*(km|m|metres?|meters?)?$/i);
    if (match) {
      const metres =
        Number(match[1]) * (match[2]?.toLowerCase() === "km" ? 1000 : 1);
      if (valid(metres) && metres <= 100000) return metres;
    }
  }
}
export function lengthLabel(m: number) {
  const v = m >= 1000 ? m / 1000 : m < 1 ? m * 100 : m;
  return Number(v.toPrecision(3)) + (m >= 1000 ? " km" : m < 1 ? " cm" : " m");
}
export function ruler(width: number, screenWidth: number) {
  const mpp = width / screenWidth,
    metres = niceLength(96 * mpp);
  return { pixels: metres / mpp, label: lengthLabel(metres), mpp };
}
export type TerrainScale = {
  frame: Frame;
  beach: number;
  surf: number;
  canopy: number;
};
export function scaleDefaults(
  frame: Frame,
  properties?: unknown,
): TerrainScale {
  return {
    frame,
    beach: loreMetres(properties, "beach width") ?? 24,
    surf: loreMetres(properties, "wave width") ?? 9,
    canopy: loreMetres(properties, "canopy width") ?? 8,
  };
}
export function brushUnits(metres: number, span: number, w: number, h: number) {
  return ((metres / span) * 960 * w) / Math.max(w, h);
}
// Use the physical extent of a texel to suppress subpixel shorelines.
export function falloff(distance: number, width: number, resolution: number) {
  const x = Math.min(1, Math.max(0, 1 - distance / width));
  return x * x * (3 - 2 * x) * Math.min(1, width / resolution);
}
