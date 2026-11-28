import { describe, expect, it } from "vitest";
import { duplicateLoreNames, loreLinkChoices } from "@/lib/ek/lore-linking";

const entries = [
  { id: "region", name: "Halewick Forest", type: "region" },
  { id: "town", name: "Halewick", type: "settlement" },
  { id: "person", name: "Halewick", type: "character" },
];
describe("non-AI lore linking", () => {
  it("puts exact matches first and preserves distinct typed identities", () => {
    expect(loreLinkChoices(entries, "Halewick").slice(0, 2)).toEqual([
      { kind: "entry", entry: entries[1] }, { kind: "entry", entry: entries[2] },
    ]);
  });
  it("offers creation for a missing name, never for blank input", () => {
    expect(loreLinkChoices(entries, "  Seris Vale  ")).toEqual([{ kind: "create", name: "Seris Vale" }]);
    expect(loreLinkChoices([], "   ")).toEqual([]);
  });
  it("warns about case, spacing and unicode equivalent names without treating partial matches as duplicates", () => {
    expect(duplicateLoreNames(entries, " ＨＡＬＥＷＩＣＫ ").map((entry) => entry.id)).toEqual(["town", "person"]);
    expect(duplicateLoreNames(entries, "Hale")).toEqual([]);
    expect(duplicateLoreNames([{ id: "p", name: "Seris   Vale", type: "character" }], " seris vale ")).toHaveLength(1);
  });
});