import { describe, it, expect } from "vitest";
import { realmColor, isRealm } from "@/lib/ek/realm";
describe("realm colours", () => {
  it("uses the lore Colour property when set", () => expect(realmColor({ id: "a", properties: [{ label: "Colour", value: "#112233" }] })).toBe("#112233"));
  it("is stable per realm without a colour", () => expect(realmColor({ id: "xyz" })).toBe(realmColor({ id: "xyz", properties: [] })));
  it("only kingdoms, factions and houses are realms", () => { expect(isRealm("kingdom")).toBe(true); expect(isRealm("character")).toBe(false); });
});
