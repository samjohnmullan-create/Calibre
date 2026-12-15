import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, it, expect, vi } from "vitest";
import type { ButtonHTMLAttributes } from "react";
import { DrawWorld } from "@/components/ek/atlas/DrawWorld";
import type { Feature, MapRow, Layer } from "@/lib/ek/api";
import { readDrawing } from "@/lib/ek/atlas-drawing-store";
import { landDigest } from "@/lib/ek/atlas-drawing";

const db = vi.hoisted(() => ({
  features: [] as Feature[],
  layers: [
    { id: "l", project_id: "p", category: "landmass", visible: true, locked: false },
  ] as Layer[],
  map: {
    id: "m",
    project_id: "p",
    name: "Paper",
    image_path: "p/maps/m/blank-v1.webp",
    scale: "world",
    updated_at: "start",
  } as MapRow,
  updated: "start",
  render: vi.fn(),
  apply: vi.fn(),
  insert: vi.fn(),
}));
vi.mock("@/components/ek/SparkButton", () => ({
  SparkButton: ({ children, onClick, disabled }: ButtonHTMLAttributes<HTMLButtonElement>) => (
    <button onClick={onClick} disabled={disabled}>
      {children}
    </button>
  ),
}));
vi.mock("@/lib/ek/ai/atlas-draw-render", () => ({ renderDrawLand: db.render }));
vi.mock("@/lib/ek/atlas-visual-storage", () => ({ saveVisualArtwork: db.apply }));
vi.mock("@/lib/ek/api", () => ({
  qk: { maps: () => ["maps"], features: () => ["features"] },
  featuresQuery: () => ({
    queryKey: ["features"],
    queryFn: async () => structuredClone(db.features),
  }),
  layersQuery: () => ({ queryKey: ["layers"], queryFn: async () => db.layers }),
  loreIndexQuery: () => ({ queryKey: ["lore"], queryFn: async () => [] }),
}));
vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    from: (table: string) => {
      if (table === "maps")
        return {
          select() {
            return this;
          },
          eq() {
            return this;
          },
          single: async () => ({ data: { image_path: db.map.image_path, updated_at: db.updated } }),
        };
      if (table !== "map_features") throw Error("Unexpected table");
      return { insert: db.insert };
    },
  },
}));
beforeEach(() => {
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      disconnect() {}
    },
  );
  vi.spyOn(Element.prototype, "clientWidth", "get").mockReturnValue(1012);
  vi.spyOn(Element.prototype, "clientHeight", "get").mockReturnValue(512);
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(null);
  db.features = [];
  db.updated = "start";
  db.render.mockResolvedValue("data:image/png;base64,AA==");
  db.apply.mockResolvedValue(undefined);
  db.insert.mockImplementation((rows: Feature[]) => ({
    select: async () => {
      db.features = rows.map((row) => ({ ...row, updated_at: "saved" }));
      return { data: db.features.map(({ id }) => ({ id })) };
    },
  }));
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

function setup() {
  const close = vi.fn(),
    borders = vi.fn();
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const ui = render(
    <QueryClientProvider client={client}>
      <DrawWorld
        map={db.map}
        layers={db.layers}
        features={[]}
        lore={[]}
        selectedId={null}
        imageUrl="paper"
        onClose={close}
        onBorders={borders}
      />
    </QueryClientProvider>,
  );
  const canvas = ui.getByRole("application");
  canvas.setPointerCapture = vi.fn();
  const send = (name: string, x: number, y: number) =>
    fireEvent(
      canvas,
      Object.assign(
        new MouseEvent("pointer" + name, { bubbles: true, clientX: x + 6, clientY: y + 6 }),
        { pointerId: 1, pointerType: "touch" },
      ),
    );
  send("down", 100, 100);
  send("move", 500, 100);
  send("move", 500, 400);
  send("move", 100, 400);
  send("up", 100, 100);
  fireEvent.change(ui.getByLabelText("Continent name"), { target: { value: "Aster" } });
  const click = (name: string) => fireEvent.click(ui.getByRole("button", { name }));
  return { ...ui, click, close, borders };
}
it("persists the canvas ID and hands the same outline to Borders", async () => {
  const ui = setup();
  ui.click("Divide land");
  await waitFor(() => expect(ui.borders).toHaveBeenCalled());
  const land = readDrawing(db.features[0])!;
  expect(land.name).toBe("Aster");
  expect(land.ring).toHaveLength(4);
  expect(ui.borders).toHaveBeenCalledWith(land.id);
  expect(db.render).not.toHaveBeenCalled();
});
it("saves freehand land once and waits for approval before applying a terrain revision", async () => {
  const ui = setup();
  ui.click("Render terrain");
  await ui.findByAltText("Proposed terrain for Aster");
  const land = readDrawing(db.features[0])!;
  expect(db.render).toHaveBeenCalledWith(
    db.map,
    expect.objectContaining({ id: land.id }),
    "paper",
    [],
  );
  expect(db.apply).not.toHaveBeenCalled();
  ui.click("Apply terrain");
  await waitFor(() => expect(ui.close).toHaveBeenCalledOnce());
  expect(db.insert).toHaveBeenCalledOnce();
  expect(db.apply).toHaveBeenCalledWith(
    db.map,
    [],
    "data:image/png;base64,AA==",
    "terrain",
    [],
    [],
    { [land.id]: landDigest(land) },
  );
});
it("rejects changed artwork before saving or rendering", async () => {
  const ui = setup();
  db.updated = "stale";
  ui.click("Render terrain");
  expect(await ui.findByRole("alert")).toHaveTextContent("Map changed");
  expect(db.insert).not.toHaveBeenCalled();
  expect(db.render).not.toHaveBeenCalled();
});
it("rejects changed outlines at approval and keeps the preview open", async () => {
  const ui = setup();
  ui.click("Render terrain");
  await ui.findByAltText("Proposed terrain for Aster");
  db.features[0].updated_at = "newer";
  ui.click("Apply terrain");
  expect(await ui.findByRole("alert")).toHaveTextContent("Outlines changed");
  expect(db.apply).not.toHaveBeenCalled();
  expect(ui.close).not.toHaveBeenCalled();
  ui.click("Discard preview");
  expect(ui.getByLabelText("Continent name")).toHaveValue("Aster");
});
