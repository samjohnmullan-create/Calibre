import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { OceanRepair } from "@/components/ek/atlas/OceanRepair";
import type { MapRow } from "@/lib/ek/api";

const db = vi.hoisted(() => ({ preview: vi.fn(), save: vi.fn(), rows: vi.fn() }));
vi.mock("@/lib/ek/atlas-detail-ocean", () => ({ previewRestoredOcean: db.preview }));
vi.mock("@/lib/ek/atlas-visual-storage", () => ({ saveVisualArtwork: db.save }));
vi.mock("@/lib/ek/api", () => ({
  qk: { maps: (id: string) => ["maps", id] },
  useSignedUrl: (path: string) => ({ data: path }),
}));
vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    storage:{from:()=>({list:async()=>({data:[],error:null})})},
    from: () => {
      const q = { select: () => q, eq: () => q, in: db.rows };
      return q;
    },
  },
}));

const parent = {
  id: "parent",
  project_id: "project",
  name: "World",
  image_path: "world.webp",
  width: 3840,
  height: 1920,
  updated_at: "one",
} as MapRow;
const revisionId = "1f4b7dbe-6c36-4de5-9472-4671922cb10a";
const revision = {
  id: revisionId,
  kind: "lore",
  width: 1024,
  height: 1536,
  path: "project/maps/detail/visual-" + revisionId + ".png",
  createdAt: "2026-10-03T00:00:00Z",
  children: ["42da7188-adf1-4f9c-81db-96cfc79e0ad6"],
  sites: [{ key: revisionId, entryId: revisionId, point: [0.48, 0.53], digest: "site" }],
};
const child = {
  ...parent,
  id: "detail",
  name: "Continent",
  generated: true,
  image_path: "child.webp",
  width: 1024,
  height: 1536,
  parent_map_id: parent.id,
  calibration_status: "approximate",
  transform: [0.2, 0, 0.4, 0, 0.6, 0.2],
  visual_artwork: { version: 1, basis: "child.webp", active: revisionId, revisions: [revision] },
} as MapRow;
const candidate = "data:image/png;base64,preview";
const button = (name: string) => screen.getByRole("button", { name });
function open() {
  const client = new QueryClient();
  const invalidated = vi.spyOn(client, "invalidateQueries");
  db.preview.mockResolvedValue(candidate);
  db.rows.mockResolvedValue({ data: [parent, child] });
  const view = (map = child, source = parent, disabled = false) => (
    <QueryClientProvider client={client}>
      <OceanRepair map={map} maps={[source, map]} disabled={disabled} />
    </QueryClientProvider>
  );
  const { rerender } = render(view());
  return { invalidated, update: (...args: Parameters<typeof view>) => rerender(view(...args)) };
}
async function preview() {
  fireEvent.click(button("Preview restored water"));
  const image = await screen.findByAltText("Restored water preview");
  expect(button("Approve restored water")).toBeDisabled();
  fireEvent.load(image);
}
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

it("compares the active revision, saves only on approval and keeps incorporated sites and maps", async () => {
  const { invalidated } = open();
  await preview();
  expect(db.preview).toHaveBeenCalledWith(child, parent, [parent, child]);
  fireEvent.click(button("Show current map"));
  expect(screen.getByAltText("Current map")).toHaveAttribute("src", revision.path);
  expect(button("Approve restored water")).toBeDisabled();
  fireEvent.click(button("Show preview"));
  expect(db.save).not.toHaveBeenCalled();
  fireEvent.click(button("Approve restored water"));
  await waitFor(() =>
    expect(db.save).toHaveBeenCalledWith(
      child,
      [],
      candidate,
      "terrain",
      revision.children,
      revision.sites,
    ),
  );
  expect(invalidated).toHaveBeenCalledWith({ queryKey: ["maps", "project"] });
});

it("lets readers discard a preview and reports missing coastlines without changing artwork", async () => {
  open();
  await preview();
  fireEvent.click(button("Cancel"));
  db.preview.mockRejectedValueOnce(Error("No registered coastline."));
  fireEvent.click(button("Preview restored water"));
  expect(await screen.findByRole("alert")).toHaveTextContent("No registered coastline.");
  expect(db.save).not.toHaveBeenCalled();
});

it("rejects a changed parent or a recalibrated map even before a client refresh", async () => {
  const { update } = open();
  for (const data of [
    [{ ...parent, updated_at: "two" }, child],
    [parent, { ...child, transform: [0.2, 0, 0.45, 0, 0.6, 0.2] }],
  ]) {
    await preview();
    db.rows.mockResolvedValueOnce({ data });
    fireEvent.click(button("Approve restored water"));
    expect(await screen.findByRole("alert")).toHaveTextContent("Preview the repair again.");
  }
  await preview();
  update(child, { ...parent, image_path: "different.webp" });
  expect(screen.queryByAltText("Restored water preview")).toBeNull();
  expect(db.save).not.toHaveBeenCalled();
});

it("only offers repair on generated maps with a compatible parent and valid placement", () => {
  const { update } = open();
  update(child, parent, true);
  expect(button("Preview restored water")).toBeDisabled();
  for (const map of [
    { ...child, generated: false },
    { ...child, parent_map_id: null },
    { ...child, transform: [1, 0, 0.5, 0, 1, 0] },
    { ...child, transform: null },
    { ...child, project_id: "other" },
  ]) {
    update(map);
    expect(screen.queryByRole("region", { name: "Restore water" })).toBeNull();
  }
});

it("offers a separate free satellite shoreline preview and requires approval",async()=>{
  const {update}=open(),satellite={...child,style_ref:"builtin:satellite"};
  update(satellite);
  db.rows.mockResolvedValue({data:[parent,satellite]});
  fireEvent.click(button("Blend coastline · free"));
  const img=await screen.findByAltText("Blended coastline preview");
  expect(db.preview).toHaveBeenCalledWith(satellite,parent,[parent,satellite],true);
  expect(db.save).not.toHaveBeenCalled();
  expect(button("Approve blended coastline")).toBeDisabled();
  fireEvent.load(img);
  fireEvent.click(button("Approve blended coastline"));
  await waitFor(()=>expect(db.save).toHaveBeenCalledTimes(1));
});
