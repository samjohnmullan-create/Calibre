import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NewEntryDialog } from "@/components/ek/NewEntryDialog";
import { SPECIES_BODY_PLAN } from "@/lib/ek/species-questionnaire";

const mocks = vi.hoisted(() => ({
  create: vi.fn(), relationship: vi.fn(), navigate: vi.fn(), invalidate: vi.fn(),
  lore: {
    data: [] as Array<{ id: string; name: string; type: string; realm_id: string | null }>,
    isLoading: false, isError: false, refetch: vi.fn(),
  },
  links: {
    data: [] as Array<{ source_id: string; target_id: string; rel_type: string }>,
    isLoading: false, isError: false, refetch: vi.fn(),
  },
}));

vi.mock("@/lib/ek/api", () => ({
  createEntry: mocks.create, createRelationship: mocks.relationship,
  useInvalidateLore: () => mocks.invalidate,
  useLoreIndex: () => mocks.lore, useRelationships: () => mocks.links,
}));
vi.mock("@tanstack/react-router", () => ({ useNavigate: () => mocks.navigate }));
vi.mock("sonner", () => ({ toast: { error: vi.fn() } }));
vi.mock("@/components/ek/TypeSelect", () => ({
  TypeSelect: ({ value, onChange }: { value: string; onChange: (value: string) => void }) =>
    <select aria-label="Entry type" value={value} onChange={event => onChange(event.target.value)}>
      <option value="character">Character</option><option value="region">Region</option><option value="species">Species</option>
    </select>,
}));
vi.mock("@/components/ek/CharacterDraftDialog", () => ({
  CharacterDraftDialog: ({ initialName, initialBrief, onClose }: { initialName: string; initialBrief: string; onClose: () => void }) =>
    <div role="dialog" aria-label="Character draft"><p>{initialName}</p><p>{initialBrief}</p><button onClick={onClose}>Back to entry</button></div>,
}));

beforeEach(() => {
  vi.clearAllMocks();
  mocks.create.mockResolvedValue({ id: "created", type: "character" });
  mocks.relationship.mockResolvedValue({ id: "link" });
  mocks.lore.data = [];
  mocks.lore.isError = false;
  mocks.links.data = [];
});
afterEach(cleanup);

function openDialog(defaultType = "character", speciesOnly = false) {
  const onOpenChange = vi.fn();
  const props = { projectId: "project", open: true, onOpenChange, defaultType, speciesOnly };
  return { ...render(<NewEntryDialog {...props} />), onOpenChange, props };
}

describe("starting a lore entry", () => {
  it("creates only once and keeps the dialog open while the save is in flight", async () => {
    let resolve: (value: { id: string; type: string }) => void = () => {};
    mocks.create.mockReturnValueOnce(new Promise(result => { resolve = result; }));
    const { onOpenChange } = openDialog();
    fireEvent.change(screen.getByLabelText("Name"), { target: { value: "  Alys  " } });
    const form = screen.getByRole("button", { name: "Create & open" }).closest("form")!;
    fireEvent.submit(form);
    fireEvent.submit(form);
    fireEvent.click(screen.getByRole("button", { name: "Close", exact: true }));
    expect(mocks.create).toHaveBeenCalledTimes(1);
    expect(onOpenChange).not.toHaveBeenCalled();
    expect(screen.getByLabelText("Name")).toBeDisabled();
    expect(screen.getByRole("button", { name: "Creating…" })).toBeDisabled();
    await act(async () => { resolve({ id: "created", type: "character" }); });
    expect(mocks.create).toHaveBeenCalledWith({ project_id: "project", name: "Alys", type: "character", summary: null, properties: [] });
    expect(onOpenChange).toHaveBeenCalledWith(false);
    expect(mocks.navigate).toHaveBeenCalledWith({ to: "/p/$projectId/lore/$entryId", params: { projectId: "project", entryId: "created" } });
  });

  it("keeps the selected parent's inherited world when creating a place", async () => {
    mocks.lore.data = [
      { id: "world", name: "Annwn", type: "world", realm_id: "realm-a" },
      { id: "continent", name: "Great Land", type: "continent", realm_id: null },
    ];
    mocks.links.data = [{ source_id: "continent", target_id: "world", rel_type: "located_within" }];
    mocks.create.mockResolvedValueOnce({ id: "created", type: "region" });
    openDialog("region");
    fireEvent.change(screen.getByLabelText("Name"), { target: { value: "Green Valley" } });
    fireEvent.click(screen.getByText("World & parent location · optional"));
    fireEvent.change(screen.getByLabelText("World / parent location"), { target: { value: "continent" } });
    fireEvent.click(screen.getByRole("button", { name: "Create & open" }));
    await waitFor(() => expect(mocks.relationship).toHaveBeenCalledWith({ project_id: "project", source_id: "created", target_id: "continent", rel_type: "located_within" }));
    expect(mocks.create).toHaveBeenCalledWith(expect.objectContaining({ type: "region", realm_id: "realm-a", properties: [] }));
  });

  it("preserves the form and rejects a parent that loses its world assignment", async () => {
    mocks.lore.data = [{ id: "world", name: "Annwn", type: "world", realm_id: "realm-a" }];
    const { props, rerender } = openDialog("region");
    fireEvent.change(screen.getByLabelText("Name"), { target: { value: "Green Valley" } });
    fireEvent.click(screen.getByText("World & parent location · optional"));
    fireEvent.change(screen.getByLabelText("World / parent location"), { target: { value: "world" } });
    mocks.lore.data = [{ id: "world", name: "Annwn", type: "world", realm_id: null }];
    rerender(<NewEntryDialog {...props} />);
    fireEvent.click(screen.getByRole("button", { name: "Create & open" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("selected parent has no resolved world");
    expect(mocks.create).not.toHaveBeenCalled();
    expect(screen.getByLabelText("Name")).toHaveValue("Green Valley");
  });

  it("carries a species body plan into the species workspace from the general dialog", async () => {
    mocks.create.mockResolvedValueOnce({ id: "created", type: "species" });
    openDialog("species");
    fireEvent.change(screen.getByLabelText("Name"), { target: { value: "Marsh Folk" } });
    fireEvent.click(screen.getByText("Body plan · optional"));
    const bodyPlan = SPECIES_BODY_PLAN.options![0];
    fireEvent.change(screen.getByRole("combobox", { name: /Body plan/ }), { target: { value: bodyPlan } });
    fireEvent.click(screen.getByRole("button", { name: "Create & open" }));
    await waitFor(() => expect(mocks.navigate).toHaveBeenCalledWith({ to: "/p/$projectId/species", params: { projectId: "project" }, search: { entry: "created" } }));
    expect(mocks.create).toHaveBeenCalledWith(expect.objectContaining({ type: "species", properties: [{ key: SPECIES_BODY_PLAN.key, value: bodyPlan }] }));
  });

  it("returns from the optional Spark path without losing the user's starting text", () => {
    openDialog();
    fireEvent.change(screen.getByLabelText("Name"), { target: { value: "Alys" } });
    fireEvent.change(screen.getByLabelText(/First thought/), { target: { value: "A ferryman who knows the old roads." } });
    fireEvent.click(screen.getByText("Start with Spark · optional"));
    fireEvent.click(screen.getByRole("button", { name: "Draft a character with Spark" }));
    expect(screen.getByRole("dialog", { name: "Character draft" })).toHaveTextContent("A ferryman who knows the old roads.");
    fireEvent.click(screen.getByRole("button", { name: "Back to entry" }));
    expect(screen.getByLabelText("Name")).toHaveValue("Alys");
    expect(screen.getByLabelText(/First thought/)).toHaveValue("A ferryman who knows the old roads.");
    expect(mocks.create).not.toHaveBeenCalled();
  });
});
