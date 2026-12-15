import { cleanup, fireEvent, render } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { AtlasContinentCount } from "@/components/ek/ai/AtlasContinentCount";
import {
  suggestedContinentCount,
  coastlineLandmassCounts,
  coastlineLoreForWorld,
  coastlineLoreScope,
} from "@/lib/ek/atlas-silhouette-lore";
import { effectiveAtlasLore } from "@/lib/ek/geographic-realm";

afterEach(cleanup);
const entry = (id: string, realm_id: string | null, type = "continent") => ({
  id,
  name: id,
  realm_id,
  type,
});
const poles = { north: "land", south: "land" } as const;

it("counts only linked canonical mainlands even when partial records list poles as continents", () => {
  const rows = effectiveAtlasLore(
    [
      entry("World", "a", "world"),
      entry("Other", "b", "world"),
      entry("Mainland", null),
      entry("Second", "a"),
      entry("North Pole", "a"),
      entry("The South Pole", "a"),
      entry("Foreign", "b"),
      {
        ...entry("Western Isles", "a"),
        properties: [{ key: "Landmass type", value: "Archipelago" }],
      },
      { ...entry("Hidden", "a"), is_secret: true },
      { ...entry("Future", "a"), properties: [{ key: "_canon_status", value: "draft" }] },
    ],
    [{ source_id: "Mainland", target_id: "World", rel_type: "located_within" }],
  );
  expect(coastlineLoreForWorld(rows, null)).toEqual([]);
  const counts = coastlineLandmassCounts(coastlineLoreForWorld(rows, "World"), poles);
  expect(counts).toMatchObject({ mainland: 2, islands: 1, polar: 2 });
  expect(suggestedContinentCount(counts.mainland)).toBe(2);
});

it("starts at three without mainland lore and counts before applying the provider limit", () => {
  expect(suggestedContinentCount(0)).toBe(3);
  const rows = [
    entry("World", "a", "world"),
    entry("North Pole", "a"),
    ...Array.from({ length: 26 }, (_, i) => entry("Site " + i, "a")),
  ];
  expect(coastlineLoreScope(rows, "World")).toHaveLength(25);
  const counts = coastlineLandmassCounts(coastlineLoreForWorld(rows, "World"), poles);
  expect(counts.mainland).toBe(26);
  expect(suggestedContinentCount(counts.mainland)).toBe(24);
});

it("supports steppers, direct selection and returning to the suggestion", () => {
  const onChange = vi.fn();
  const field = (value: number) => (
    <AtlasContinentCount mainland={4} value={value} ready onChange={onChange} />
  );
  const ui = render(field(4));
  expect(ui.getByText("Suggested 4")).toBeVisible();
  const select = ui.getByLabelText("Major continents");
  fireEvent.change(select, { target: { value: "1" } });
  expect(onChange).toHaveBeenLastCalledWith(1);
  ui.rerender(field(1));
  expect(ui.getByLabelText("One fewer continent")).toBeDisabled();
  fireEvent.click(ui.getByLabelText("One more continent"));
  expect(onChange).toHaveBeenLastCalledWith(2);
  ui.rerender(field(24));
  expect(ui.getByLabelText("One more continent")).toBeDisabled();
  fireEvent.click(ui.getByText("Use suggested count (4)"));
  expect(onChange).toHaveBeenLastCalledWith(null);
});
