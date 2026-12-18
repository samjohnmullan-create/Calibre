import type { Pt, Rect } from "./geometry";
import { niceLength } from "./distance";

const positive = (n: unknown): n is number => typeof n === "number" && Number.isFinite(n) && n > 0;
export const validMeasurePoint = (p: Pt) => p.every(n => Number.isFinite(n) && n >= 0 && n <= 1);
export type MeasureMode = "ruler" | "box";

export function nextMeasurePoints(points: Pt[], point: Pt): Pt[] {
  if (!validMeasurePoint(point)) return points;
  return points.length === 1 ? [points[0], point] : [point];
}

/** Physical dimensions in the registered map plane (equatorial/projected on world maps).
 * A raster's resolution or camera zoom never changes its physical extent. */
export function measureMap(a: Pt, b: Pt, spanKm: number | null | undefined, w: number, h: number) {
  if (!positive(spanKm) || !positive(w) || !positive(h) || !validMeasurePoint(a) || !validMeasurePoint(b)) return null;
  const widthKm = Math.abs(a[0] - b[0]) * spanKm;
  const heightKm = Math.abs(a[1] - b[1]) * spanKm * h / w;
  return { widthKm, heightKm, distanceKm: Math.hypot(widthKm, heightKm), areaKm2: widthKm * heightKm };
}

export const measureLength = (km: number) => km >= 1
  ? km.toLocaleString(undefined, {maximumSignificantDigits: 4}) + " km"
  : (km * 1000).toLocaleString(undefined, {maximumSignificantDigits: 4}) + " m";
export const measureArea = (km2: number) => km2 >= 1
  ? km2.toLocaleString(undefined, {maximumSignificantDigits: 4}) + " km²"
  : (km2 * 1e6).toLocaleString(undefined, {maximumSignificantDigits: 4}) + " m²";

export function gridStepKm(spanKm: number | null | undefined, w: number, k: number, fixedKm: number | null): number | null {
  if (!positive(spanKm) || !positive(w) || !positive(k)) return null;
  if (fixedKm !== null) return positive(fixedKm) ? fixedKm : null;
  return niceLength(spanKm * 140 / (w * k)) || null;
}

type GridAxis = { lines: number[]; cells: [number, number][] };
const MAX_LINES = 120;
/** Only materialise visible lines. Fixed grids that are too dense are hidden
 * until zoomed in; never silently change their physical dimensions. */
export function metricGridPlan(spanKm: number, w: number, h: number, k: number, stepKm: number, visible: Rect | null) {
  if (![spanKm,w,h,k,stepKm].every(positive)) return null;
  const stepPx = stepKm / spanKm * w;
  if (!positive(stepPx)) return null;
  if (stepPx * k < 14) return { status: "dense" as const };
  const v = visible ?? {x0:0,y0:0,x1:1,y1:1};
  if (![v.x0,v.x1,v.y0,v.y1].every(Number.isFinite)) return null;
  const axis = (extent: number, start: number, end: number): GridAxis | null => {
    const lo = Math.max(0,start*extent), hi = Math.min(extent,end*extent);
    if (hi < lo) return {lines:[],cells:[]};
    const first = Math.floor(lo/stepPx), last = Math.floor(hi/stepPx);
    if (!Number.isSafeInteger(first) || !Number.isSafeInteger(last) || last-first > MAX_LINES) return null;
    const lines:number[] = [], cells:[number,number][] = [];
    for(let i=first;i<=last;i++){
      const a=i*stepPx,b=Math.min(extent,(i+1)*stepPx);
      if(a>=lo-1e-6 && a<=hi+1e-6 && a<extent)lines.push(a);
      if(b>a && b>lo && a<hi)cells.push([a,b]);
    }
    if(hi===extent)lines.push(extent);
    return {lines,cells};
  };
  const x=axis(w,v.x0,v.x1),y=axis(h,v.y0,v.y1);
  if(!x||!y)return {status:"dense" as const};
  return {status:"ready" as const, x,y,stepPx,kmPerImagePx:spanKm/w};
}
