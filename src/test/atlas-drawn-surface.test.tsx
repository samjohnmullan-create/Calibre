import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, renderHook, screen, waitFor } from "@testing-library/react";
import { useState, type ButtonHTMLAttributes } from "react";
import { useElevation } from "@/components/ek/atlas/Elevation";
import type { Feature, MapRow } from "@/lib/ek/api";
import { drawnSurface, type DrawnSurface } from "@/lib/ek/atlas-drawn-surface";
import { landDigest } from "@/lib/ek/atlas-drawing";
import { readDrawing } from "@/lib/ek/atlas-drawing-store";
import { currentPhysicalGeography, geographyLandMask } from "@/lib/ek/world-geography";
import {
  heightAt,
  heightfield,
  cleanModel,
  elevationPath,
  type ElevationModel,
} from "@/lib/ek/elevation";
import type { Pt } from "@/lib/ek/geometry";
import { hydrologyPath, type Hydrology } from "@/lib/ek/hydrology";
import { encodeSculpt } from "@/lib/ek/sculpt-grid";
import { makeWorldPlan, worldPlanPath } from "@/lib/ek/world-plan";

const reads = vi.hoisted(() => ({
  signedUrl: vi.fn(async (path: string) => "signed/" + path),
  estimate: vi.fn(async () => ({ ok: false, error: "test" })),
  loadWater: vi.fn(),
  features: vi.fn(),
  layers: vi.fn(),
  single: vi.fn(),
  bucket: vi.fn((_name: string) => ({ list: async () => ({ data: [] as { name: string }[] }) })),
}));
vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    from: () => ({
      select() {
        return this;
      },
      eq() {
        return this;
      },
      single: reads.single,
    }),
    storage: { from: reads.bucket },
  },
}));
vi.mock("@/lib/ek/api", () => ({
  signedUrl: reads.signedUrl,
  qk: {},
  featuresQuery: (id: string) => ({ queryKey: ["features", id], queryFn: reads.features }),
  layersQuery: (id: string) => ({ queryKey: ["layers", id], queryFn: reads.layers }),
}));
vi.mock("@/lib/ek/map-files", async (importOriginal) => ({
  loadElevation: (await importOriginal<typeof import("@/lib/ek/map-files")>()).loadElevation,
  loadLatitudes: async () => null,
  loadWorldPlan: async () => null,
  inheritedLatitudeKey: () => ["parent"],
  loadWater: reads.loadWater,
}));
vi.mock("@tanstack/react-start", () => ({ useServerFn: () => reads.estimate }));
vi.mock("@/lib/ek/ai/elevation.functions", () => ({ analyzeElevation: reads.estimate }));
vi.mock("@/lib/ek/ai/map-gen-client", () => ({
  downscale: async (url: string) => url,
  annotateMap: async (url: string) => url + "-grid",
}));
vi.mock("@/components/ek/SparkButton", () => ({
  SparkButton: ({ children, onClick, disabled }: ButtonHTMLAttributes<HTMLButtonElement>) => (
    <button onClick={onClick} disabled={disabled}>
      {children}
    </button>
  ),
}));

const ring: Pt[][] = [
  [
    [0.1, 0.1],
    [0.9, 0.1],
    [0.9, 0.9],
    [0.1, 0.9],
  ],
];
const lakes = [
  {
    name: "Lake",
    pts: [
      [0.4, 0.4],
      [0.6, 0.4],
      [0.6, 0.6],
      [0.4, 0.6],
    ] as Pt[],
  },
];
const image = "p/maps/m/blank-v1.webp";
const map = {
  project_id: "p",
  id: "m",
  scale: "world",
  image_path: image,
  width: 3840,
  height: 1920,
} as MapRow;
const feature = {
  id: "362b9a0b-3424-4dc3-8899-83259eee5f99",
  project_id: "p",
  map_id: "m",
  label: "North",
  kind: "area",
  geometry: ring[0],
  layer_id: "land",
  style: { atlas_draw: { version: 1, strokes: [] } },
} as unknown as Feature;
const id = "acdf03fb-ec78-4a7e-8c65-feca381b6011";
const path = "p/maps/m/visual-" + id + ".webp";
const rendered = {
  ...map,
  visual_artwork: {
    version: 1,
    basis: image,
    active: id,
    revisions: [
      {
        id,
        path,
        createdAt: "2026-11-03T01:02:03Z",
        kind: "terrain",
        width: 3840,
        height: 1920,
        children: [],
        terrain: { [feature.id]: landDigest(readDrawing(feature)!) },
      },
    ],
  },
} as MapRow;

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.resetAllMocks();
  vi.unstubAllGlobals();
});

it("uses drawn geometry before rendering, preserves lakes and gives priority to accepted geography", () => {
  const drawn = drawnSurface(map, [feature], false)!;
  expect(drawn).toEqual({ landmasses: ring, estimatePath: null });
  const surface = currentPhysicalGeography(null, { lakes }, drawn.landmasses);
  const mask = geographyLandMask(surface, 10, 10, new Uint8Array(100));
  const heights = heightfield(cleanModel({ lowlandM: 200 }), mask, 10, 10);
  expect(heights[0]).toBe(0);
  expect(heights[22]).toBe(200);
  expect(heights[55]).toBe(0);
  const plan = makeWorldPlan(
    {
      lowlandM: 50,
      peaks: [],
      ridges: [],
      plateaus: [],
      rivers: [],
      lakes: [],
      biomes: [],
      notes: "",
      landmasses: [
        [
          { x: 0.1, y: 0.2 },
          { x: 0.2, y: 0.2 },
          { x: 0.2, y: 0.3 },
        ],
      ],
    },
    {},
    40000,
  );
  expect(currentPhysicalGeography(plan, null, drawn.landmasses)?.landmasses).toEqual(
    plan.landmasses,
  );
});

it("only estimates current, visible, same-map land and never sends a fogged or empty surface", () => {
  expect(drawnSurface(rendered, [feature], false)?.estimatePath).toBe(path);
  for (const rows of [
    [],
    [{ ...feature, is_secret: true }],
    [{ ...feature, map_id: "other" }],
    [{ ...feature, geometry: [] }],
  ]) {
    expect(drawnSurface(rendered, rows, false)).toEqual({ landmasses: [], estimatePath: null });
  }
  expect(drawnSurface(rendered, [feature], true)).toEqual({ landmasses: [], estimatePath: null });
  expect(
    drawnSurface(rendered, [{ ...feature, geometry: [...feature.geometry].reverse() }], false)
      ?.estimatePath,
  ).toBeNull();
  expect(drawnSurface({ ...map, image_path: "p/photo.webp" }, [feature], false)).toBeUndefined();
});

function Physical({ drawing }: { drawing?: DrawnSurface | "pending" }) {
  const [main, setMain] = useState(false);
  const state = useElevation({
    map: rendered,
    drawing,
    drawnAreas: [feature],
    url: image,
    active: !main,
    onEnterSculpt: () => setMain(true),
    placementWater: main,
    spanKm: 40000,
    canEdit: true,
  });
  return (
    <>
      {state.panel}
      {main && <button onClick={() => setMain(false)}>Physical view</button>}
      {state.placementWaterUnder}
      {state.sculptor}
      <button onClick={() => state.openSculpt("lake")}>Water shortcut</button>
      <button onClick={() => state.openSculpt("river")}>River shortcut</button>
      <button onClick={() => state.editTap([0.2, 0.2])}>Tap land</button>
      <output>
        {state.geography?.landmasses?.length ?? 0} land · {state.geography?.lakes.length ?? 0} lakes
      </output>
    </>
  );
}
it("waits for drawings and allows a free manual draft before the first rendering", async () => {
  const client = new QueryClient();
  reads.loadWater.mockResolvedValue({ version: 1, lakes, rivers: [], sourceImagePath: image });
  const view = (d?: DrawnSurface | "pending") => (
    <QueryClientProvider client={client}>
      <Physical drawing={d} />
    </QueryClientProvider>
  );
  const panel = render(view("pending"));
  expect(screen.getByRole("button", { name: /Create terrain manually/ })).toBeDisabled();
  panel.rerender(view(drawnSurface(map, [feature], false)));
  await screen.findByText("1 land · 1 lakes");
  expect(screen.queryByText(/Estimate .* terrain/)).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: /Create terrain manually/ }));
  const save = await screen.findByRole("button", { name: "Save terrain" });
  fireEvent.click(screen.getByRole("button", { name: "+ Peak" }));
  fireEvent.click(screen.getByRole("button", { name: "Tap land" }));
  expect(screen.getByText(/1 peaks/)).toBeInTheDocument();
  expect(save).toBeEnabled();
  // A different visibility state must immediately recompute warnings.
  panel.rerender(view(drawnSurface(map, [feature], true)));
  expect(save).toBeDisabled();
  panel.rerender(view(drawnSurface(map, [feature], false)));
  await waitFor(() => expect(save).toBeEnabled());
  fireEvent.click(screen.getByRole("button", { name: "Undo terrain" }));
  expect(screen.getByText(/0 peaks/)).toBeInTheDocument();
  expect(reads.signedUrl).not.toHaveBeenCalled();
});

it("surveys the rendered pixels while keeping the original map registration", async () => {
  const client = new QueryClient();
  reads.loadWater.mockResolvedValue({ version: 1, lakes, rivers: [], sourceImagePath: "old" });
  render(
    <QueryClientProvider client={client}>
      <Physical drawing={drawnSurface(rendered, [feature], false)} />
    </QueryClientProvider>,
  );
  await screen.findByText("1 land · 0 lakes");
  fireEvent.click(screen.getByRole("button", { name: "Estimate rendered terrain" }));
  await waitFor(() =>
    expect(reads.estimate).toHaveBeenCalledWith({
      data: {
        mapId: map.id,
        sourceImagePath: image,
        imageDataUrl: "signed/" + path,
        gridImageDataUrl: "signed/" + path + "-grid",
      },
    }),
  );
  expect(reads.signedUrl).toHaveBeenCalledExactlyOnceWith(path);
});

const file = elevationPath(map.project_id, map.id);
const waterFile = hydrologyPath(map.project_id, map.id);

async function openPhysicalEditor(water?: Hydrology) {
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  );
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockImplementation(function (
    this: HTMLCanvasElement,
  ) {
    if (this.width === 1) return null; // Skip the optional CSS colour swatch.
    return {
      createImageData: (w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4) }),
      putImageData: vi.fn(),
    } as unknown as CanvasRenderingContext2D;
  });
  const client = new QueryClient();
  const files = new Map<string, string>();
  if (water) files.set(waterFile, JSON.stringify(water));
  let failNextWater = false;
  const bucket = {
    list: async (folder = "") => ({
      data: [...files.keys()]
        .filter((key) => key.startsWith(folder + "/"))
        .map((key) => ({ name: key.split("/").at(-1)! })),
    }),
    download: async (key: string) => ({ data: { text: async () => files.get(key) } }),
    upload: vi.fn(async (key: string, blob: Blob) => {
      if (key === waterFile && failNextWater) {
        failNextWater = false;
        return { error: new Error("Storage busy") };
      }
      // jsdom implements FileReader, but lacks Blob.text().
      const text = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result));
        reader.onerror = () => reject(reader.error);
        reader.readAsText(blob);
      });
      files.set(key, text);
      return { error: null };
    }),
  };
  reads.bucket.mockReturnValue(bucket);
  reads.single.mockResolvedValue({ data: rendered, error: null });
  const api = await vi.importActual<typeof import("@/lib/ek/map-files")>("@/lib/ek/map-files");
  reads.loadWater.mockImplementation(api.loadWater);
  reads.features.mockResolvedValue([feature]);
  reads.layers.mockResolvedValue([
    { id: feature.layer_id, project_id: map.project_id, category: "landmass", visible: true },
  ]);
  render(
    <QueryClientProvider client={client}>
      <Physical drawing={drawnSurface(rendered, [feature], false)} />
    </QueryClientProvider>,
  );
  await waitFor(() => expect(screen.getByRole("button", { name: /Sculpt terrain/ })).toBeEnabled());
  return {
    client,
    files,
    bucket,
    failWater: () => {
      failNextWater = true;
    },
  };
}

it("reopens and saves two sculpt sessions on the drawn land and refuses a later stale save", async () => {
  // A second draft compares its cache against a fresh parse of the uploaded bytes.
  const { client, files, bucket } = await openPhysicalEditor();
  async function raiseAndSave() {
    const physical = screen.queryByRole("button", { name: "Physical view" });
    if (physical) fireEvent.click(physical);
    const open = screen.getByRole("button", { name: /Sculpt terrain/ });
    await waitFor(() => expect(open).toBeEnabled());
    fireEvent.click(open);
    const canvas = await screen.findByRole("application", { name: "Terrain sculpting canvas" });
    fireEvent.keyDown(canvas, { key: " " });
    const save = screen.getByRole("button", { name: "Save elevation" });
    expect(save).toBeEnabled();
    fireEvent.click(save);
  }
  let previous = 0;
  for (const count of [1, 2]) {
    await raiseAndSave();
    await waitFor(() =>
      expect(screen.queryByRole("application", { name: "Terrain sculpting canvas" })).toBeNull(),
    );
    expect(bucket.upload).toHaveBeenCalledTimes(count);
    const model: ElevationModel = JSON.parse(files.get(file)!);
    expect(model.sourceImagePath).toBe(image);
    expect(model.sculpt).toBeDefined();
    expect(client.getQueryData(["elevation", file])).toEqual(model);
    const summit = heightAt(model, 0.5, 0.5);
    expect(summit).toBeGreaterThan(previous + 400);
    previous = summit;
  }
  reads.features.mockResolvedValue([]);
  await raiseAndSave();
  expect(await screen.findByRole("alert")).toHaveTextContent(/drawn land changed/i);
  reads.features.mockResolvedValue([feature]);
  const external = JSON.stringify(cleanModel({ sourceImagePath: image, lowlandM: 250 }));
  files.set(file, external);
  fireEvent.click(screen.getByRole("button", { name: "Save elevation" }));
  expect(await screen.findByRole("alert")).toHaveTextContent(/saved elevation changed/i);
  expect(files.get(file)).toBe(external);
  expect(bucket.upload).toHaveBeenCalledTimes(2);
  expect([...files.keys()]).toEqual([file]);
  expect(reads.bucket.mock.calls.every(([bucket]) => bucket === "project-files")).toBe(true);
  expect(reads.estimate).not.toHaveBeenCalled();
});

const existingWater: Hydrology = {
  version: 1,
  sourceImagePath: image,
  lakes: [
    {
      name: "Western lake",
      pts: [
        [0.2, 0.3],
        [0.3, 0.3],
        [0.3, 0.4],
        [0.2, 0.4],
      ],
    },
  ],
  rivers: [
    {
      name: "Eastern river",
      pts: [
        [0.526, 0.2],
        [0.526, 0.9],
      ],
    },
  ],
};

const press = (name: string | RegExp) => fireEvent.click(screen.getByRole("button", { name }));
async function startRiver(raise: boolean) {
  press(raise ? /Sculpt terrain/ : "River shortcut");
  const canvas = await screen.findByRole("application", { name: "Terrain sculpting canvas" });
  if (raise) {
    fireEvent.keyDown(canvas, { key: " " });
    press("River");
  }
  return canvas;
}
async function drawTributary(raise = false) {
  const canvas = await startRiver(raise);
  fireEvent.keyDown(canvas, { key: " " });
  fireEvent.keyDown(canvas, { key: "ArrowRight", shiftKey: true });
  fireEvent.keyDown(canvas, { key: "ArrowRight", shiftKey: true });
  fireEvent.keyDown(canvas, { key: " " });
}

it("draws a tributary directly from the map without creating elevation or replacing existing water", async () => {
  const { files, bucket, client } = await openPhysicalEditor(existingWater);
  await drawTributary();
  press("Save river");
  await waitFor(() =>
    expect(screen.queryByRole("application", { name: "Terrain sculpting canvas" })).toBeNull(),
  );
  const water: Hydrology = JSON.parse(files.get(waterFile)!);
  expect(water.sourceImagePath).toBe(image);
  expect(water.lakes).toEqual(existingWater.lakes);
  expect(water.rivers[0]).toEqual(existingWater.rivers[0]);
  expect(water.rivers).toHaveLength(2);
  expect(water.rivers[1].pts[0]).toEqual([0.5, 0.5]);
  expect(water.rivers[1].pts.at(-1)![0]).toBeCloseTo(0.526, 3);
  expect(client.getQueryData(["hydrology", waterFile])).toEqual(water);
  expect(bucket.upload.mock.calls.map(([key]) => key)).toEqual([waterFile]);
  expect(reads.estimate).not.toHaveBeenCalled();
});

it("paints one sized pond in place, preserves surveyed water and saves without creating elevation", async () => {
  const { files, bucket } = await openPhysicalEditor(existingWater);
  press("Water shortcut");
  expect(screen.queryByRole("button", { name: /Sculpt terrain/ })).toBeNull();
  const canvas = await screen.findByRole("application", { name: "Terrain sculpting canvas" });
  expect(screen.queryByRole("dialog")).toBeNull();
  const size = screen.getByRole("slider", { name: "Water size" });
  fireEvent.change(size, { target: { value: "12" } });
  fireEvent.keyDown(canvas, { key: " " });
  press("Undo water change");
  expect(screen.getByRole("button", { name: "Save water" })).toBeDisabled();
  press("Redo water change");
  press("Sculpt");
  press("Water");
  expect(screen.getByRole("slider", { name: "Water size" })).toHaveValue("12");
  expect(screen.getByRole("application", { name: "Terrain sculpting canvas" })).toBe(canvas);
  press("Save water");
  const painted = await screen.findByLabelText("Painted water");
  expect(painted.querySelectorAll("g polygon")).toHaveLength(1);
  expect(painted.querySelector("clipPath polygon")).not.toBeNull();
  expect(painted.querySelector("polyline")).toBeNull();
  const water: Hydrology = JSON.parse(files.get(waterFile)!);
  expect(water.lakes[0]).toEqual(existingWater.lakes[0]);
  expect(water.lakes[1].painted).toBe(true);
  const ys = water.lakes[1].pts.map((pt) => pt[1]);
  expect(Math.max(...ys) - Math.min(...ys)).toBeCloseTo(0.12, 1);
  expect(water.rivers).toEqual(existingWater.rivers);
  expect(bucket.upload.mock.calls.map(([key]) => key)).toEqual([waterFile]);
  expect(files.has(file)).toBe(false);
});

it("keeps the sculpt, river width and lake across tool switches and saves all three together", async () => {
  const { files, bucket } = await openPhysicalEditor();
  await drawTributary(true);
  fireEvent.change(screen.getByRole("slider", { name: "River size" }), {
    target: { value: "2.4" },
  });
  press("Water");
  const canvas = screen.getByRole("application", { name: "Terrain sculpting canvas" });
  for (let i = 0; i < 9; i++) fireEvent.keyDown(canvas, { key: "ArrowUp", shiftKey: true });
  fireEvent.keyDown(canvas, { key: " " });
  press("River");
  expect(screen.getByRole("slider", { name: "River size" })).toHaveValue("2.4");
  press("Save both");
  const painted = await screen.findByLabelText("Painted water");
  expect(Number(painted.querySelector("polyline")?.getAttribute("stroke-width"))).toBeCloseTo(
    0.024 * 1920,
  );
  const water: Hydrology = JSON.parse(files.get(waterFile)!);
  expect(water.rivers[0].width).toBe(0.024);
  expect(water.lakes[0].painted).toBe(true);
  expect(heightAt(JSON.parse(files.get(file)!), 0.5, 0.5)).toBeGreaterThan(400);
  expect(bucket.upload.mock.calls.map(([key]) => key)).toEqual([file, waterFile]);
});

it("routes a first river from an unsaved peak to the coast and saves both layers in one action", async () => {
  const { files, bucket } = await openPhysicalEditor();
  const canvas = await startRiver(true);
  press("Follow downhill");
  fireEvent.keyDown(canvas, { key: " " });
  expect(bucket.upload).not.toHaveBeenCalled();
  press("Save both");
  await waitFor(() =>
    expect(screen.queryByRole("application", { name: "Terrain sculpting canvas" })).toBeNull(),
  );
  const terrain: ElevationModel = JSON.parse(files.get(file)!);
  const water: Hydrology = JSON.parse(files.get(waterFile)!);
  expect(water.rivers).toHaveLength(1);
  const { pts } = water.rivers[0];
  expect(pts[0]).toEqual([0.5, 0.5]);
  const mouth = pts.at(-1)!;
  expect(mouth.some((n) => n < 0.1 || n > 0.9)).toBe(true);
  expect(heightAt(terrain, ...pts[0])).toBeGreaterThan(heightAt(terrain, ...mouth) + 400);
  expect(bucket.upload).toHaveBeenCalledTimes(2);
});

it("checks fresh water before writing either part of a combined save", async () => {
  const { files, bucket } = await openPhysicalEditor(existingWater);
  await drawTributary(true);
  const external = JSON.stringify({ ...existingWater, rivers: [] });
  files.set(waterFile, external);
  press("Save both");
  expect(await screen.findByRole("alert")).toHaveTextContent(/water.*chang/i);
  expect(files.get(waterFile)).toEqual(external);
  expect(bucket.upload).not.toHaveBeenCalled();
});

it("keeps an unsaved river available for retry after elevation was already written", async () => {
  const { files, bucket, failWater } = await openPhysicalEditor(existingWater);
  await drawTributary(true);
  failWater();
  press("Save both");
  expect(await screen.findByRole("alert")).toHaveTextContent(/elevation|terrain/i);
  const savedHeight = files.get(file)!;
  expect(heightAt(JSON.parse(savedHeight), 0.5, 0.5)).toBeGreaterThan(400);
  expect(JSON.parse(files.get(waterFile)!)).toEqual(existingWater);
  press("Save river");
  await waitFor(() =>
    expect(screen.queryByRole("application", { name: "Terrain sculpting canvas" })).toBeNull(),
  );
  expect(files.get(file)).toEqual(savedHeight);
  expect(JSON.parse(files.get(waterFile)!).rivers).toHaveLength(2);
  expect(bucket.upload.mock.calls.map(([key]) => key)).toEqual([file, waterFile, waterFile]);
});

it("keeps saved sculpt relief on the regular map and stamp map without activating the physical lens", async () => {
  const put = vi.fn();
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue({
    createImageData: (w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4) }),
    putImageData: put,
  } as unknown as CanvasRenderingContext2D);
  const client = new QueryClient();
  const model = cleanModel({
    sourceImagePath: image,
    lowlandM: 100,
    sculpt: encodeSculpt(new Float32Array([0, 1200, 0, 0]), 2, 2),
  });
  client.setQueryData(["elevation", file], model);
  client.setQueryData(["hydrology", waterFile], {
    version: 1,
    lakes,
    rivers: [],
    sourceImagePath: image,
  });
  const drawing = drawnSurface(map, [feature], false)!;
  function Guide({ on, surface }: { on: boolean; surface: DrawnSurface }) {
    const { placementUnder, placementHeight, under } = useElevation({
      map: rendered,
      drawing: surface,
      url: image,
      active: false,
      placementRelief: on,
      spanKm: 40000,
      canEdit: true,
    });
    return (
      <>
        {under}
        <div>{placementUnder}</div>
        <div>{placementUnder}</div>
        <output>
          {JSON.stringify(
            [
              [0.75, 0.25],
              [0.5, 0.5],
              [0, 0],
              [-0.1, 0.3],
            ].map((p) => placementHeight(p as Pt)),
          )}
        </output>
      </>
    );
  }
  const view = (on: boolean, surface = drawing) => (
    <QueryClientProvider client={client}>
      <Guide on={on} surface={surface} />
    </QueryClientProvider>
  );
  const panel = render(view(false));
  expect(put).not.toHaveBeenCalled();
  panel.rerender(view(true));
  expect(await screen.findByText("[1300,null,null,null]")).toBeInTheDocument();
  expect(screen.getAllByRole("img", { name: "Saved elevation relief" })).toHaveLength(2);
  expect(put).toHaveBeenCalledTimes(2);
  expect(put.mock.calls[0][0].data.some((n: number) => n > 0)).toBe(true);
  panel.rerender(view(true));
  expect(put).toHaveBeenCalledTimes(2);
  panel.rerender(view(true, drawnSurface(map, [feature], true)!));
  expect(screen.getByText("[null,null,null,null]")).toBeInTheDocument();
  expect(screen.queryByRole("img")).toBeNull();
  client.setQueryData(["elevation", file], { ...model, sourceImagePath: "old" });
  panel.rerender(view(true));
  expect(screen.queryByRole("img")).toBeNull();
  expect(reads.signedUrl).not.toHaveBeenCalled();
  expect(reads.estimate).not.toHaveBeenCalled();
});

it("clips an accepted plan to visible drawings and responds to a saved height replacement", async () => {
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(null);
  const client = new QueryClient();
  const elevation = cleanModel({ lowlandM: 80 });
  client.setQueryData(["elevation", file], null);
  client.setQueryData(["hydrology", waterFile], null);
  client.setQueryData(["world-plan", worldPlanPath(map.project_id, map.id)], {
    elevation,
    sourceImagePath: image,
    landmasses: ring,
    lakes,
    rivers: [],
  });
  const surface: DrawnSurface = {
    landmasses: [
      [
        [0.15, 0.15],
        [0.85, 0.15],
        [0.15, 0.85],
      ],
    ],
    estimatePath: null,
  };
  function Guide() {
    const state = useElevation({
      map: rendered,
      drawing: surface,
      url: image,
      active: false,
      placementRelief: true,
      spanKm: 40000,
      canEdit: true,
    });
    return (
      <output>
        {state.placementHeight([0.25, 0.25]) ?? "hidden"} /{" "}
        {state.placementHeight([0.75, 0.75]) ?? "hidden"}
      </output>
    );
  }
  render(
    <QueryClientProvider client={client}>
      <Guide />
    </QueryClientProvider>,
  );
  expect(await screen.findByText("80 / hidden")).toBeInTheDocument();
  client.setQueryData(["elevation", file], {
    ...elevation,
    lowlandM: 1200,
    sourceImagePath: image,
  });
  expect(await screen.findByText("1200 / hidden")).toBeInTheDocument();
});

it("masks new lakes on imported artwork without modifying the cached source mask", () => {
  const client = new QueryClient();
  const path = "p/maps/m/imported-v2.png";
  const source = new Uint8Array(384 * 192).fill(1);
  source[0] = 0;
  client.setQueryData(["landgrid", "p", "m", path, 384, 192], source);
  client.setQueryData(["elevation", file], cleanModel({ sourceImagePath: path, lowlandM: 120 }));
  client.setQueryData(["world-plan", worldPlanPath(map.project_id, map.id)], null);
  client.setQueryData(["hydrology", waterFile], {
    version: 1,
    sourceImagePath: path,
    lakes,
    rivers: [],
  });
  const { result } = renderHook(
    () =>
      useElevation({
        map: { ...map, image_path: path },
        url: "signed",
        active: false,
        placementRelief: true,
        spanKm: 1000,
        canEdit: false,
      }),
    {
      wrapper: ({ children }) => (
        <QueryClientProvider client={client}>{children}</QueryClientProvider>
      ),
    },
  );
  expect(result.current.placementHeight([0, 0])).toBeNull();
  expect(result.current.placementHeight([0.5, 0.5])).toBeNull();
  expect(result.current.placementHeight([1, 1])).toBe(120);
  expect(source[96 * 384 + 192]).toBe(1);
});
