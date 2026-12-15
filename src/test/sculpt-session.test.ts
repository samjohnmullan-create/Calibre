import { expect, it } from "vitest";
import { cleanModel, heightfield } from "@/lib/ek/elevation";
import {
  startSculpt,
  finishSculpt,
  sculptHistory,
  type SculptHistory,
} from "@/lib/ek/sculpt-session";

it("applies each session once, retaining anchors and edits outside the visible coast", () => {
  const map = cleanModel({
    sourceImagePath: "p/world.webp",
    lowlandM: 100,
    peaks: [{ x: 0.25, y: 0.25, r: 0.1, name: "North", m: 2200 }],
  });
  const all = Uint8Array.of(1, 1, 1, 1);
  const a = startSculpt(map, all, 2, 2);
  expect(finishSculpt(a, a.original)).toEqual(map);
  const first = finishSculpt(a, Float32Array.of(200, 200, 4200, 100));
  expect(first.peaks).toEqual(map.peaks);
  const b = startSculpt(
    cleanModel(JSON.parse(JSON.stringify(first))),
    Uint8Array.of(1, 1, 0, 0),
    2,
    2,
  );
  expect([...b.original]).toEqual([200, 200, 0, 0]);
  const second = finishSculpt(b, Float32Array.of(130, 200, 0, 0));
  expect([...heightfield(second, all, 2, 2)]).toEqual([130, 200, 4200, 100]);
  const c = startSculpt(second, all, 2, 2);
  expect(finishSculpt(c, a.original)).toEqual(map);
  expect(() => finishSculpt(c, Float32Array.of(1))).toThrow(/dimensions/);
});
it("keeps 24 strokes, ignores unchanged taps and only discards redo on a fresh edit", () => {
  let state: SculptHistory = { past: [], field: Float32Array.of(0), future: [] };
  for (let i = 1; i <= 28; i++) state = sculptHistory(state, Float32Array.of(i));
  expect(state.past).toHaveLength(24);
  const back = sculptHistory(state, "undo");
  expect(back.field[0]).toEqual(27);
  expect(sculptHistory(back, Float32Array.of(27))).toBe(back);
  expect(sculptHistory(back, "redo")).toEqual(state);
  const edit = sculptHistory(back, Float32Array.of(123));
  expect(sculptHistory(edit, "redo")).toBe(edit);
  for (let i = 0; i < 25; i++) state = sculptHistory(state, "undo");
  expect(state.field[0]).toEqual(4);
});
