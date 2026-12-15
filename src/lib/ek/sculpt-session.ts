import { heightfield, type ElevationModel } from "./elevation";
import { encodeSculpt, sculptOffset } from "./sculpt-grid";

export type SculptHistory = { past: Float32Array[]; field: Float32Array; future: Float32Array[] };
export function startSculpt(
  model: ElevationModel,
  land: Uint8Array,
  width: number,
  height: number,
) {
  // Keep independent anchor heights: a second edit must never add the
  // previous session's delta twice. Retain offsets behind any hidden land.
  const { sculpt, ...base } = model;
  const anchors = heightfield(base, land, width, height);
  const original = anchors.slice();
  const offsets = new Float32Array(land.length);
  if (sculpt)
    for (let i = 0; i < land.length; i++) {
      offsets[i] = sculptOffset(
        sculpt,
        ((i % width) + 0.5) / width,
        (Math.floor(i / width) + 0.5) / height,
      );
      if (land[i]) original[i] = Math.max(0, Math.min(9000, anchors[i] + offsets[i]));
    }
  return { base, anchors, original, offsets, land, width, height };
}
export function finishSculpt(
  session: ReturnType<typeof startSculpt>,
  field: Float32Array,
): ElevationModel {
  const { base, anchors, original, offsets, land, width, height } = session;
  if (field.length !== land.length)
    throw Error("The map dimensions changed. Open the terrain again.");
  const delta = offsets.slice();
  for (let i = 0; i < land.length; i++) {
    if (land[i] && field[i] !== original[i]) delta[i] = field[i] - anchors[i];
  }
  const sculpt = encodeSculpt(delta, width, height);
  return sculpt ? { ...base, sculpt } : base;
}
export function sculptHistory(
  state: SculptHistory,
  action: "undo" | "redo" | Float32Array,
): SculptHistory {
  const { past, field, future } = state;
  if (action === "undo")
    return past.length
      ? { past: past.slice(0, -1), field: past[past.length - 1], future: [field, ...future] }
      : state;
  if (action === "redo")
    return future.length
      ? { past: [...past, field], field: future[0], future: future.slice(1) }
      : state;
  if (action.length !== field.length || !action.some((n, i) => n !== field[i])) return state;
  // Cap full-size undo at about 14 MiB, even on a square map.
  return { past: [...past.slice(-23), field], field: action, future: [] };
}
