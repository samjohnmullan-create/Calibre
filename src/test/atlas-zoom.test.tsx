import { act, cleanup, render } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { AtlasZoomActions } from "@/components/ek/atlas/AtlasZoomActions";
import { childCoverage, zoomCrop, zoomDefaults, overlapsRenderedLand, showChildArtworkOnParent } from "@/lib/ek/atlas-zoom";
import type { MapRow } from "@/lib/ek/api";
import type { Pt } from "@/lib/ek/geometry";

const view = { x0: 0.3, y0: 0.3, x1: 0.7, y1: 0.7 };
const parent = { id: "P", name: "Province", scale: "province" } as MapRow;
const child = { id: "M", name: "Marsh" } as MapRow;
const village = { id: "v", name: "Grayford", type: "settlement", is_secret: false, properties: [] };
const site = { id: "s", name: "Windmill", type: "landmark", is_secret: false, properties: [] };
const pin = (id: string, x = 0.5) => ({
  lore_entry_id: id,
  kind: "marker",
  geometry: [[x, 0.5] as Pt],
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});
it("inscribes a supported crop without shifting the centre or going off-map", () => {
  const edges = { x0: -0.2, y0: 0.2, x1: 0.4, y1: 0.8 };
  const crop = zoomCrop(edges, 3, 2000, 1000)!;
  expect(crop.x0).toBeGreaterThanOrEqual(0);
  expect(crop.x1).toBeLessThanOrEqual(0.4);
  expect((crop.y0 + crop.y1) / 2).toBeCloseTo(0.5);
  expect(((crop.x1 - crop.x0) * 2) / (crop.y1 - crop.y0)).toBeCloseTo(1.5);
  expect(zoomCrop(view, 1, 2000, 1000)).toBeNull();
  expect(zoomCrop({ ...view, x0: 0.99, x1: 1.2 }, 3, 2000, 1000)).toBeNull();
});
it("picks a centred canonical marker, excluding private, draft and already linked entries", () => {
  const suggest = (entry = site) =>
    zoomDefaults(parent, view, [pin(entry.id)], [entry], "E4", new Set());
  expect(suggest(village)).toMatchObject({ entryId: "v", scale: "settlement", name: "Grayford" });
  expect(suggest()).toMatchObject({ entryId: "s", scale: "building" });
  expect(suggest({ ...site, is_secret: true }).entryId).toBeNull();
  const draft = { ...site, properties: [{ key: "_canon_status", value: "draft" }] };
  expect(zoomDefaults(parent, view, [pin("s")], [draft], "E4", new Set()).entryId).toBeNull();
  expect(zoomDefaults(parent, view, [pin("s")], [site], "E4", new Set(["s"])).entryId).toBeNull();
});
it("leaves ambiguous subjects unlinked", () => {
  expect(
    zoomDefaults(parent, view, [pin("s", 0.46), pin("v", 0.54)], [site, village], "E4", new Set()),
  ).toEqual({ entryId: null, name: "Province · E4", scale: "district" });
});
it("ignores a child whose bounding box contains the centre but whose polygon misses it", () => {
  expect(
    childCoverage(view, [
      [0.25, 0.25],
      [0.7, 0.25],
      [0.25, 0.7],
    ]),
  ).toEqual(0);
  expect(
    childCoverage(view, [
      [0.25, 0.25],
      [0.75, 0.25],
      [0.75, 0.75],
      [0.25, 0.75],
    ]),
  ).toEqual(1);
});
it("hands off once on deliberate zoom, never on a restored view or pan", () => {
  vi.useFakeTimers();
  const enter = vi.fn(),
    back = vi.fn(),
    wait = () =>
      act(() => {
        vi.advanceTimersByTime(550);
      });
  const renderAt = (zoom: number, x = 0) => (
    <AtlasZoomActions
      parent={parent}
      hint={child}
      autoChild
      zoom={zoom}
      x={x}
      y={1}
      back={back}
      enter={enter}
    />
  );
  const ui = render(renderAt(3));
  wait();
  ui.rerender(renderAt(3, 20));
  wait();
  expect(enter).not.toHaveBeenCalled();
  ui.rerender(renderAt(3.1));
  wait();
  expect(enter).toHaveBeenCalledExactlyOnceWith(child);
  ui.rerender(renderAt(0.65));
  wait();
  expect(back).toHaveBeenCalledOnce();
  ui.unmount();
  render(renderAt(0.65));
  wait();
  expect(back).toHaveBeenCalledOnce();
});

it("offers close-ups of rendered coastline, including narrow inlets, and skips uncharted parchment", () => {
  const area = {
    kind: "area",
    id: "land",
    geometry: [
      [0.6, 0.1],
      [0.8, 0.1],
      [0.8, 0.9],
      [0.6, 0.9],
    ] as Pt[],
  };
  const terrain = { land: "v1" };
  expect(overlapsRenderedLand(view, [area], terrain)).toBe(true);
  expect(overlapsRenderedLand({ ...view, x1: 0.55 }, [area], terrain)).toBe(false);
  expect(overlapsRenderedLand(view, [area])).toBe(false);
  expect(overlapsRenderedLand(view, [area], { other: "v1" })).toBe(false);
  expect(overlapsRenderedLand(view, [{ ...area, is_secret: true }], terrain)).toBe(false);
});


it("keeps generated close-up artwork separate from its parent until an explicit reconciliation",()=>{
 expect(showChildArtworkOnParent({generated:true})).toBe(false);
 expect(showChildArtworkOnParent({generated:false})).toBe(true);
});
