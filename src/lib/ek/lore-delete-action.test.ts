import { describe, expect, it } from "vitest";
import { BUILTIN_TYPES } from "./lore-types";
import { loreDeleteAction } from "./lore-delete-action";
import { matchesCollection } from "./lore-catalogue";

describe("canonical lore deletion action", () => {
  it.each(BUILTIN_TYPES.map(t => t.key))("provides a clear action and matching return collection for %s", type => {
    const entry = { type, properties: [] };
    const action = loreDeleteAction(entry);
    expect(action.label).toMatch(/^Delete .+/);
    expect(matchesCollection(entry, action.collection)).toBe(true);
  });
  it("uses character, plant and species-specific action labels", () => {
    expect(loreDeleteAction({ type: "character", properties: [] })).toEqual({ label: "Delete character", collection: "group:people" });
    expect(loreDeleteAction({ type: "flora", properties: [] })).toEqual({ label: "Delete plant", collection: "group:nature" });
    expect(loreDeleteAction({ type: "species", properties: [] }).label).toBe("Delete species");
  });
  it("provides a safe fallback for custom lore", () => {
    expect(loreDeleteAction({ type: "custom", properties: [] })).toEqual({ label: "Delete lore entry", collection: "group:reference" });
  });
});
