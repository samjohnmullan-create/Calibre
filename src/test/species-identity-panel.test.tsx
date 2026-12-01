import { render, screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { SpeciesIdentityPanel } from "@/components/ek/SpeciesIdentityPanel";
import type { LoreEntry } from "@/lib/ek/api";
import { setSpeciesLink } from "@/lib/ek/visual-lore";

vi.mock("@/lib/ek/api", () => ({ createEntry: vi.fn() }));
vi.mock("@tanstack/react-router", () => ({ Link: ({ children }: { children: React.ReactNode }) => <a>{children}</a> }));

it("opens a character's identity panel with and without a linked species", () => {
  const species: LoreEntry = {
    id: "species-id", project_id: "world-id", name: "Elves", type: "species",
    properties: [], tags: [], mentions: [], is_favorite: false, is_secret: false,
    summary: null, body: null, body_text: null, cover_path: null, created_by: null,
    realm_id: null, search: null, start_year: null, end_year: null,
    created_at: "2026-12-01T00:00:00Z", updated_at: "2026-12-01T00:00:00Z",
  };
  const props = { projectId: species.project_id, entries: [species], onChange: vi.fn(), onCreated: vi.fn() };
  const { rerender } = render(<SpeciesIdentityPanel {...props} properties={[]} />);
  expect(screen.getByRole("combobox", { name: "Species from this world" })).toHaveValue("");

  rerender(<SpeciesIdentityPanel {...props} properties={setSpeciesLink([], species)} />);
  expect(screen.getByRole("combobox", { name: "Species from this world" })).toHaveValue(species.id);
});
