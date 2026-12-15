import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { useHydrology } from "@/components/ek/atlas/HydrologyEditor";
import { cleanModel } from "@/lib/ek/elevation";
import { hydrologyPath } from "@/lib/ek/hydrology";
import type { MapRow } from "@/lib/ek/api";

const db = vi.hoisted(() => ({
  read: vi.fn(async () => null),
  upload: vi.fn(async () => ({ error: null })),
  check: vi.fn(async () => ({ data: { image_path: "p/maps/map/v1.webp" }, error: null })),
}));
vi.mock("@/lib/ek/map-files", () => ({ loadWater: db.read }));
vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    storage: { from: () => ({ upload: db.upload }) },
    from: () => {
      const q = { select: () => q, eq: () => q, single: db.check };
      return q;
    },
  },
}));
const map = {
  id: "map",
  project_id: "p",
  width: 1000,
  height: 500,
  scale: "region",
  image_path: "p/maps/map/v1.webp",
} as MapRow;
const mask = Uint8Array.from({ length: 50 }, (_, i) => Number(i % 10 < 9));
const terrain = cleanModel({
  lowlandM: 80,
  plateaus: [
    {
      pts: [
        [0, 0],
        [0.55, 0],
        [0.55, 1],
        [0, 1],
      ],
      m: 480,
    },
  ],
});
type Options = { canEdit?: boolean; hasTerrain?: boolean; spanKm?: number };
function Controls({ canEdit = true, hasTerrain = true, spanKm = 1 }: Options) {
  const water = useHydrology({
    map,
    active: true,
    interactive: true,
    canEdit,
    terrainBusy: false,
    spanKm,
    elevation: hasTerrain ? terrain : null,
    plan: null,
    mask,
    gw: 10,
    gh: 5,
  });
  return (
    <>
      {water.panel}
      {water.overlay}
      <p>{water.hint}</p>
      <button onClick={() => water.tap([0.25, 0.5])}>Choose slope</button>
      <button onClick={() => water.tap([0.95, 0.5])}>Choose sea</button>
    </>
  );
}
async function mount(opts: Options = {}) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={qc}>
      <Controls {...opts} />
    </QueryClientProvider>,
  );
  await screen.findByText(/No saved water features/);
  if (opts.canEdit !== false) fireEvent.click(screen.getByRole("button", { name: /Edit rivers/ }));
  return qc;
}
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});
it("reviews a downhill draft including falls, undoes it, and writes only approved water", async () => {
  const qc = await mount();
  fireEvent.click(screen.getByRole("button", { name: "Follow downhill" }));
  expect(screen.getByText(/Tap a source on land/)).toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Save water data" })).toBeDisabled();
  fireEvent.click(screen.getByRole("button", { name: "Choose sea" }));
  expect(screen.getByRole("alert")).toHaveTextContent(/land above/);
  fireEvent.click(screen.getByRole("button", { name: "Choose slope" }));
  expect(screen.getByText(/river reached a water body/)).toBeInTheDocument();
  expect(screen.getByText(/Possible waterfall · 1 steep/)).toBeInTheDocument();
  expect(screen.getByText(/1 rivers .*Unsaved draft/)).toBeInTheDocument();
  expect(db.upload).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("button", { name: "Undo" }));
  expect(screen.getByText(/0 rivers .*Unsaved draft/)).toBeInTheDocument();
  expect(screen.queryByText(/river reached a water body/)).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "Redo" }));
  fireEvent.click(screen.getByRole("button", { name: "Save water data" }));
  await waitFor(() => expect(db.upload).toHaveBeenCalledOnce());
  const path = hydrologyPath("p", "map");
  expect(db.upload).toHaveBeenCalledWith(
    path,
    expect.any(Blob),
    expect.objectContaining({ upsert: true }),
  );
  expect(qc.getQueryData(["hydrology", path])).toMatchObject({
    rivers: [
      {
        pts: [
          [0.25, 0.5],
          [0.95, 0.5],
        ],
      },
    ],
    lakes: [],
  });
});
it("keeps manual rivers available while waiting for elevation", async () => {
  await mount({ hasTerrain: false });
  expect(screen.getByRole("button", { name: "Follow downhill" })).toBeDisabled();
  fireEvent.click(screen.getByRole("button", { name: "+ River" }));
  expect(screen.getByText(/Tap from the river/)).toBeInTheDocument();
});
it("keeps a chosen river width proportional to the map through reversal and saving", async () => {
  const qc = await mount();
  fireEvent.click(screen.getByRole("button", { name: "Follow downhill" }));
  fireEvent.click(screen.getByRole("button", { name: "Choose slope" }));
  const svg = screen.getByLabelText("Atlas rivers and lakes");
  expect(svg).toHaveAttribute("viewBox", "0 0 2000 1000");
  const channel = () => svg.querySelector("polyline:last-of-type");
  expect(channel()).toHaveAttribute("vector-effect", "non-scaling-stroke");
  fireEvent.change(screen.getByRole("slider", { name: "River size" }), {
    target: { value: "2.3" },
  });
  fireEvent.click(screen.getByRole("button", { name: "Reverse flow" }));
  expect(channel()).toHaveAttribute("stroke-width", "23");
  expect(channel()).not.toHaveAttribute("vector-effect");
  fireEvent.click(screen.getByRole("button", { name: "Reverse flow" }));
  fireEvent.click(screen.getByRole("button", { name: "Save water data" }));
  await waitFor(() => expect(db.upload).toHaveBeenCalledOnce());
  expect(qc.getQueryData(["hydrology", hydrologyPath("p", "map")])).toMatchObject({
    rivers: [{ width: 0.023 }],
  });
});
it("shows no spurious waterfall hints at continental scale and supports discard", async () => {
  await mount({ spanKm: 5000 });
  fireEvent.click(screen.getByRole("button", { name: "Follow downhill" }));
  fireEvent.click(screen.getByRole("button", { name: "Choose slope" }));
  expect(screen.queryByText(/Possible waterfall/)).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "Discard draft" }));
  expect(screen.getByText(/No saved water features/)).toBeInTheDocument();
  expect(db.upload).not.toHaveBeenCalled();
});
it("does not expose edit actions to a reader", async () => {
  await mount({ canEdit: false });
  expect(screen.queryByRole("button", { name: /Edit rivers/ })).toBeNull();
  expect(screen.queryByRole("button", { name: "Follow downhill" })).toBeNull();
});
