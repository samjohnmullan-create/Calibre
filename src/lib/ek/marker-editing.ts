import type { Feature, Layer } from './api';
import type { Pt } from './geometry';

export const MIN_MARKER_SCALE = 0.5;
export const MAX_MARKER_SCALE = 4;
export function markerScale(f: Feature): number {
  const v = f.style?.marker_scale;
  return typeof v === 'number' && Number.isFinite(v) ? Math.min(MAX_MARKER_SCALE, Math.max(MIN_MARKER_SCALE, v)) : 1;
}
export function stampRotation(style: unknown): number {
  const v = (style as { stamp_rotation?: unknown } | null)?.stamp_rotation;
  return typeof v === 'number' && Number.isInteger(v) && v >= 0 && v < 360 ? v : 0;
}
export function clampPoint(p: Pt): Pt { return [Math.max(0, Math.min(1, p[0])), Math.max(0, Math.min(1, p[1]))]; }
export function movedMarker(origin: Pt, start: Pt, end: Pt): Pt {
  return clampPoint([origin[0] + end[0] - start[0], origin[1] + end[1] - start[1]]);
}
export function canEditMarker(f: Feature, layers: Layer[], editor: boolean): boolean {
  const layer = layers.find(l => l.id === f.layer_id);
  return editor && f.kind === 'marker' && (!f.layer_id || !!layer) && !layer?.locked && layer?.visible !== false;
}
export function duplicateMarker(f: Feature, W: number, H: number, k: number, sort: number): Feature {
  const p = f.geometry[0];
  const offset = (v: number, span: number) => v + (v > 0.9 ? -1 : 1) * 24 / Math.max(1, span * k);
  const now = new Date().toISOString();
  return { ...f, id: crypto.randomUUID(), geometry: [clampPoint([offset(p[0], W), offset(p[1], H)])], style: { ...f.style }, sort, created_at: now, updated_at: now };
}