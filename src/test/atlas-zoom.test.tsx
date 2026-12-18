import { act, cleanup, render, fireEvent } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { AtlasZoomActions } from "@/components/ek/atlas/AtlasZoomActions";
import { childCoverage, zoomCrop, zoomDefaults, overlapsRenderedLand, showChildArtworkOnParent, viewportMapRect, centreAreaFrame, resizeAreaFrame, fitNearbyLandmass } from "@/lib/ek/atlas-zoom";
import {AtlasAreaFrame} from "@/components/ek/atlas/AtlasAreaFrame";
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
  ).toEqual({ entryId: null, name: "Province · E4", scale: "region" });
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
it("keeps ordinary zooming and panning clear of render invitations", () => {
  vi.useFakeTimers();
  const enter = vi.fn(), back = vi.fn();
  const at = (zoom: number, x = 0, hint: MapRow | null = null) => (
    <AtlasZoomActions parent={parent} hint={hint} autoChild={false}
      zoom={zoom} x={x} y={0} enter={enter} back={back} />
  );
  const ui = render(at(1));
  for (const [zoom, x] of [[1.8, 0], [3, 20], [3, 40], [10, 40]]) {
    ui.rerender(at(zoom, x));
    act(() => { vi.advanceTimersByTime(550); });
    expect(ui.container.firstChild).toBeNull();
  }
  expect(enter).not.toHaveBeenCalled();
  expect(back).not.toHaveBeenCalled();
  ui.rerender(at(3, 20, child));
  fireEvent.click(ui.getByRole("button", {name: "Open Marsh"}));
  expect(enter).toHaveBeenCalledWith(child);
  ui.rerender(at(.65));
  fireEvent.click(ui.getByRole("button", {name: "Back to Province"}));
  expect(back).toHaveBeenCalled();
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


it("previews only calibrated same-style child artwork without changing its parent",()=>{
 const parent={style_ref:"builtin:satellite"};
 const child={image_path:"private/child.webp",transform:[.2,0,.1,0,.2,.3],calibration_status:"calibrated",style_ref:"builtin:satellite"};
 expect(showChildArtworkOnParent(child,parent)).toBe(true);
 expect(showChildArtworkOnParent({...child,calibration_status:"approximate"},parent)).toBe(false);
 expect(showChildArtworkOnParent({...child,style_ref:"builtin:parchment"},parent)).toBe(false);
 expect(showChildArtworkOnParent({...child,transform:[.2,0,.9,0,.2,.3]},parent)).toBe(false);
});

it("captures the current mobile camera and fits the actual landmass rather than the edge sliver",()=>{
 const camera=viewportMapRect({x:-100,y:-60,k:.5},{w:350,h:650},2000,1000)!;
 expect(camera).toMatchObject({x0:.1,y0:.12,x1:.45,y1:1.42});
 const crop=zoomCrop(camera,3,2000,1000)!;
 const continent:Pt[]=[[.42,.30],[.76,.30],[.76,.69],[.42,.69]];
 const other:Pt[]=[[.02,.02],[.04,.02],[.04,.04],[.02,.04]];
 const fitted=fitNearbyLandmass(crop,[other,continent],2000,1000)!;
 expect(fitted.x0).toBeLessThan(.42);expect(fitted.x1).toBeGreaterThan(.76);
 expect(fitted.y0).toBeLessThan(.30);expect(fitted.y1).toBeGreaterThan(.69);
 expect((fitted.x1-fitted.x0)*2/(fitted.y1-fitted.y0)).toBeCloseTo(1.5);
 const moved=centreAreaFrame(fitted,[.99,.99]);
 expect(moved.x1).toBeCloseTo(1);expect(moved.y1).toBeCloseTo(1);
 const small=resizeAreaFrame(moved,.75,2000,1000);
 expect((small.x1-small.x0)*2/(small.y1-small.y0)).toBeCloseTo(1.5);
 expect(small.x1-small.x0).toBeLessThan(moved.x1-moved.x0);
});

it("lets the user explicitly fit or resize the source frame from the detail panel",()=>{
 const change=vi.fn();
 const ring:Pt[]=[[.42,.30],[.76,.30],[.76,.69],[.42,.69]];
 const rect={x0:.1,y0:.1,x1:.43,y1:.9};
 const ui=render(<AtlasAreaFrame url="test.webp" rect={rect} w={2000} h={1000} landmasses={[ring]} onChange={change}/>);
 fireEvent.click(ui.getByRole("button",{name:"Fit nearby landmass"}));
 expect(change).toHaveBeenCalledWith(fitNearbyLandmass(rect,[ring],2000,1000));
 fireEvent.click(ui.getByRole("button",{name:"Smaller area"}));
 expect(change).toHaveBeenCalledWith(resizeAreaFrame(rect,.75,2000,1000));
 fireEvent.keyDown(ui.getByRole("button",{name:/Reposition selected area/}),{key:"ArrowRight"});
 expect(change.mock.calls.at(-1)?.[0].x0).toBeGreaterThan(rect.x0);
});
