import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { ButtonHTMLAttributes } from "react";
import { useElevation } from "@/components/ek/atlas/Elevation";
import type { Feature, MapRow } from "@/lib/ek/api";
import { drawnSurface, type DrawnSurface } from "@/lib/ek/atlas-drawn-surface";
import { landDigest } from "@/lib/ek/atlas-drawing";
import { readDrawing } from "@/lib/ek/atlas-drawing-store";
import { currentPhysicalGeography, geographyLandMask } from "@/lib/ek/world-geography";
import { heightfield, cleanModel } from "@/lib/ek/elevation";
import type { Pt } from "@/lib/ek/geometry";
import { makeWorldPlan } from "@/lib/ek/world-plan";

const reads = vi.hoisted(() => ({
  signedUrl: vi.fn(async (path: string) => "signed/" + path),
  estimate: vi.fn(async () => ({ ok: false, error: "test" })),
  loadWater: vi.fn(),
}));
vi.mock("@/integrations/supabase/client", () => ({ supabase: {} }));
vi.mock("@/lib/ek/api", () => ({ signedUrl: reads.signedUrl, qk: {} }));
vi.mock("@/lib/ek/map-files", () => ({
  loadElevation: async () => null,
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
  vi.clearAllMocks();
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
  const state = useElevation({
    map: rendered,
    drawing,
    url: image,
    active: true,
    spanKm: 40000,
    canEdit: true,
  });
  return (
    <>
      {state.panel}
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
