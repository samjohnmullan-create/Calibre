import type { View, ViewportApi } from "@/components/ek/atlas/MapViewport";

// The palette and the main map have different amounts of usable space.
// Preserve the point under the centre and the actual screen pixels per
// source pixel. Fitting again on each switch makes the artwork jump.
export type CameraCentre = { cx: number; cy: number; k: number };
type Size = { w: number; h: number };

export function captureCamera(
  api: Pick<ViewportApi, "getView" | "size"> | null,
): CameraCentre | null {
  if (!api) return null;
  const { w, h } = api.size();
  const { x, y, k } = api.getView();
  if (!(w > 0 && h > 0 && k > 0) || ![w, h, x, y, k].every(Number.isFinite)) return null;
  return { cx: (w / 2 - x) / k, cy: (h / 2 - y) / k, k };
}

export function centreCamera({ cx, cy, k }: CameraCentre, { w, h }: Size): View {
  return { x: w / 2 - cx * k, y: h / 2 - cy * k, k };
}
