import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { PinMapDetails } from "@/components/ek/atlas/PinMapDetails";
import { qk, type LoreEntry, type Property } from "@/lib/ek/api";

const db = vi.hoisted(() => ({
  from: vi.fn(),
  update: vi.fn(),
  eq: vi.fn(),
  select: vi.fn(),
  maybeSingle: vi.fn(),
  rpc: vi.fn(),
}));
vi.mock("@/integrations/supabase/client", () => ({ supabase: db }));

const town = {
  id: "town",
  project_id: "world",
  updated_at: "2026-12-10T00:00:00Z",
  name: "Tidefall",
  type: "settlement",
  is_secret: false,
  properties: [
    { key: "Population", value: "2800" },
    { key: "Architectural style", value: "Red brick" },
    { key: "Market day", value: "Friday" },
    { key: "_canon_status", value: "canon" },
  ],
} as unknown as LoreEntry;
const other = { ...town, id: "other", name: "Alder" };
const revision = "2026-12-11T00:00:00Z";

function mount(entry = town, editable = true) {
  vi.stubGlobal("fetch", vi.fn());
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const full = { ...entry, body_text: "A much longer history." };
  client.setQueryData(qk.entry(entry.id), full);
  client.setQueryData(qk.lore(entry.project_id), [other, entry]);
  for (const method of [db.from, db.update, db.eq, db.select]) method.mockReturnValue(db);
  db.maybeSingle.mockImplementation(async () => ({
    data: { ...full, ...db.update.mock.calls.at(-1)?.[0], updated_at: revision },
    error: null,
  }));
  const view = render(
    <QueryClientProvider client={client}>
      <PinMapDetails
        entry={entry}
        editable={editable}
        scale="continent"
        spanKm={4000}
        pixels={2048}
      />
    </QueryClientProvider>,
  );
  return { client, full, view };
}

async function edit() {
  fireEvent.click(screen.getByRole("button", { name: "Edit map details" }));
  return within(await screen.findByRole("dialog"));
}

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.resetAllMocks();
});

it("updates only the matching lore revision and keeps the full entry and index in sync", async () => {
  const { client } = mount();
  const panel = await edit();
  const population = panel.getByLabelText("Population");
  const architecture = panel.getByLabelText("Architectural style");
  expect(population).toHaveDisplayValue("2800");
  expect(architecture).toHaveDisplayValue("Red brick");
  fireEvent.change(population, { target: { value: "4200" } });
  fireEvent.change(architecture, { target: { value: "Timber frames" } });
  fireEvent.change(panel.getByLabelText("Settlement width (km)"), { target: { value: "2.5" } });
  expect(db.update).not.toHaveBeenCalled();
  fireEvent.click(panel.getByRole("button", { name: "Save to lore" }));
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  expect(db.from.mock.calls).toEqual([["lore_entries"]]);
  expect(db.eq).toHaveBeenCalledWith("id", town.id);
  expect(db.eq).toHaveBeenCalledWith("project_id", town.project_id);
  expect(db.eq).toHaveBeenCalledWith("updated_at", town.updated_at);
  expect(db.update).toHaveBeenCalledOnce();
  const { properties } = db.update.mock.calls[0][0] as { properties: Property[] };
  expect(properties).toEqual(
    expect.arrayContaining([
      { key: "Population", value: "4200" },
      { key: "Architectural style", value: "Timber frames" },
      { key: "Settlement width (km)", value: "2.5" },
      { key: "Market day", value: "Friday" },
      { key: "_canon_status", value: "canon" },
    ]),
  );
  expect(properties).toHaveLength(5);
  expect(db.update.mock.calls[0][0]).not.toHaveProperty("body_text");
  const changed = { id: town.id, updated_at: revision, properties };
  expect(client.getQueryData(qk.entry(town.id))).toMatchObject({
    ...changed,
    body_text: "A much longer history.",
  });
  expect(client.getQueryData(qk.lore(town.project_id))).toMatchObject([other, changed]);
  expect(db.rpc).not.toHaveBeenCalled();
  expect(fetch).not.toHaveBeenCalled();
});

it("keeps the draft and the cached version separate when the stored entry changed", async () => {
  const { client, full } = mount();
  db.maybeSingle.mockResolvedValueOnce({ data: null, error: null });
  const panel = await edit();
  fireEvent.change(panel.getByLabelText("Population"), { target: { value: "7000" } });
  fireEvent.click(panel.getByRole("button", { name: "Save to lore" }));
  expect(await panel.findByRole("alert")).toHaveTextContent(/changed|refresh|reload|reopen/i);
  expect(panel.getByLabelText("Population")).toHaveDisplayValue("7000");
  expect(client.getQueryData(qk.entry(town.id))).toEqual(full);
  expect(client.getQueryData(qk.lore(town.project_id))).toEqual([other, town]);
  expect(db.update).toHaveBeenCalledOnce();
});

it("shows recorded facts to a reader without offering a write", () => {
  const { view } = mount(town, false);
  expect(view.container).toHaveTextContent(/2,?800/);
  expect(view.container).toHaveTextContent("Red brick");
  expect(screen.queryByRole("button", { name: "Edit map details" })).toBeNull();
  expect(db.from).not.toHaveBeenCalled();
});

it("offers site details for a landmark without applying settlement inputs", async () => {
  mount({
    ...town,
    id: "bridge",
    type: "landmark",
    properties: [
      { key: "Site type", value: "Bridge" },
      { key: "Condition", value: "Ruined" },
    ],
  });
  const panel = await edit();
  expect(panel.getByLabelText("Site type")).toHaveDisplayValue("Bridge");
  expect(panel.getByLabelText("Condition")).toHaveDisplayValue("Ruined");
  expect(panel.queryByLabelText("Population")).toBeNull();
  expect(panel.queryByLabelText("Settlement width (km)")).toBeNull();
  expect(db.from).not.toHaveBeenCalled();
});

it.each([
  { ...town, is_secret: true },
  {
    ...town,
    properties: [
      { key: "Architectural style", value: "Red brick" },
      { key: "_canon_status", value: "draft" },
    ],
  },
])("keeps restricted facts out of the map detail panel even in edit mode", (entry) => {
  const { view } = mount(entry);
  expect(view.container).toHaveTextContent(/excluded from map generation/);
  expect(view.container).not.toHaveTextContent("Red brick");
  expect(screen.queryByRole("button", { name: "Edit map details" })).toBeNull();
  expect(db.from).not.toHaveBeenCalled();
});

it("previews the actual scale as the width changes and blocks invalid widths before a write", async () => {
  mount();
  const panel = await edit();
  expect(panel.getByText(/Pin only at this scale/)).toBeInTheDocument();
  const width = panel.getByLabelText("Settlement width (km)");
  fireEvent.change(width, { target: { value: "2.5" } });
  expect(panel.queryByText(/Pin only at this scale/)).toBeNull();
  expect(panel.getByText(/2\.5 km across from recorded width/)).toBeInTheDocument();
  fireEvent.change(width, { target: { value: "0" } });
  fireEvent.click(panel.getByRole("button", { name: "Save to lore" }));
  expect(await panel.findByRole("alert")).toHaveTextContent(/positive settlement width/);
  expect(db.update).not.toHaveBeenCalled();
});
