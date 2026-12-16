import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { AtlasStampStudio } from "@/components/ek/atlas/AtlasStampStudio";
import type { Feature, MapRow } from "@/lib/ek/api";
import { captureCamera, centreCamera, type CameraCentre } from "@/lib/ek/atlas-camera";
import type { LinkedStamps } from "@/components/ek/atlas/StampArtwork";
import type { Pt } from "@/lib/ek/geometry";
import {
  stampIcon,
  stampGroups,
  stampImage,
  stampInfo,
  stampKinds,
  type StampPlacement,
} from "@/lib/ek/atlas-stamps";

const map = {
  id: "m",
  name: "Annwn",
  project_id: "p",
  image_path: "p/world.webp",
  width: 1000,
  height: 500,
} as MapRow;
const button = (name: string) => screen.getByRole("button", { name });
const click = (name: string) => fireEvent.click(button(name));
const save = "Save stamps";
beforeEach(() => {
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      disconnect() {}
    },
  );
  vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockReturnValue(1_000);
  vi.spyOn(HTMLElement.prototype, "clientHeight", "get").mockReturnValue(500);
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});
function setup(
  existing: Feature[] = [],
  placementHeight?: (point: Pt) => number | null,
  initialCamera?: CameraCentre,
  linked?: LinkedStamps,
) {
  const onSave = vi.fn<(items: StampPlacement[]) => Promise<void>>().mockResolvedValue(undefined);
  const onClose = vi.fn();
  function view(m: MapRow) {
    return (
      <AtlasStampStudio
        map={m}
        imageUrl="signed"
        under={<span>Coast</span>}
        existing={existing}
        initialCamera={initialCamera}
        linked={linked}
        placementHeight={placementHeight}
        onSave={onSave}
        onClose={onClose}
      />
    );
  }
  const { rerender } = render(view(map));
  const area = screen.getByRole("application", { name: "Stamp placement map" });
  const stage = area.firstElementChild as HTMLElement;
  stage.setPointerCapture = vi.fn();
  function pointer(kind: string, x: number, id = 1) {
    fireEvent(
      stage,
      Object.assign(new MouseEvent("pointer" + kind, { bubbles: true, clientX: x, clientY: 250 }), {
        pointerId: id,
        pointerType: "touch",
      }),
    );
  }
  function tap(x: number) {
    pointer("down", x);
    pointer("up", x);
  }
  function icons() {
    return Array.from(stage.querySelectorAll("image")).map((i) => i.getAttribute("href"));
  }
  return {
    tap,
    pointer,
    stage,
    area,
    icons,
    onSave,
    onClose,
    refresh: (patch: Partial<MapRow>) => rerender(view({ ...map, ...patch })),
  };
}
it("places random variants on rapid taps, supports locked variations and saves only the new stamps", async () => {
  const prior = {
    style: { icon: stampIcon("rocks", 2), marker_scale: 2 },
    geometry: [[0.06, 0.3]],
  } as Feature;
  const { tap, icons, onSave, onClose } = setup([prior]);
  expect(screen.getByText("Coast")).toBeVisible();
  expect(icons()).toEqual([stampImage(prior.style.icon)]);
  expect(button("Random")).toHaveAttribute("aria-pressed", "true");
  expect(button(save)).toBeDisabled();
  tap(500);
  tap(595);
  tap(690);
  const random = icons();
  expect(random).toHaveLength(4);
  expect(random[1]).not.toEqual(random[2]);
  expect(random[2]).not.toEqual(random[3]);
  click("Cave");
  click("Variation 3");
  fireEvent.change(screen.getByRole("slider", { name: "Stamp size" }), {
    target: { value: "1.7" },
  });
  tap(405);
  tap(310);
  const cave = stampIcon("cave", 2);
  expect(icons().slice(-2)).toEqual([stampImage(cave), stampImage(cave)]);
  click("Undo stamp");
  expect(icons()).toHaveLength(5);
  click("Redo stamp");
  expect(icons()).toHaveLength(6);
  expect(onSave).not.toHaveBeenCalled();
  click(save);
  await waitFor(() => expect(onClose).toHaveBeenCalledOnce());
  const items = onSave.mock.calls[0][0];
  expect(items).toHaveLength(5);
  expect(items.map((i) => stampImage(i.icon))).toEqual(icons().slice(1));
  expect(items[0].point).toEqual([0.5, 0.5]);
  expect(items[3]).toEqual({ point: [0.4, 0.5], icon: cave, scale: 1.7 });
});
it("allows panning and pinch zoom, and rejects cancelled or off-map taps", () => {
  const { tap, pointer, icons } = setup();
  tap(0);
  pointer("down", 500);
  pointer("cancel", 500);
  pointer("down", 500);
  pointer("move", 590);
  pointer("up", 590);
  pointer("down", 500);
  pointer("down", 650, 2);
  pointer("move", 700, 2);
  pointer("up", 700, 2);
  pointer("up", 500);
  expect(icons()).toHaveLength(0);
  click("Fit map");
  tap(500);
  click("Undo stamp");
  expect(icons()).toHaveLength(0);
  tap(250);
  expect(button("Redo stamp")).toBeDisabled();
});
it("shows the cursor or last stamp elevation without reporting water, stale data or undone placements", () => {
  const { tap, stage, refresh } = setup([], ([x]) => (x < 0.5 ? null : x === 0.5 ? 0 : 1347.7));
  const hover = (clientX: number) =>
    fireEvent(
      stage,
      Object.assign(new MouseEvent("pointermove", { bubbles: true, clientX, clientY: 250 }), {
        pointerId: 3,
        pointerType: "mouse",
      }),
    );
  expect(screen.getByText("Tap to place")).toBeInTheDocument();
  tap(500);
  expect(screen.getByTitle("Elevation of last stamp")).toHaveTextContent("Last · 0 m");
  hover(595);
  expect(screen.getByTitle("Elevation at cursor")).toHaveTextContent("Here · 1,348 m");
  hover(405);
  expect(screen.getByText("Tap to place")).toBeInTheDocument();
  tap(595);
  expect(screen.getByTitle("Elevation of last stamp")).toHaveTextContent("Last · 1,348 m");
  click("Undo stamp");
  expect(screen.getByTitle("Elevation of last stamp")).toHaveTextContent("Last · 0 m");
  click("Undo stamp");
  expect(screen.queryByTitle("Elevation of last stamp")).toBeNull();
  click("Redo stamp");
  refresh({ image_path: "other" });
  expect(screen.queryByTitle("Elevation of last stamp")).toBeNull();
});
it("keeps an unsaved draft after a failed batch and blocks stale artwork", async () => {
  const { refresh, tap, icons, onSave, onClose } = setup();
  tap(500);
  const placed = icons();
  onSave.mockRejectedValueOnce(new Error("Layer changed"));
  click(save);
  expect(await screen.findByRole("alert")).toHaveTextContent("Layer changed");
  expect(icons()).toEqual(placed);
  expect(button(save)).toBeEnabled();
  refresh({ image_path: "new" });
  expect(button(save)).toBeDisabled();
  expect(screen.getByRole("alert")).toHaveTextContent("The map changed");
  vi.spyOn(window, "confirm").mockReturnValueOnce(false).mockReturnValueOnce(true);
  click("Close");
  expect(onClose).not.toHaveBeenCalled();
  click("Close");
  expect(onClose).toHaveBeenCalledOnce();
});
it("supports keyboard placement and blocks duplicate submissions while saving", async () => {
  const { area, onSave, onClose } = setup();
  let finish!: () => void;
  onSave.mockReturnValueOnce(
    new Promise<void>((resolve) => {
      finish = resolve;
    }),
  );
  click("Grove");
  click("Variation 4");
  fireEvent.keyDown(area, { key: "ArrowRight" });
  fireEvent.keyDown(area, { key: "Enter" });
  click(save);
  expect(button("Saving…")).toBeDisabled();
  click("Close");
  expect(onClose).not.toHaveBeenCalled();
  expect(onSave).toHaveBeenCalledExactlyOnceWith([
    { point: [0.51, 0.5], icon: stampIcon("grove", 3), scale: 1 },
  ]);
  finish();
  await waitFor(() => expect(onClose).toHaveBeenCalledOnce());
});
it("switches the stamp preview and new artwork between overhead and angled without changing old placements", async () => {
  const { tap, icons, stage, onSave, onClose } = setup();
  const preview = () => button("Variation 2").querySelector("img")!.getAttribute("src");
  expect(button("Overhead")).toHaveAttribute("aria-pressed", "true");
  click("Rocks");
  click("Variation 2");
  const overhead = stampImage(stampIcon("rocks", 1, "overhead"));
  expect(preview()).toEqual(overhead);
  tap(500);
  click("Angled");
  expect(button("Angled")).toHaveAttribute("aria-pressed", "true");
  const angled = stampImage(stampIcon("rocks", 1, "angled"));
  expect(angled).not.toEqual(overhead);
  expect(preview()).toEqual(angled);
  fireEvent(
    stage,
    Object.assign(new MouseEvent("pointermove", { bubbles: true, clientX: 595, clientY: 250 }), {
      pointerId: 3,
      pointerType: "mouse",
    }),
  );
  expect(icons()).toEqual([overhead, angled]);
  tap(595);
  tap(690);
  expect(icons()).toEqual([overhead, angled, angled]);
  click("Random");
  tap(405);
  tap(310);
  const current = icons();
  expect(current[3]).not.toEqual(current[2]);
  expect(current[4]).not.toEqual(current[3]);
  click("Overhead");
  expect(icons()).toEqual(current);
  click(save);
  await waitFor(() => expect(onClose).toHaveBeenCalledOnce());
  expect(onSave.mock.calls[0][0].map((i) => stampImage(i.icon))).toEqual(current);
});
it("keeps pending and saved stamps on the same patch of ground through pan, pinch and zoom", () => {
  const { tap, pointer, stage, icons } = setup([
    {
      style: { icon: stampIcon("forest", 0), marker_scale: 2 },
      geometry: [[0.6, 0.3]],
    } as Feature,
  ]);
  tap(405);
  const original = icons();
  const footprints = () =>
    Array.from(stage.querySelectorAll("image"), (image) =>
      ["x", "y", "width", "height"].map((name) => Number(image.getAttribute(name))),
    );
  const initial = footprints();
  expect(initial).toEqual([
    [584, 134, 32, 32],
    [392, 242, 16, 16],
  ]);
  const camera = stage.firstElementChild as HTMLElement;
  const fit = camera.style.transform;
  click("Zoom in");
  expect(camera.style.transform).not.toBe(fit);
  expect(footprints()).toEqual(initial);
  pointer("down", 500);
  pointer("move", 560);
  pointer("down", 740, 2);
  pointer("move", 650, 2);
  pointer("up", 650, 2);
  pointer("up", 560);
  expect(camera.style.transform).not.toBe(fit);
  expect(footprints()).toEqual(initial);
  click("Fit map");
  expect(camera.style.transform).toBe(fit);
  expect(footprints()).toEqual(initial);
  expect(icons()).toEqual(original);
});

it("browses each top-down collection and offers four labelled images per family", () => {
  setup();
  click("Angled");
  for (const { id: group, name } of stampGroups) {
    if (group === "terrain") continue;
    click(name);
    expect(screen.queryByRole("group", { name: "Stamp view" })).toBeNull();
    const kinds = within(screen.getByRole("group", { name: "Stamp type" })).getAllByRole("button");
    const entries = stampKinds.filter((entry) => entry.group === group);
    expect(kinds).toHaveLength(entries.length);
    const list = within(screen.getByRole("group", { name: "Stamp variation" }));
    for (const [index, { id, name }] of entries.entries()) {
      const tile = kinds[index];
      expect(tile).toHaveAccessibleName(name);
      expect(tile.querySelector("img")).toHaveAttribute("src", stampImage(stampIcon(id, 0)));
      fireEvent.click(tile);
      expect(tile).toHaveAttribute("aria-pressed", "true");
      const variants = list.getAllByRole("button").slice(1);
      expect(variants).toHaveLength(4);
      variants.forEach((choice, n) => {
        const info = stampInfo(stampIcon(id, n, "overhead"))!;
        expect(choice).toHaveAttribute("title", info.label);
        expect(choice.querySelector("img")).toHaveAttribute("src", info.image);
      });
    }
  }
});

it("finds exact variants across collections, including angled views, and preserves pending stamps", async () => {
  const { tap, icons, onSave } = setup();
  click("Angled");
  click("Grove");
  click("Variation 2");
  tap(360);
  function search(query: string) {
    click("Search stamps");
    const field = screen.getByRole("searchbox", { name: "Find stamps" });
    fireEvent.change(field, { target: { value: query } });
    return within(screen.getByRole("group", { name: "Matching stamps" }));
  }
  const bridges = search("STONE   broken");
  expect(bridges.getAllByRole("button")).toHaveLength(1);
  fireEvent.click(bridges.getByRole("button", { name: /Broken stone bridge/ }));
  expect(button("Structures")).toHaveAttribute("aria-pressed", "true");
  expect(button("Variation 4")).toHaveAttribute("aria-pressed", "true");
  tap(400);
  const water = search("reef lilac");
  fireEvent.click(water.getByRole("button", { name: /Lilac coral reef/ }));
  tap(440);
  expect(search("non-existent").queryAllByRole("button")).toHaveLength(0);
  expect(screen.getByText(/No matching stamps/)).toBeVisible();
  click("Close stamp search");
  expect(button("Water")).toHaveAttribute("aria-pressed", "true");
  click("Terrain");
  expect(button("Angled")).toHaveAttribute("aria-pressed", "true");
  expect(button("Grove")).toHaveAttribute("aria-pressed", "true");
  const caves = search("cave cliff angled");
  fireEvent.click(caves.getByRole("button", { name: /Cliff cleft cave/ }));
  tap(500);
  const expected = [
    stampIcon("grove", 1, "angled"),
    stampIcon("bridge", 3),
    stampIcon("reef", 3),
    stampIcon("cave", 1, "angled"),
  ];
  expect(icons()).toEqual(expected.map(stampImage));
  click(save);
  await waitFor(() => expect(onSave).toHaveBeenCalledOnce());
  expect(onSave.mock.calls[0][0].map(({ icon }) => icon)).toEqual(expected);
});

it("rotates around each centre and keeps the chosen angle through placement, history and save", async () => {
  const { tap, stage, onSave } = setup([
    {
      style: { icon: stampIcon("waterfall", 1), stamp_rotation: 45 },
      geometry: [[0.3, 0.4]],
    } as Feature,
  ]);
  const transforms = () =>
    Array.from(stage.querySelectorAll("image"), (el) => el.getAttribute("transform"));
  expect(transforms()).toEqual(["rotate(45 300 200)"]);
  click("Structures");
  click("Bridges");
  click("Variation 2");
  const slider = screen.getByRole("slider", { name: "Stamp rotation" });
  click("Rotate stamp left");
  expect(slider).toHaveValue("345");
  click("Rotate stamp right");
  expect(slider).toHaveValue("0");
  fireEvent.change(slider, { target: { value: "90" } });
  fireEvent(
    stage,
    Object.assign(new MouseEvent("pointermove", { bubbles: true, clientX: 500, clientY: 250 }), {
      pointerId: 2,
      pointerType: "mouse",
    }),
  );
  expect(transforms().at(-1)).toBe("rotate(90 500 250)");
  tap(500);
  click("Rotate stamp right");
  tap(595);
  click("Reset stamp rotation");
  tap(405);
  click("Undo stamp");
  click("Redo stamp");
  click("Zoom in");
  expect(transforms()).toEqual([
    "rotate(45 300 200)",
    "rotate(90 500 250)",
    "rotate(105 600 250)",
    null,
  ]);
  click(save);
  await waitFor(() => expect(onSave).toHaveBeenCalledOnce());
  expect(onSave.mock.calls[0][0]).toEqual([
    { point: [0.5, 0.5], icon: stampIcon("bridge", 1), scale: 1, rotation: 90 },
    { point: [0.6, 0.5], icon: stampIcon("bridge", 1), scale: 1, rotation: 105 },
    { point: [0.4, 0.5], icon: stampIcon("bridge", 1), scale: 1 },
  ]);
});

it("retains terrain angle, locked choices, size and pending placements across collections", async () => {
  const { tap, icons, onSave, onClose } = setup();
  click("Angled");
  click("Grove");
  click("Variation 2");
  tap(405);
  click("Biomes");
  click("Dunes");
  click("Variation 4");
  fireEvent.change(screen.getByRole("slider", { name: "Stamp size" }), {
    target: { value: "1.5" },
  });
  tap(500);
  click("Fantasy");
  click("Crystals");
  expect(button("Random")).toHaveAttribute("aria-pressed", "true");
  click("Variation 3");
  tap(595);
  const expected = [
    stampIcon("grove", 1, "angled"),
    stampIcon("dunes", 3),
    stampIcon("crystals", 2),
  ];
  expect(icons()).toEqual(expected.map(stampImage));
  click("Terrain");
  expect(button("Angled")).toHaveAttribute("aria-pressed", "true");
  expect(button("Grove")).toHaveAttribute("aria-pressed", "true");
  expect(button("Variation 2")).toHaveAttribute("aria-pressed", "true");
  click("Biomes");
  expect(button("Dunes")).toHaveAttribute("aria-pressed", "true");
  expect(button("Variation 4")).toHaveAttribute("aria-pressed", "true");
  expect(screen.getByText(stampInfo(expected[1])!.label)).toBeVisible();
  tap(690);
  click(save);
  await waitFor(() => expect(onClose).toHaveBeenCalledOnce());
  const batch = onSave.mock.calls[0][0];
  expect(batch.map((item) => item.icon)).toEqual([...expected, expected[1]]);
  expect(batch.map((item) => item.scale)).toEqual([1, 1.5, 1.5, 1.5]);
});

it("doubles both screen dimensions on pinch and returns to the original size on zoom out", () => {
  const { stage, tap, pointer } = setup(
    [
      {
        style: { icon: stampIcon("cave", 2), marker_scale: 1.5 },
        geometry: [[0.4, 0.6]],
      } as Feature,
    ],
    undefined,
    { cx: 500, cy: 250, k: 1 },
  );
  tap(540);
  const camera = stage.firstElementChild as HTMLElement;
  const measure = () => {
    const zoom = Number(camera.style.transform.match(/scale\(([^)]+)\)/)?.[1]);
    return Array.from(stage.querySelectorAll("image"), (image) => {
      // Check every transform between the map and the image, not just
      // the SVG attributes. Inverse zoom here would turn art into a pin.
      for (let node: Element | null = image; node && node !== camera; node = node.parentElement) {
        expect(node.getAttribute("transform")).toBeNull();
        expect((node as SVGElement).style.transform).toBe("");
      }
      return ["width", "height"].map((key) => Number(image.getAttribute(key)) * zoom);
    });
  };
  const readout = screen.getByLabelText("Stamp width on screen");
  expect(readout).toHaveTextContent("16 px");
  expect(measure()).toEqual([
    [24, 24],
    [16, 16],
  ]);
  pointer("down", 400);
  pointer("down", 600, 2);
  pointer("move", 300);
  pointer("move", 700, 2);
  expect(readout).toHaveTextContent("32 px");
  expect(measure()).toEqual([
    [48, 48],
    [32, 32],
  ]);
  pointer("move", 400);
  pointer("move", 600, 2);
  pointer("up", 600, 2);
  pointer("up", 400);
  expect(measure()).toEqual([
    [24, 24],
    [16, 16],
  ]);
  expect(screen.getByRole("slider", { name: "Stamp size" })).toHaveValue("1");
});

it("carries the same ground centre and pixel scale across different main and stamp view sizes", async () => {
  const mainSize = { w: 760, h: 400 };
  const snapshot = captureCamera({
    size: () => mainSize,
    getView: () => ({ x: -220, y: 0, k: 1 }),
  });
  expect(snapshot).toEqual({ cx: 600, cy: 200, k: 1 });
  const { stage, tap, onSave, onClose } = setup([], undefined, snapshot!);
  const camera = stage.firstElementChild as HTMLElement;
  expect(camera.style.transform).toBe("translate(-100px, 50px) scale(1)");
  click("Zoom in");
  tap(500);
  click(save);
  await waitFor(() => expect(onClose).toHaveBeenCalledOnce());
  expect(onSave.mock.calls[0][0][0].point).toEqual([0.6, 0.4]);
  expect(centreCamera(onClose.mock.calls[0][0], mainSize)).toEqual({ x: -520, y: -100, k: 1.5 });
  expect(captureCamera(null)).toBeNull();
});

it("keeps scaled parent and child stamps in view and excludes them from the saved batch", async () => {
  const parent = {
    id: "p",
    kind: "marker",
    layer_id: "natural",
    style: { icon: stampIcon("forest", 0) },
    childGeom: [[0.4, 0.5]],
    stampProjection: { matrix: [2, 0, 0, 0, 2, 0], width: 1000, height: 500 },
  };
  const child = {
    id: "c",
    kind: "marker",
    layer_id: "natural",
    style: { icon: stampIcon("portal", 0) },
    parentPt: [0.5, 0.3],
    stampProjection: { matrix: [0.5, 0, 0, 0, 0.5, 0], width: 1000, height: 500 },
  };
  const links: LinkedStamps = {
    parents: [parent as LinkedStamps["parents"][number]],
    children: [child as LinkedStamps["children"][number]],
    layers: new Map([["natural", { opacity: 0.5 }]]),
  };
  const { stage, tap, onSave, onClose } = setup([], undefined, { cx: 500, cy: 250, k: 1 }, links);
  const [forest, portal] = stage.querySelectorAll("image");
  expect(forest).toHaveAttribute("transform", "matrix(2 0 0 2 400 250)");
  expect(forest).toHaveAttribute("opacity", "0.275");
  expect(portal).toHaveAttribute("transform", "matrix(0.5 0 0 0.5 500 150)");
  expect(portal).toHaveAttribute("opacity", "0.5");
  tap(550);
  click(save);
  await waitFor(() => expect(onClose).toHaveBeenCalledOnce());
  expect(onSave.mock.calls[0][0]).toHaveLength(1);
});
