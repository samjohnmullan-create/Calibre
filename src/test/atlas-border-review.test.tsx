import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, it, expect, vi } from "vitest";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { Feature, Layer, MapRow } from "@/lib/ek/api";
import { BorderPlanner } from "@/components/ek/atlas/BorderPlanner";
const backend = vi.hoisted(() => ({ insert: vi.fn(), error: vi.fn() }));
vi.mock("@/integrations/supabase/client", () => ({
  supabase: { from: () => ({ insert: backend.insert }) },
}));
vi.mock("sonner", () => ({ toast: { error: backend.error, success: vi.fn() } }));
vi.mock("@/lib/ek/api", () => ({
  featuresQuery: () => ({ queryKey: ["features"] }),
  layersQuery: () => ({ queryKey: ["layers"] }),
  relationshipsQuery: () => ({ queryKey: ["rels"] }),
  loreIndexQuery: () => ({ queryKey: ["lore"] }),
}));
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});
function open(changed = false, country = false) {
  const map = {
    id: "map",
    project_id: "project",
    scale: "world",
    width: 1600,
    height: 900,
  } as MapRow;
  const layers = [
    { id: "coast", category: "landmass", visible: true },
    { id: "borders", category: "political", visible: true },
  ] as Layer[];
  const area = {
    id: "main",
    style: {},
    map_id: "map",
    geometry: [
      [0, 0],
      [1, 0],
      [1, 1],
      [0, 1],
    ],
    kind: "area",
    layer_id: country ? "borders" : "coast",
    valid_from: null,
    valid_to: null,
  } as Feature;
  const client = new QueryClient();
  vi.spyOn(client, "fetchQuery").mockImplementation(async (opts) => {
    if (opts.queryKey[0] === "features")
      return [{ ...area, updated_at: changed ? "new" : area.updated_at }];
    if (opts.queryKey[0] === "layers") return layers;
    return [];
  });
  backend.insert.mockImplementation((rows) => ({
    select: async () => ({ data: rows, error: null }),
  }));
  const onSaved = vi.fn();
  render(
    <QueryClientProvider client={client}>
      <BorderPlanner
        open
        onOpenChange={vi.fn()}
        map={map}
        features={[area]}
        visible={[area]}
        lore={[]}
        relationships={[]}
        layers={layers}
        selectedId={area.id}
        onSaved={onSaved}
      />
    </QueryClientProvider>,
  );
  return onSaved;
}
it("previews before a single batch save without changing the parent", async () => {
  const onSaved = open();
  fireEvent.change(screen.getByLabelText("Countries in total"), { target: { value: "2" } });
  fireEvent.change(screen.getByLabelText("Country 1 name"), { target: { value: "Coastland" } });
  expect(backend.insert).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("button", { name: "Save 2 new countries" }));
  await waitFor(() => expect(onSaved).toHaveBeenCalledOnce());
  expect(backend.insert).toHaveBeenCalledOnce();
  const rows = backend.insert.mock.calls[0][0];
  expect(rows).toHaveLength(2);
  expect(rows[0]).toMatchObject({
    label: "Coastland",
    layer_id: "borders",
    style: { atlas_border: "country", atlas_parent: "main" },
  });
});
it("blocks a stale state preview after its country changes", async () => {
  open(true, true);
  fireEvent.click(screen.getByRole("button", { name: "Save 3 new states" }));
  await waitFor(() => expect(backend.error).toHaveBeenCalledOnce());
  expect(backend.insert).not.toHaveBeenCalled();
});

it("divides an unlinked landmass straight into states and edits a line before saving", async () => {
  const saved = open();
  fireEvent.click(screen.getByRole("button", { name: "States" }));
  fireEvent.change(screen.getByLabelText("States in total"), { target: { value: "2" } });
  const line = screen.getByLabelText("Border 1");
  const svg = line.closest("svg")!;
  svg.setPointerCapture = vi.fn();
  Object.defineProperty(svg, "getScreenCTM", { value: () => ({ inverse: () => ({}) }) });
  vi.stubGlobal(
    "DOMPoint",
    class {
      constructor(
        public x: number,
        public y: number,
      ) {}
      matrixTransform() {
        return this;
      }
    },
  );
  function send(target: Element, event: string, x: number, y: number) {
    fireEvent(
      target,
      Object.assign(new MouseEvent("pointer" + event, { bubbles: true, clientX: x, clientY: y }), {
        pointerId: 1,
        isPrimary: true,
      }),
    );
  }
  const before = line.getAttribute("points");
  send(line, "down", 750, 300);
  send(svg, "move", 800, 300);
  send(svg, "up", 800, 300);
  expect(line.getAttribute("points")).not.toEqual(before);
  fireEvent.click(screen.getByRole("button", { name: "Reset borders" }));
  expect(line.getAttribute("points")).toEqual(before);
  fireEvent.click(screen.getByRole("button", { name: "Shape" }));
  const handle = screen.getByLabelText("Border point 6");
  send(handle, "down", 750, 300);
  send(svg, "move", 700, 300);
  send(svg, "up", 700, 300);
  expect(line.getAttribute("points")).not.toEqual(before);
  expect(backend.insert).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("button", { name: "Save 2 new states" }));
  await waitFor(() => expect(saved).toHaveBeenCalledOnce());
  expect(backend.insert.mock.calls[0][0][0].style.atlas_border).toBe("state");
  vi.unstubAllGlobals();
});
