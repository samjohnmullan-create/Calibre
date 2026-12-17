import type { ReactNode } from "react";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, expect, it, vi } from "vitest";
import { CommitLore } from "@/components/ek/atlas/CommitLore";
import type { Feature, LoreEntry, MapRow } from "@/lib/ek/api";

const db = vi.hoisted(() => ({
  maps: [] as MapRow[],
  lore: [] as LoreEntry[],
  pins: [] as Feature[],
  render: vi.fn(),
  save: vi.fn(),
}));
vi.mock("@/lib/ek/api", () => ({
  qk: { maps: () => ["maps"], features: () => ["features"] },
  mapsQuery: () => ({ queryKey: ["maps"], queryFn: async () => db.maps }),
  layersQuery: () => ({ queryKey: ["layers"], queryFn: async () => [] }),
  loreIndexQuery: () => ({ queryKey: ["lore"], queryFn: async () => db.lore }),
}));
vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    storage:{from:()=>({list:async()=>({data:[],error:null})})},
    from: () => {
      const q = {
        select: () => q,
        eq: () => q,
        is: () => q,
        not: () => q,
        order: () => q,
        range: async () => ({ data: db.pins }),
      };
      return q;
    },
  },
}));
vi.mock("@/components/ek/SparkButton", () => ({
  SparkButton: ({
    actions,
    children,
    disabled,
    onClick,
  }: {
    actions: string[];
    children: ReactNode;
    disabled: boolean;
    onClick: () => void;
  }) => (
    <button onClick={onClick} disabled={disabled} data-actions={actions.join(",")}>
      {children}
    </button>
  ),
}));
vi.mock("@/lib/ek/atlas-visual-storage", () => ({
  saveVisualArtwork: db.save,
  acknowledgeArtworkSites: vi.fn(),
}));
vi.mock("@/lib/ek/ai/atlas-commit-render", () => ({ renderLoreCommit: db.render }));
const base = {
  id: "parent",
  name: "Woodlands",
  scale: "region",
  image_path: "map.webp",
  width: 2048,
  height: 1024,
  project_id: "project",
} as MapRow;
const child = {
  ...base,
  id: "town",
  name: "Market",
  scale: "district",
  parent_map_id: base.id,
  calibration_status: "calibrated",
  transform: [0.5, 0, 0.25, 0, 0.5, 0.25],
} as MapRow;
const village = {
  id: "village",
  name: "Seaside",
  type: "settlement",
  is_secret: false,
  project_id: "project",
  properties: [{ key: "Population", value: "1,200" }],
} as unknown as LoreEntry;
const pin = {
  id: "pin",
  lore_entry_id: village.id,
  map_id: base.id,
  kind: "marker",
  project_id: "project",
  is_secret: false,
  geometry: [[0.5, 0.5]],
} as Feature;
function open(entry = village, maps = [base, child]) {
  db.lore = [entry];
  db.maps = maps;
  db.pins = [pin];
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  db.render.mockResolvedValue({ original: "original.webp", updated: "new.webp" });
  render(
    <QueryClientProvider client={client}>
      <CommitLore
        open
        onOpenChange={() => {}}
        disabled={false}
        map={db.maps[0]}
        maps={db.maps}
        lore={db.lore}
        features={[pin]}
        layers={[]}
      />
    </QueryClientProvider>,
  );
  return client;
}
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

it("selects the current map after loading, prices per map, and retains a deselection on refresh", async () => {
  const client = open();
  const generate = await screen.findByRole("button", { name: /Generate 1 preview/ });
  expect(generate).toHaveAttribute("data-actions", "map");
  fireEvent.click(screen.getByRole("button", { name: "All affected maps" }));
  expect(generate).toHaveAttribute("data-actions", "map,map");
  fireEvent.click(screen.getByRole("checkbox", { name: /Woodlands/ }));
  await client.invalidateQueries({ queryKey: ["atlas-art-pins"] });
  await waitFor(() => expect(generate).toBeEnabled());
  expect(screen.getByRole("checkbox", { name: /Woodlands/ })).not.toBeChecked();
  expect(generate).toHaveAttribute("data-actions", "map");
  expect(db.render).not.toHaveBeenCalled();
});

it("compares a fitted map and zooms to a selected edit before applying", async () => {
  open();
  const generate = await screen.findByRole("button", { name: /Generate 1 preview/ });
  await waitFor(() => expect(generate).toBeEnabled());
  fireEvent.click(generate);
  const updated = await screen.findByAltText("Proposed artwork");
  expect(updated).toHaveStyle({ width: "100%" });
  fireEvent.change(screen.getByRole("combobox"), { target: { value: "0" } });
  expect(updated).toHaveStyle({ width: "400%" });
  const compare = screen.getByRole("slider");
  fireEvent.click(screen.getByRole("button", { name: "Before" }));
  expect(compare).toHaveValue("100");
  fireEvent.click(screen.getByRole("button", { name: "After" }));
  expect(compare).toHaveValue("0");
  expect(db.save).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("button", { name: "Apply artwork" }));
  await waitFor(() => expect(db.save).toHaveBeenCalledOnce());
});

it("stops a stale selection before a paid request", async () => {
  open();
  const generate = await screen.findByRole("button", { name: /Generate 1 preview/ });
  await waitFor(() => expect(generate).toBeEnabled());
  db.pins = [];
  fireEvent.click(generate);
  expect(await screen.findByRole("alert")).toHaveTextContent("positions changed");
  expect(db.render).not.toHaveBeenCalled();
});

it("keeps a settlement with no size as a pin without offering a paid preview", async () => {
  open({ ...village, properties: [] });
  expect(await screen.findByText("No artwork changes pending")).toBeInTheDocument();
  fireEvent.click(screen.getByText("Settlements kept as pins"));
  expect(screen.getAllByText(/Add a width/)).toHaveLength(2);
  expect(screen.queryByRole("button", { name: /Generate/ })).toBeNull();
  expect(db.render).not.toHaveBeenCalled();
});

it("prices only the eligible child and uses its inherited span only for the render", async () => {
  const parent = { ...base, span_km: 40000 };
  const detail = {
    ...child,
    coverage: [
      [0.25, 0.25],
      [0.75, 0.25],
      [0.75, 0.75],
      [0.25, 0.75],
    ],
  };
  open({ ...village, properties: [{ key: "Settlement width (km)", value: "12" }] }, [
    parent,
    detail,
  ]);
  fireEvent.click(await screen.findByRole("button", { name: "All affected maps" }));
  const generate = await screen.findByRole("button", { name: /Generate 1 preview/ });
  expect(generate).toHaveAttribute("data-actions", "map");
  await waitFor(() => expect(generate).toBeEnabled());
  fireEvent.click(generate);
  await screen.findByAltText("Proposed artwork");
  expect(db.render).toHaveBeenCalledOnce();
  expect(db.render.mock.calls[0][0]).toMatchObject({ id: detail.id, span_km: 20000 });
  fireEvent.click(screen.getByRole("button", { name: "Apply artwork" }));
  await waitFor(() => expect(db.save).toHaveBeenCalledOnce());
  expect(db.save.mock.calls[0][0].span_km).toBeUndefined();
});
